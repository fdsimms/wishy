import { useEffect, useState } from "react";
import type { Connection } from "../../../shared/types.ts";
import { BASE, api, errorText } from "../api.ts";
import { dayFromNow, longDate } from "../occasionDates.ts";
import { Sheet, useToast } from "../ui.tsx";

/** "December 2" from an ISO timestamp, in this device's time zone. */
const day = (iso: string) => longDate(dayFromNow(0, new Date(iso)));

/**
 * Advanced, from the account menu: using Wishy with an AI assistant (Claude, Gemini CLI, anything
 * that takes a remote MCP server with OAuth). It gives the address to add as a connector, and lists
 * what's connected so it can be disconnected. Connecting happens in the assistant, which sends you to
 * the Connect page (screens/Connect.tsx).
 */
export function AdvancedSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const address = `${BASE}/mcp`;
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api<Connection[]>("GET", "/api/connections").then(setConnections, (e) => setError(errorText(e)));
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      toast("Couldn't copy it. Press on the address to select it, then copy.");
    }
  };
  const disconnect = async (c: Connection) => {
    setError("");
    try {
      setConnections(await api<Connection[]>("DELETE", `/api/connections/${c.id}`));
      toast(`Disconnected ${c.name}.`);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Sheet
      title="Advanced"
      onClose={onClose}
      closeLabel="Close"
      action={
        <button className="btn primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <div className="stack">
        <h3>Use Wishy with an AI assistant</h3>
        <p>An AI assistant like Claude or Gemini can read your lists and make changes for you, like adding things to your list or marking a gift as bought. It sees only what you see in Wishy, so it can't tell you what anyone is getting you.</p>
        <p className="hint">Add this address to the assistant as a connector, then sign in to Wishy when it asks.</p>
        <p className="message">{address}</p>
        <div className="row">
          <button type="button" className="btn small" onClick={copy}>
            {copied ? "Copied" : "Copy address"}
          </button>
        </div>
        <ul className="plainlist hint">
          <li>Claude: open Settings, then Connectors, and choose "Add custom connector".</li>
          <li>Gemini CLI: add it to mcpServers in settings.json as "httpUrl", then run /mcp auth with the name you gave it.</li>
        </ul>
      </div>
      {connections && connections.length > 0 && (
        <div className="section">
          <h3>Connected</h3>
          {connections.map((c) => (
            <div key={c.id} className="row">
              <span className="spacer">
                <b>{c.name}</b>
                <br />
                <span className="hint">
                  Connected {day(c.connectedAt)}
                  {c.lastUsedAt ? `, last used ${day(c.lastUsedAt)}` : ""}
                </span>
              </span>
              <button type="button" className="btn ghost small danger" onClick={() => disconnect(c)}>
                Disconnect
              </button>
            </div>
          ))}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
