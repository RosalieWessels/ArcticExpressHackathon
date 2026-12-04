import { execFile, spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { runtimeHome } from "./runtime.ts";

export type EditPlanner = "api" | "claude-code";
export type PlannerBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: "image/jpeg"; data: string } };

const exec = promisify(execFile);

export async function prepareClaudeCode() {
  try {
    await exec("bash", [fileURLToPath(new URL("./prepare-runtime.sh", import.meta.url)), "claude"], { timeout: 120_000 });
  } catch {
    throw new Error("Claude Code could not be installed on the editing VM.");
  }
}

export async function runClaudeCode(input: {
  key: string; model: string; system: string; schema: object; content: PlannerBlock[]; workspace: string; review: boolean;
}): Promise<unknown> {
  const config = join(input.workspace, "claude-config");
  await mkdir(config, { recursive: true, mode: 0o700 });
  const args = [
    "-p", "--bare", "--strict-mcp-config", "--tools", "", "--no-session-persistence",
    "--model", input.model, "--effort", "high",
    "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
    "--json-schema", JSON.stringify(input.schema), "--system-prompt", input.system,
    "--max-turns", "3", "--max-budget-usd", input.review ? "0.75" : "1.00",
  ];
  const message = JSON.stringify({
    type: "user", parent_tool_use_id: null, message: { role: "user", content: input.content },
  });
  const output = await new Promise<string>((resolve, reject) => {
    const child = spawn(join(runtimeHome, "claude/node_modules/.bin/claude"), args, {
      cwd: input.workspace,
      env: {
        HOME: process.env.HOME, PATH: process.env.PATH, LANG: process.env.LANG, NODE_ENV: "production",
        ANTHROPIC_API_KEY: input.key, CLAUDE_CONFIG_DIR: config, DISABLE_AUTOUPDATER: "1",
      },
      stdio: ["pipe", "pipe", "ignore"],
      signal: AbortSignal.timeout(input.review ? 150_000 : 240_000),
      killSignal: "SIGKILL",
    });
    let stdout = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > 2 * 1024 * 1024) child.kill("SIGKILL");
    });
    const failure = () => new Error("Claude Code could not finish the edit plan. Check the VM install and Anthropic access.");
    child.stdin.on("error", () => reject(failure()));
    child.once("error", () => reject(failure()));
    child.once("close", (code) => code === 0 ? resolve(stdout) : reject(failure()));
    child.stdin.end(message + "\n");
  });
  for (const line of output.trim().split("\n").reverse()) {
    let event: { type?: string; subtype?: string; is_error?: boolean; structured_output?: unknown };
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event?.type !== "result") continue;
    if (event.subtype === "success" && !event.is_error && event.structured_output) return event.structured_output;
    break;
  }
  throw new Error("Claude Code returned no structured edit plan.");
}
