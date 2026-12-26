import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = ["server/src", "shared", "web/src"]
  .flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => `${dir}/${f}`))
  .filter((f) => /\.tsx?$/.test(f))
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");
const declared = (name: string) => new RegExp(`\\b(function|const|let|class|type|interface)\\s+${name}\\b`).test(source);

/** Every name in code marks that's spelled like one of the code's own (`wasTheirs`, `WishRow`), not a setting or a column. */
const namesIn = (text: string) => [...new Set([...text.matchAll(/`([A-Za-z]*[a-z][A-Z][A-Za-z]*)(?:\(\))?`/g)].map((m) => m[1]))];

// The rule that keeps gifts a surprise went on naming a function after it was deleted, so following it led nowhere.
describe("the names CLAUDE.md and README.md give", () => {
  for (const doc of ["CLAUDE.md", "README.md"]) {
    it(`${doc}'s are all still in the code`, () => {
      const names = namesIn(readFileSync(doc, "utf8"));
      expect(names.length).toBeGreaterThan(5);
      expect(names.filter((n) => !declared(n)), `${doc} names something that was renamed or deleted: say what does its job now`).toEqual([]);
    });
  }
});
