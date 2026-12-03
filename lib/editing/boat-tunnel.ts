import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { BoatApi } from "@boatdev/sdk";

/*
 * A reverse SSH tunnel from a Boat sandbox back to this machine, so a worker can reach a dev server
 * on localhost (progress callbacks, and media served from memory) without a public HTTPS URL.
 * Boat authorizes a one-off key on the sandbox; `ssh -R` then makes 127.0.0.1:<high port> inside the
 * sandbox answer from this machine's app port for as long as the ssh process runs. Boat's own guide:
 * node_modules/@boatdev/sdk/docs/BoatApi.md ("Configure sandbox SSH key").
 */

type Tunnel = { process: ChildProcess; directory: string };
const globalTunnels = globalThis as typeof globalThis & { creatorStudioBoatTunnels?: Map<string, Tunnel> };
const tunnels = (globalTunnels.creatorStudioBoatTunnels ??= new Map());

/** True when APP_BASE_URL points at this machine, so Boat can only reach the app through a tunnel. */
export function appNeedsTunnel() {
  if (process.env.BOAT_TUNNEL === "off") return false;
  const { hostname } = new URL(process.env.APP_BASE_URL || "http://localhost:3000");
  return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname) || hostname.endsWith(".localhost");
}

/** The app's origin and local port. */
export function tunnelTarget() {
  const base = new URL(process.env.APP_BASE_URL || "http://localhost:3000");
  const port = Number(base.port || (base.protocol === "https:" ? 443 : 80));
  return { appOrigin: base.origin, port };
}

function run(command: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: "ignore" });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${command} exited with ${code}.`))));
  });
}

/** Opens the tunnel and waits until the app answers from inside the sandbox. */
export async function openBoatTunnel(api: BoatApi, sandboxId: string) {
  const { port } = tunnelTarget();
  // An unusual port inside the sandbox, so the worker's own tools (HyperFrames serves pages on common
  // dev ports such as 3000) never collide with the tunnel.
  const remotePort = 47_000 + Math.floor(Math.random() * 1000);
  const sandboxOrigin = `http://127.0.0.1:${remotePort}`;
  const directory = await mkdtemp(join(tmpdir(), "boat-ssh-"));
  try {
    const keyFile = join(directory, "key");
    await run("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-C", "creator-studio-tunnel", "-f", keyFile]);
    const access = await api.sshKey({ sandboxId, sshKeyRequest: { key: (await readFile(`${keyFile}.pub`, "utf8")).trim() } });
    const [host, sshPort = "22"] = access.sshEndpoint ? access.sshEndpoint.split(":") : [access.machineIp ?? ""];
    if (!host || !access.hostKey) throw new Error("Boat did not return an SSH address for the sandbox.");
    // Pin the sandbox's host key instead of trusting whatever answers.
    const knownHost = sshPort === "22" ? host : `[${host}]:${sshPort}`;
    const knownHosts = join(directory, "known_hosts");
    await writeFile(knownHosts, `${knownHost} ${access.hostKey.trim()}\n`, { mode: 0o600 });

    const ssh = spawn("ssh", [
      "-N", "-i", keyFile, "-p", sshPort,
      "-o", "IdentitiesOnly=yes", "-o", "ExitOnForwardFailure=yes", "-o", "BatchMode=yes",
      "-o", "StrictHostKeyChecking=yes", "-o", `UserKnownHostsFile=${knownHosts}`,
      "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3",
      "-R", `${remotePort}:127.0.0.1:${port}`, `${access.sshUser || "user"}@${host}`,
    ], { stdio: ["ignore", "ignore", "pipe"] });
    let sshError = "";
    ssh.stderr?.on("data", (chunk: Buffer) => { sshError = (sshError + chunk.toString()).slice(-500); });
    ssh.on("exit", () => {
      if (tunnels.get(sandboxId)?.process === ssh) tunnels.delete(sandboxId);
      void rm(directory, { recursive: true, force: true });
    });
    tunnels.set(sandboxId, { process: ssh, directory });

    // Any HTTP answer from the app (even 404) means the forward works.
    const probe = `for (let i = 0; i < 30; i++) { try { await fetch("${sandboxOrigin}/", { signal: AbortSignal.timeout(3000) }); process.exit(0); } catch {} await new Promise((r) => setTimeout(r, 1000)); } process.exit(1);`;
    const check = await api.command({ sandboxId, command: `node --input-type=module -e '${probe}'`, timeoutSeconds: 60 });
    if (!("exitCode" in check) || check.exitCode !== 0) {
      throw new Error(`The tunnel from Boat to this computer did not connect.${sshError ? ` ssh: ${sshError.trim()}` : ""}`);
    }
    return sandboxOrigin;
  } catch (error) {
    await closeBoatTunnel(sandboxId);
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

export async function closeBoatTunnel(sandboxId: string) {
  const tunnel = tunnels.get(sandboxId);
  if (!tunnel) return;
  tunnels.delete(sandboxId);
  tunnel.process.kill();
  await delay(100);
  await rm(tunnel.directory, { recursive: true, force: true });
}
