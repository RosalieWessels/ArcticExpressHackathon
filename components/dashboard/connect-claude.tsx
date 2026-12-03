"use client";

import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, LoaderCircle, TriangleAlert } from "lucide-react";
import { api, message } from "@/components/api";
import { Button } from "@/components/ui/button";

interface ConnectorInfo {
  mcpUrl: string;
  header: string;
  publicUrl: boolean;
  keyRequired: boolean;
  key: { last4: string; createdAt: string } | null;
  /** Only in the response that creates a key. */
  secret?: string;
}

function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="license-key code-field">
      <span className="sr-only">{label}</span>
      <code>{value}</code>
      <button type="button" className="copy-button" onClick={copy} aria-label={copied ? `${label} copied` : `Copy ${label.toLowerCase()}`}>
        {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        <span>{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}

/**
 * Lets a creator connect their own Claude to Atelier's MCP server with a personal key.
 * Functional first version; Christian owns the final design.
 */
export function ConnectClaude() {
  const [info, setInfo] = useState<ConnectorInfo>();
  const [secret, setSecret] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<ConnectorInfo>("/api/connector-key").then(setInfo, (reason) => setError(message(reason)));
  }, []);

  async function change(method: "POST" | "DELETE") {
    if (method === "POST" && info?.key && !window.confirm("Replace your key? Claude stops working with the old one until you paste the new key.")) return;
    setPending(true);
    setError("");
    try {
      const next = await api<ConnectorInfo>("/api/connector-key", { method });
      setInfo(next);
      setSecret(next.secret ?? "");
    } catch (reason) {
      setError(message(reason));
    } finally {
      setPending(false);
    }
  }

  if (!info) return error ? <section className="panel"><p className="error mb-0">{error}</p></section> : null;
  const keyForCommands = secret || "<your key>";

  return (
    <section className="panel connect-claude" aria-labelledby="connect-claude-title">
      <div className="section-intro">
        <h2 id="connect-claude-title">Connect Claude</h2>
        <p className="muted">
          Use your own Claude plan to learn your style and plan your edits. Claude calls Atelier&apos;s tools; credits pay only for analysis and rendering.
        </p>
      </div>
      {error && <p className="error">{error}</p>}

      <div className="connect-block">
        <h3>Server URL</h3>
        <CopyValue label="Server URL" value={info.mcpUrl} />
        {!info.publicUrl && (
          <p className="notice notice-warn"><TriangleAlert size={16} aria-hidden="true" />
            claude.ai can&apos;t reach this address. It needs a public HTTPS URL; Claude Code on this computer works with it.</p>
        )}
      </div>

      <div className="connect-block">
        <div className="connect-key-head">
          <div className="connect-key-state">
            <h3>Your connector key</h3>
            {secret ? (
              <span className="state-chip state-chip-ready"><span className="status-dot" aria-hidden="true" />New key</span>
            ) : info.key ? (
              <span className="state-chip state-chip-ready"><span className="status-dot" aria-hidden="true" />Active</span>
            ) : (
              <span className="state-chip"><span className="status-dot" aria-hidden="true" />Not created</span>
            )}
          </div>
          <div className="connect-actions">
            <Button type="button" disabled={pending} onClick={() => change("POST")}>
              {pending ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <KeyRound size={16} aria-hidden="true" />}
              {info.key ? "Replace key" : "Create key"}
            </Button>
            {info.key && <Button type="button" variant="outline" disabled={pending} onClick={() => change("DELETE")}>Revoke key</Button>}
          </div>
        </div>
        {secret ? (
          <div className="notice-stack">
            <p className="notice notice-success"><KeyRound size={16} aria-hidden="true" /> Copy your key now. It won&apos;t be shown again.</p>
            <CopyValue label="Connector key" value={secret} />
          </div>
        ) : info.key ? (
          <p className="connect-key-line">Key ending in <code>{info.key.last4}</code>, created {new Date(info.key.createdAt).toLocaleString()}.</p>
        ) : (
          <p className="muted connect-key-line">No key yet.</p>
        )}
      </div>

      <div className="connect-block">
        <h3>claude.ai or Claude Desktop</h3>
        <ol className="connect-steps">
          <li>Open <strong>Settings → Connectors</strong> and add a custom connector.</li>
          <li>Paste the server URL.</li>
          <li>Under authentication, choose <strong>No sign in</strong>, and add the header <code>{info.header}</code> with your key.</li>
          <li>In a new chat, ask: &ldquo;Make a 30-second reel from my footage in my style.&rdquo;</li>
        </ol>
      </div>

      <div className="connect-block">
        <h3>Claude Code</h3>
        <CopyValue label="Claude Code command"
          value={`claude mcp add --transport http creator-studio ${info.mcpUrl} --header "${info.header}: ${keyForCommands}"`} />
        <small>Then run the <code>create_reel</code> prompt from the <code>/</code> menu.</small>
      </div>
    </section>
  );
}
