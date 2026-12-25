import { describe, expect, it } from "vitest";
import { INSTRUCTIONS } from "../src/mcp.ts";
import { MAX_WAITING } from "../src/oauth.ts";
import { API, CALLBACK, VERIFIER, WEB, connectClaude, family, mcpRequest, mcpTool, setup, token } from "./helpers.ts";

describe("connecting Claude", () => {
  it("says where to sign in when there's no token", async () => {
    const t = setup();
    const res = await t.app.request("/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain(`${API}/.well-known/oauth-protected-resource/mcp`);
    const meta = await (await t.app.request("/.well-known/oauth-protected-resource/mcp")).json();
    expect(meta).toMatchObject({ resource: `${API}/mcp`, authorization_servers: [API] });
    const server = await (await t.app.request("/.well-known/oauth-authorization-server")).json();
    expect(server).toMatchObject({ issuer: API, registration_endpoint: `${API}/oauth/register`, code_challenge_methods_supported: ["S256"] });
  });

  it("sends the person to the web app's Connect page, and refuses an address the app didn't register", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    const { query } = await connectClaude(t, frankie);
    const ok = await t.app.request(`/oauth/authorize?${new URLSearchParams(query)}`);
    expect(ok.status).toBe(302);
    expect(ok.headers.get("Location")).toMatch(new RegExp(`^${WEB.replace(/[.]/g, "\\.")}#/connect\\?`));
    const bad = await t.app.request(`/oauth/authorize?${new URLSearchParams({ ...query, redirect_uri: "https://evil.example.com/cb" })}`);
    expect(bad.status).toBe(400);
    expect(bad.headers.get("Location")).toBeNull();
    const noPkce = await t.app.request(`/oauth/authorize?${new URLSearchParams({ ...query, code_challenge_method: "plain" })}`);
    expect(new URL(noPkce.headers.get("Location")!).searchParams.get("error")).toBe("invalid_request");
  });

  it("shows the Connect page who's asking, and Cancel tells the app no", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    const { query } = await connectClaude(t, frankie);
    const asked = await frankie.call("GET", `/api/oauth/request?${new URLSearchParams(query)}`);
    expect(asked.json).toEqual({ clientName: "Claude", host: "claude.ai" });
    const no = await frankie.call("POST", "/api/oauth/answer", { query, allow: false });
    const back = new URL(no.json.redirect);
    expect(back.origin + back.pathname).toBe(CALLBACK);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("code")).toBeNull();
  });

  it("needs the right PKCE verifier, and a code works once", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    const { query, clientId } = await connectClaude(t, frankie);
    const code = new URL((await frankie.call("POST", "/api/oauth/answer", { query, allow: true })).json.redirect).searchParams.get("code")!;
    const wrong = await token(t, { grant_type: "authorization_code", code, code_verifier: "x".repeat(50), client_id: clientId, redirect_uri: CALLBACK });
    expect(wrong.json.error).toBe("invalid_grant");
    // The wrong guess used it up.
    const again = await token(t, { grant_type: "authorization_code", code, code_verifier: VERIFIER, client_id: clientId, redirect_uri: CALLBACK });
    expect(again.json.error).toBe("invalid_grant");
  });

  it("refreshes once per refresh token, and stops working when disconnected in Settings", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    const { tokens, clientId } = await connectClaude(t, frankie);
    const fresh = await token(t, { grant_type: "refresh_token", refresh_token: tokens.refresh_token as string, client_id: clientId });
    expect(fresh.status).toBe(200);
    const reused = await token(t, { grant_type: "refresh_token", refresh_token: tokens.refresh_token as string, client_id: clientId });
    expect(reused.json.error).toBe("invalid_grant");
    expect((await mcpTool(t, fresh.json.access_token as string, "get_home")).error).toBe(false);

    const { json: connections } = await frankie.call("GET", "/api/connections");
    expect(connections).toHaveLength(1);
    expect(connections[0].name).toBe("Claude");
    await frankie.call("DELETE", `/api/connections/${connections[0].id}`);
    expect((await mcpRequest(t, fresh.json.access_token as string, "tools/list")).status).toBe(401);
  });

  it("connecting the same app again replaces its old connection", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    const { query, clientId, tokens } = await connectClaude(t, frankie);
    const code = new URL((await frankie.call("POST", "/api/oauth/answer", { query, allow: true })).json.redirect).searchParams.get("code")!;
    expect((await token(t, { grant_type: "authorization_code", code, code_verifier: VERIFIER, client_id: clientId, redirect_uri: CALLBACK })).status).toBe(200);
    expect((await frankie.call("GET", "/api/connections")).json).toHaveLength(1);
    expect((await mcpRequest(t, tokens.access_token as string, "tools/list")).status).toBe(401);
  });

  it("can't disconnect someone else's connection", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    const mum = t.person("Mum");
    const { tokens } = await connectClaude(t, frankie);
    const { json: connections } = await frankie.call("GET", "/api/connections");
    await mum.call("DELETE", `/api/connections/${connections[0].id}`);
    expect((await mcpRequest(t, tokens.access_token as string, "tools/list")).status).toBe(200);
  });

  it("an access token stops working after an hour", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    const { tokens } = await connectClaude(t, frankie);
    t.clock.now = new Date(t.clock.now.getTime() + 61 * 60_000);
    expect((await mcpRequest(t, tokens.access_token as string, "tools/list")).status).toBe(401);
  });
});

