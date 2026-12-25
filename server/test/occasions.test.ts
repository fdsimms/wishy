import { describe, expect, it } from "vitest";
import { comingUp } from "../../shared/occasions.ts";
import { family } from "./helpers.ts";

// Each person has a birthday, Christmas and any other occasions of their own. A gift is for one of them (or a
// day the giver picks), and the person finds out who got it the day after.

const BIRTHDAY = { key: "birthday", name: "Birthday", date: "2027-01-03" };
const CHRISTMAS = { key: "christmas", name: "Christmas", date: "2026-12-25" };

async function withDates() {
  const t = await family();
  const { json } = await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { birthday: "01-03", occasions: [{ name: "Housewarming", date: "2027-02-10" }] });
  return { ...t, party: json.dates.custom[0].id as string };
}

describe("a person's occasions", () => {
  it("are what's coming up, soonest first", async () => {
    const t = await withDates();
    const { json } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    expect(json.occasions).toEqual([CHRISTMAS, BIRTHDAY, { key: t.party, name: "Housewarming", date: "2027-02-10" }]);
    // Only whoever changes the list is given the settings themselves.
    expect(json).not.toHaveProperty("dates");
  });

  it("come round again each year, and a one-off goes once it's past", async () => {
    const t = await withDates();
    t.clock.now = new Date(2027, 2, 1, 12);
    const { json } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    expect(json.occasions).toEqual([
      { ...CHRISTMAS, date: "2027-12-25" },
      { ...BIRTHDAY, date: "2028-01-03" },
    ]);
  });

  it("can leave out Christmas and the birthday", async () => {
    const t = await withDates();
    const { json } = await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { christmas: false, birthday: "", occasions: [] });
    expect(json.occasions).toEqual([]);
    expect(json.dates).toEqual({ birthday: "", christmas: false, custom: [] });
    // With nothing coming up, a gift needs a day.
    const refused = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    expect(refused).toEqual({ status: 400, json: { error: "Pick the day they find out who got it." } });
  });

  it("aren't guessed for a gift once the next is over six months away", async () => {
    const t = await family();
    const claim = (body?: object) => t.mum.call("POST", `/api/items/${t.itemId}/claim`, body);
    // The day after Christmas, the only thing coming up is the next one.
    t.clock.now = new Date(2026, 11, 26, 12);
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.occasions).toEqual([{ ...CHRISTMAS, date: "2027-12-25" }]);
    expect(await claim()).toEqual({ status: 400, json: { error: "Pick what it's for. The next occasion is more than six months away." } });
    expect((await claim({ occasion: "christmas" })).status).toBe(200);
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0]).toMatchObject({ forName: "Christmas", revealOn: "2027-12-26" });
  });

  it("are guessed from half a year before", () => {
    expect(comingUp([{ ...CHRISTMAS, date: "2027-12-25" }], "2027-06-24")).toBeUndefined();
    expect(comingUp([{ ...CHRISTMAS, date: "2027-12-25" }], "2027-06-25")?.key).toBe("christmas");
    expect(comingUp([], "2027-06-25")).toBeUndefined();
  });

  it("are the owner's to change, and are checked", async () => {
    const t = await withDates();
    const patch = async (body: object) => (await t.frankie.call("PATCH", `/api/lists/${t.listId}`, body)).status;
    expect((await t.mum.call("PATCH", `/api/lists/${t.listId}`, { birthday: "05-05" })).status).toBe(403);
    expect(await patch({ birthday: "13-01" })).toBe(400);
    expect(await patch({ birthday: "02-30" })).toBe(400);
    expect(await patch({ birthday: "02-29" })).toBe(200);
    expect(await patch({ occasions: [{ name: "Party" }] })).toBe(400);
    expect(await patch({ occasions: [{ id: "someone-elses", name: "Party", date: "2027-05-05" }] })).toBe(400);
  });

  it("say what each gift is for in the giver's shopping", async () => {
    const t = await withDates();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: "birthday" });
    const { json } = await t.mum.call("GET", "/api/shopping");
    expect(json.gifts[0]).toMatchObject({ forName: "Birthday", revealOn: "2027-01-04" });
  });

  it("keep a January birthday's gift in Your shopping after Christmas", async () => {
    const t = await withDates();
    const { json: view } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Watch" });
    const watch = view.items.find((i: { title: string }) => i.title === "Watch").id;
    await t.mum.call("POST", `/api/items/${watch}/claim`, { occasion: "birthday" });
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: "christmas" });
    const shown = async () => {
      const s = (await t.mum.call("GET", "/api/shopping")).json;
      return [s.gifts, s.past].map((l: { title: string }[]) => l.map((g) => g.title));
    };
    t.clock.now = new Date(2026, 11, 27, 12);
    expect(await shown()).toEqual([["Watch"], ["AeroPress Go"]]);
    t.mailer.sent.length = 0;
    await t.frankie.call("PATCH", `/api/items/${watch}`, { title: "Wrist watch" });
    expect(t.mailer.sent.map((m) => m.to)).toEqual(["mum@example.com"]);
    t.clock.now = new Date(2027, 0, 4, 12);
    expect((await shown())[0]).toEqual([]);
  });
});
