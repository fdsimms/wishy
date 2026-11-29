import { describe, expect, it } from "vitest";
import { family, setup } from "./helpers.ts";

describe("the tour of how Wishy works", () => {
  it("opens by itself until it's been closed once, for each person on their own", async () => {
    const t = await family();
    expect((await t.mum.call("GET", "/api/me")).json.tourSeen).toBe(false);
    expect(await t.mum.call("POST", "/api/me/tour")).toEqual({ status: 200, json: { ok: true } });
    expect((await t.mum.call("GET", "/api/me")).json.tourSeen).toBe(true);
    // Closing it again (after opening it from the menu) is fine, and Dad still gets his.
    expect((await t.mum.call("POST", "/api/me/tour")).status).toBe(200);
    expect((await t.dad.call("GET", "/api/me")).json.tourSeen).toBe(false);
  });

  it("needs you to be signed in", async () => {
    const t = setup();
    const res = await t.app.request("/api/me/tour", { method: "POST", headers: { Origin: "https://frankiesimms.com" } });
    expect(res.status).toBe(401);
  });
});