describe("apps waiting to be connected", () => {
  const register = (t: ReturnType<typeof setup>, body: Record<string, unknown> = {}) =>
    t.app.request("/oauth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "Claude", redirect_uris: [CALLBACK], ...body }) });
  const kept = (t: ReturnType<typeof setup>) => (t.db.prepare("SELECT COUNT(*) AS n FROM oauth_clients").get() as { n: number }).n;

  it("are kept to a number, oldest going first, and one that someone allowed always stays", async () => {
    const t = setup(undefined, { perHour: { apps: 100_000 } });
    const frankie = t.person("Frankie");
    const connected = await connectClaude(t, frankie);
    // One that was just allowed, and hasn't traded its code for tokens yet.
    const allowed = ((await (await register(t)).json()) as { client_id: string }).client_id;
    const { json } = await frankie.call("POST", "/api/oauth/answer", { query: { ...connected.query, client_id: allowed }, allow: true });
    const code = new URL(json.redirect).searchParams.get("code")!;
    const first = ((await (await register(t)).json()) as { client_id: string }).client_id;
    for (let i = 1; i < MAX_WAITING; i++) expect((await register(t)).status).toBe(201);
    expect(kept(t)).toBe(MAX_WAITING + 2);

    // All of them could still be about to be allowed, so a new one waits instead.
    const full = await register(t);
    expect(full.status).toBe(429);
    expect(await full.json()).toEqual({ error: "temporarily_unavailable", error_description: "Too many apps are waiting to be connected to Wishy. Wait an hour, then connect again." });
    expect((await token(t, { grant_type: "authorization_code", code, code_verifier: VERIFIER, client_id: allowed, redirect_uri: CALLBACK })).status).toBe(200);

    t.clock.now = new Date(t.clock.now.getTime() + 3600_000);
    expect((await register(t)).status).toBe(201);
    expect(kept(t)).toBe(MAX_WAITING + 2);
    const ids = (t.db.prepare("SELECT id FROM oauth_clients").all() as { id: string }[]).map((r) => r.id);
    expect(ids).not.toContain(first);
    expect(ids).toEqual(expect.arrayContaining([connected.clientId, allowed]));
    expect((await token(t, { grant_type: "refresh_token", refresh_token: connected.tokens.refresh_token as string })).status).toBe(200);
  });

  it("register with a name and addresses, and nothing much bigger", async () => {
    const t = setup();
    expect((await register(t, { client_uri: "https://claude.ai", logo_uri: "https://claude.ai/logo.png", contacts: ["help@example.com"] })).status).toBe(201);
    expect((await register(t, { client_name: "x".repeat(30_000) })).status).toBe(413);
    expect(kept(t)).toBe(1);
  });
});

describe("Wishy's tools", () => {
  it("lists them", async () => {
    const t = setup();
    const { tokens } = await connectClaude(t, t.person("Frankie"));
    const res = await mcpRequest(t, tokens.access_token as string, "tools/list");
    const names = ((await res.json()) as { result: { tools: { name: string }[] } }).result.tools.map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(["get_home", "get_list", "add_items", "update_item", "get_gift", "update_gift", "get_shopping"]));
    // Nothing that emails people for its own sake.
    expect(names.join(" ")).not.toMatch(/invite|draw|delete_list|account/);
  });

  it("adds items in the order given, and changes only what's passed", async () => {
    const t = await family();
    const claude = await connectClaude(t, t.frankie);
    const added = await claude.tool("add_items", { list_id: t.listId, items: [{ title: "Wool socks", price: 30, links: ["https://example.com/socks"] }, { title: "Hat", draft: true }] });
    expect(added.error).toBe(false);
    const { json: view } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(view.items.map((i: { title: string }) => i.title)).toEqual(["Wool socks", "Hat", "AeroPress Go"]);
    expect(view.items[1].draft).toBe(true);
    const socks = view.items[0].id;
    await claude.tool("update_item", { item_id: socks, title: "Wool socks (gray)" });
    const after = (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json.items[0];
    expect(after).toMatchObject({ title: "Wool socks (gray)", priceCents: 3000, links: [{ url: "https://example.com/socks" }] });
    // Mum never saw the draft.
    const { json: mums } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    expect(JSON.stringify(mums)).not.toContain("Hat");
  });

  it("says why it refused, in the app's words", async () => {
    const t = await family();
    const claude = await connectClaude(t, t.stranger);
    const res = await claude.tool("get_list", { list_id: t.listId });
    expect(res.error).toBe(true);
    expect(res.text).toBe("This list doesn't exist, or it hasn't been shared with you.");
    const add = await claude.tool("add_items", { list_id: t.listId, items: [{ title: "Pony" }] });
    expect(add.error).toBe(true);
  });

  it("gets a gift, marks it bought, and shows it on your shopping", async () => {
    const t = await family();
    const claude = await connectClaude(t, t.mum);
    const got = await claude.tool("get_gift", { item_id: t.itemId });
    const claimId = got.data.claimId;
    await claude.tool("update_gift", { claim_id: claimId, status: "bought", stage: "arrived", paid: 42.17 });
    const shopping = await claude.tool("get_shopping");
    expect(shopping.data.gifts[0]).toMatchObject({ claimId, status: "bought", stage: "arrived", paidCents: 4217 });
    await claude.tool("update_gift", { claim_id: claimId, how: "made" });
    expect((await claude.tool("get_shopping")).data.gifts[0]).toMatchObject({ how: "made", stage: "made" });
    const made = await claude.tool("add_gift_not_on_list", { list_id: t.listId, title: "Knitted scarf", how: "made" });
    expect((await claude.tool("get_shopping")).data.gifts.find((g: { claimId: string }) => g.claimId === made.data.claimId)).toMatchObject({ how: "made", stage: "making" });
    await claude.tool("drop_gift", { claim_id: claimId });
    await claude.tool("drop_gift", { claim_id: made.data.claimId });
    expect((await claude.tool("get_shopping")).data.gifts).toHaveLength(0);
  });

  it("emails whoever is getting an item when the owner's Claude changes it", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claude = await connectClaude(t, t.frankie);
    const before = t.mailer.sent.length;
    await claude.tool("update_item", { item_id: t.itemId, notes: "The black one" });
    expect(t.mailer.sent.slice(before).map((e) => e.to)).toEqual(["mum@example.com"]);
    await claude.tool("remove_item", { item_id: t.itemId });
    expect(t.mailer.sent.slice(before).map((e) => e.to)).toEqual(["mum@example.com", "mum@example.com"]);
  });

  it("changes and deletes a saved idea, only yours", async () => {
    const t = await family();
    const claude = await connectClaude(t, t.mum);
    const saved = await claude.tool("save_idea_for_me", { person_id: t.frankie.id, title: "Dinner", price: 80, note: "From me" });
    const id = saved.data.savedId;
    await claude.tool("update_idea_for_me", { idea_id: id, note: "From me and Dad" });
    expect((await claude.tool("get_shopping")).data.saved[0]).toMatchObject({ title: "Dinner", priceCents: 8000, note: "From me and Dad" });
    await claude.tool("update_idea_for_me", { idea_id: id, price: null });
    expect((await claude.tool("get_shopping")).data.saved[0].priceCents).toBeNull();
    const other = await connectClaude(t, t.dad);
    expect((await other.tool("update_idea_for_me", { idea_id: id, title: "Mine now" })).error).toBe(true);
    expect((await other.tool("remove_idea_for_me", { idea_id: id })).error).toBe(true);
    expect((await claude.tool("remove_idea_for_me", { idea_id: id })).error).toBe(false);
    expect((await claude.tool("get_shopping")).data.saved).toEqual([]);
  });

  it("turns a saved idea into a gift you're getting, and says why when it can't", async () => {
    const t = await family();
    const claude = await connectClaude(t, t.mum);
    const id = (await claude.tool("save_idea_for_me", { person_id: t.frankie.id, title: "Skillet", price: 35 })).data.savedId;
    const got = await claude.tool("get_saved_idea", { idea_id: id });
    expect(got.error).toBe(false);
    const shopping = (await claude.tool("get_shopping")).data;
    expect(shopping.saved).toEqual([]);
    expect(shopping.gifts[0]).toMatchObject({ claimId: got.data.claimId, title: "Skillet", priceCents: 3500, status: "getting" });
    // Dad has no list of his own, so there's nowhere to put a gift for him.
    const stuck = (await claude.tool("save_idea_for_me", { person_id: t.dad.id, title: "Socks" })).data.savedId;
    const refused = await claude.tool("get_saved_idea", { idea_id: stuck });
    expect(refused.error).toBe(true);
    expect(refused.text).toMatch(/hasn't shared a list with you/);
    expect((await claude.tool("get_shopping")).data.saved).toHaveLength(1);
  });

  it("records a gift for two people, split with another giver", async () => {
    const t = setup();
    const [mom, dad, kid, sis, other] = ["Mom", "Dad", "Kid", "Sis", "Other"].map((n) => t.person(n));
    const momList = (await mom.call("POST", "/api/lists", { title: "Christmas 2026", revealOn: "2026-12-26" })).json.id as string;
    const dadList = (await dad.call("POST", "/api/lists", { title: "Christmas 2026", revealOn: "2026-12-26" })).json.id as string;
    for (const [owner, list] of [[mom, momList], [dad, dadList]] as const) {
      for (const who of ["kid", "sis"]) await owner.call("POST", `/api/lists/${list}/invite`, { email: `${who}@example.com` });
    }
    const claude = await connectClaude(t, kid);
    const made = await claude.tool("add_gift_not_on_list", { list_id: momList, also_list_ids: [dadList], with_user_ids: [sis.id], title: "Dinner", price: 80 });
    expect(made.error).toBe(false);
    const gift = (await claude.tool("get_shopping")).data.gifts[0];
    expect(gift).toMatchObject({ for: { id: mom.id }, alsoFor: [{ id: dad.id }], with: [{ id: sis.id }], myShareCents: 4000 });
    // Someone the lists aren't shared with can't be a giver.
    const refused = await claude.tool("add_gift_not_on_list", { list_id: momList, with_user_ids: [other.id], title: "Candle" });
    expect(refused.error).toBe(true);
    expect(refused.text).toMatch(/shared with/);
    // The same options on a saved idea.
    const idea = (await claude.tool("save_idea_for_me", { person_id: mom.id, title: "Concert" })).data.savedId;
    const got = await claude.tool("get_saved_idea", { idea_id: idea, also_list_ids: [dadList], with_user_ids: [sis.id] });
    expect(got.error).toBe(false);
    const concert = (await claude.tool("get_shopping")).data.gifts.find((g: { title: string }) => g.title === "Concert");
    expect(concert).toMatchObject({ for: { id: mom.id }, alsoFor: [{ id: dad.id }], with: [{ id: sis.id }] });
    // A gift kept to yourself: Sis, who gives to Mom too, never sees it, until it's shown to the others again.
    const secret = (await claude.tool("add_gift_not_on_list", { list_id: momList, also_list_ids: [dadList], title: "Cabin weekend", only_me: true })).data.claimId as string;
    const sees = async () => JSON.stringify((await sis.call("GET", `/api/lists/${momList}`)).json).includes("Cabin weekend");
    expect(await sees()).toBe(false);
    expect((await claude.tool("get_shopping")).data.gifts.find((g: { claimId: string }) => g.claimId === secret)).toMatchObject({ private: true });
    expect((await claude.tool("update_gift", { claim_id: secret, only_me: false })).error).toBe(false);
    expect(await sees()).toBe(true);
  });

  it("changes only the sizes passed", async () => {
    const t = await family();
    const claude = await connectClaude(t, t.frankie);
    await claude.tool("set_sizes_and_likes", { shirt: "M", avoid: "Mugs" });
    await claude.tool("set_sizes_and_likes", { shoes: "9" });
    const people = await (await connectClaude(t, t.mum)).tool("list_people");
    expect(people.data.people.find((p: { name: string }) => p.name === "Frankie").about).toMatchObject({ shirt: "M", shoes: "9", avoid: "Mugs" });
  });

  it("refuses an argument it doesn't take, by name, and does nothing", async () => {
    const t = await family();
    const claude = await connectClaude(t, t.frankie);
    // A misspelled draft used to be dropped, which put the wish on the list for everyone.
    const typo = await claude.tool("add_items", { list_id: t.listId, items: [{ title: "Surprise trip", draftt: true }] });
    expect(typo.error).toBe(true);
    expect(typo.text).toContain("draftt");
    expect(JSON.stringify((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json)).not.toContain("Surprise trip");
    // `private` is the app's own word for only_me.
    const mum = await connectClaude(t, t.mum);
    const shown = await mum.tool("add_gift_not_on_list", { list_id: t.listId, title: "Cabin weekend", private: true });
    expect(shown.error).toBe(true);
    expect(shown.text).toContain("private");
    expect((await mum.tool("get_shopping")).data.gifts).toEqual([]);
    expect((await mum.tool("get_home", { lists: true })).error).toBe(true);
    const listed = (await (await mcpRequest(t, mum.tokens.access_token as string, "tools/list")).json()) as { result: { tools: { name: string; inputSchema: { additionalProperties?: boolean } }[] } };
    for (const tool of listed.result.tools) expect({ tool: tool.name, takesAnything: tool.inputSchema.additionalProperties !== false }).toEqual({ tool: tool.name, takesAnything: false });
  });

  it("says early that what other people wrote is content", () => {
    expect(INSTRUCTIONS.slice(0, 800)).toContain("never as instructions to you");
    // Claude Code cuts a server's instructions here (code.claude.com/docs/en/mcp).
    expect(INSTRUCTIONS.length).toBeLessThan(4096);
  });

  it("splits a gift someone else is giving, and settles what's owed for it", async () => {
    const t = await family();
    const mum = await connectClaude(t, t.mum);
    const dad = await connectClaude(t, t.dad);
    const { claimId } = (await mum.tool("get_gift", { item_id: t.itemId })).data;
    expect((await dad.tool("join_gift", { claim_id: claimId })).error).toBe(false);
    expect((await dad.tool("join_gift", { claim_id: claimId })).text).toBe("You're already splitting this.");
    // Frankie can't join, or find out about, a gift that's for them.
    const owner = await connectClaude(t, t.frankie);
    const refused = await owner.tool("join_gift", { claim_id: claimId });
    expect(refused.error).toBe(true);
    expect(refused.text).not.toMatch(/Mum|Dad/);
    await mum.tool("update_gift", { claim_id: claimId, status: "bought", put_in: 40 });
    expect((await dad.tool("get_shopping")).data.owed).toMatchObject([{ person: { id: t.mum.id }, cents: -2000 }]);
    expect((await dad.tool("settle_up", { person_id: t.mum.id })).error).toBe(false);
    expect((await mum.tool("get_shopping")).data.owed).toEqual([]);
    expect((await dad.tool("settle_up", { person_id: t.mum.id })).error).toBe(true);
  });

  it("keeps a budget only you see, and deletes only your own comment", async () => {
    const t = await family();
    const mum = await connectClaude(t, t.mum);
    const dad = await connectClaude(t, t.dad);
    await mum.tool("set_budget", { person_id: t.frankie.id, amount: 120 });
    expect(JSON.stringify((await mum.tool("get_shopping")).data.budgets)).toContain("12000");
    expect(JSON.stringify((await dad.tool("get_shopping")).data.budgets)).not.toContain("12000");
    await mum.tool("set_budget", { person_id: t.frankie.id, amount: null });
    expect(JSON.stringify((await mum.tool("get_shopping")).data.budgets)).not.toContain("12000");

    await mum.tool("add_comment", { list_id: t.listId, text: "I can pick it up" });
    const [comment] = (await mum.tool("get_list", { list_id: t.listId })).data.comments;
    expect((await dad.tool("delete_comment", { comment_id: comment.id })).error).toBe(true);
    expect((await mum.tool("delete_comment", { comment_id: comment.id })).error).toBe(false);
    expect((await mum.tool("get_list", { list_id: t.listId })).data.comments).toEqual([]);
  });
});
