import { expect } from "vitest";
import { ORIGIN, setup } from "./helpers.ts";
import type { JoinAnswer, PlanView } from "../../shared/plans.ts";

type T = ReturnType<typeof setup>;
export type Call = (method: string, path: string, body?: unknown) => Promise<{ status: number; json: any }>;

/** A browser nobody is signed in on: it keeps the cookies it's given, like a real one. */
export function browser(t: T, start: Record<string, string> = {}) {
  const jar = new Map(Object.entries(start));
  const call: Call = async (method, path, body) => {
    const res = await t.app.request(path, {
      method,
      headers: { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), Origin: ORIGIN, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      jar.set(pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1));
    }
    return { status: res.status, json: await res.json() };
  };
  return { call, jar };
}

export const names = (v: PlanView) => v.people.map((p) => p.name);
export const personIn = (v: PlanView, name: string) => v.people.find((p) => p.name === name)!;
export const needIn = (v: PlanView, title: string) => v.needs.find((n) => n.title === title)!;
/** What someone's been asked to bring, by its name on the list. */
export const askIn = (v: PlanView, name: string, title: string) => v.asks!.find((a) => a.personId === personIn(v, name).id && a.needId === needIn(v, title).id)!;
/** "Lasagna by Mum, Dad": what's being brought, and who by. */
export const brought = (v: PlanView) => v.bringing.map((b) => `${b.qty > 1 ? `${b.qty} ` : ""}${b.what || v.needs.find((n) => n.id === b.needId)?.title} by ${b.by.map((id) => v.people.find((p) => p.id === id)!.name).join(", ")}`);

/** Frankie's potluck, on the day before it, with a way to look at it as anyone. */
export async function potluck(over: Record<string, unknown> = {}) {
  const t = setup();
  const frankie = t.person("Frankie");
  const mum = t.person("Mum");
  // Frankie brought Mum to Wishy, so they know each other there.
  t.db.prepare("UPDATE users SET invited_by = ? WHERE id = ?").run(frankie.id, mum.id);
  const started = await frankie.call("POST", "/api/plans", { title: "Potluck at Mum's", startsOn: "2026-12-06", starter: "potluck", ...over });
  expect(started.status).toBe(200);
  const id = started.json.id as string;
  const see = async (who: { call: Call }) => (await who.call("GET", `/api/plans/${id}`)).json as PlanView;
  const link = (await see(frankie)).link!;
  const join = async (who: { call: Call }, body: unknown = {}) => (await who.call("POST", `/api/plan-links/${link}/join`, body)).json as JoinAnswer;
  const guest = async (name: string) => {
    const b = browser(t);
    expect(await join(b, { name })).toEqual({ id });
    return b;
  };
  const invite = (...who: { id: string }[]) => frankie.call("POST", `/api/plans/${id}/invites`, { userIds: who.map((w) => w.id) });
  return { ...t, frankie, mum, id, link, see, join, guest, invite };
}
