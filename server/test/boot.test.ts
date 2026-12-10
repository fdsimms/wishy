import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

// Vitest resolves imports its own way, so a package that loads there can still crash Node's real ESM
// loader (`import webpush from "web-push"` did, and took the whole API down). This starts the server
// entry point under plain Node, as the Dockerfile does, and waits for it to say it is listening.
it("starts under plain Node", async () => {
  const dir = mkdtempSync(join(tmpdir(), "wishy-boot-"));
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
  } finally {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}, 20_000);
