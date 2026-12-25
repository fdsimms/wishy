import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SKILLS, SKILLS_BY_NAME, skillDocument, skillUri } from "../src/skills.ts";
import { connectClaude, family, mcpRequest } from "./helpers.ts";

const source = readFileSync(new URL("../src/mcp.ts", import.meta.url), "utf8");
const registered = new Set([...source.matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map((m) => m[1]));

describe("skills", () => {
  it("name only tools the server registers", () => {
    for (const skill of SKILLS) {
      for (const name of [...skill.body.matchAll(/\b([a-z]+(?:_[a-z]+)+)\b/g)].map((m) => m[1])) {
        // Argument names a guide mentions are not tools.
        if (["only_me", "also_list_ids", "with_user_ids", "mark_bought", "put_in"].includes(name)) continue;
        expect({ skill: skill.name, tool: name, registered: registered.has(name) }).toEqual({ skill: skill.name, tool: name, registered: true });
      }
    }
  });

  it("keep the surprise rule and the ask-first rule", () => {
    expect(SKILLS_BY_NAME.get("gift-shopping")!.body).toMatch(/Never guess or hint at it/);
    expect(SKILLS_BY_NAME.get("my-wishlist")!.body).toMatch(/check with the person first/);
  });

  it("have front matter, and read the same as a resource and through the tool", async () => {
    const t = await family();
    const claude = await connectClaude(t, t.frankie);
    const list = (await (await mcpRequest(t, (claude.tokens.access_token as string), "resources/list")).json()) as { result: { resources: { uri: string }[] } };
    for (const skill of SKILLS) {
      expect(skillDocument(skill)).toMatch(new RegExp(`^---\\nname: ${skill.name}\\ndescription: .+\\n---\\n\\n# `));
      expect(list.result.resources.map((r) => r.uri)).toContain(skillUri(skill.name));
      const read = (await (await mcpRequest(t, (claude.tokens.access_token as string), "resources/read", { uri: skillUri(skill.name) })).json()) as { result: { contents: { text: string }[] } };
      expect(read.result.contents[0].text).toBe(skillDocument(skill));
      expect((await claude.tool("get_wishy_skill", { name: skill.name })).text).toBe(skillDocument(skill));
    }
    expect((await claude.tool("get_wishy_skill", {})).text).toContain("gift-shopping");
    const unknown = await claude.tool("get_wishy_skill", { name: "nope" });
    expect(unknown.error).toBe(true);
    expect(unknown.text).toContain("my-wishlist");
  });
});
