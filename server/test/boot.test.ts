import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createSession, createUser } from "../src/auth.ts";
import { loadCodesKey } from "../src/codes.ts";
import { openDb } from "../src/db.ts";

// Vitest resolves imports its own way, so a package that loads there can still crash Node's real ESM
// loader (`import webpush from "web-push"` did, and took the whole API down). This starts the server
// entry point under plain Node, as the Dockerfile does, and waits for it to say it is listening.
it("starts under plain Node, and clears out what has expired", async () => {
  const dir = mkdtempSync(join(tmpdir(), "wishy-boot-"));
  const sessions = (add = false) => {
    const db = openDb(join(dir, "wishy.db"));
    if (add) for (const when of [new Date(2020, 0, 1), new Date()]) createSession(db, createUser(db, `${when.getFullYear()}@example.com`, when).id, when);
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM sessions").get() as { n: number };
    db.close();
    return n;
  };
  expect(sessions(true)).toBe(2);
  const child = spawn(process.execPath, ["server/src/index.ts"], {
    env: { ...process.env, DATABASE_PATH: join(dir, "wishy.db"), PORT: "0", NODE_NO_WARNINGS: "1" },
  });
  let out = "";
  try {
    const result = await new Promise<string>((resolve) => {
      const timer = setTimeout(() => resolve("timed out"), 15_000);
      const take = (chunk: Buffer) => {
        out += chunk.toString();
        if (out.includes("Wishy API on")) resolve("listening");
      };
      child.stdout.on("data", take);
      child.stderr.on("data", take);
      child.on("exit", () => resolve("exited"));
      child.on("close", () => clearTimeout(timer));
    });
    expect(result, out).toBe("listening");
    expect(sessions()).toBe(1);
    // It makes its own key for gifts to open in Wishy, beside the database.
    expect(loadCodesKey(join(dir, "codes.key")).length).toBe(32);
    expect(out).not.toContain("Couldn't");
  } finally {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}, 20_000);
