import { describe, expect, it } from "vitest";
import { ICONS, guessIcon } from "../../shared/icons.ts";

describe("guessing an icon from a name", () => {
  it("picks sensible ones", () => {
    expect(guessIcon("Fire Emblem: Fortune's Weave (Switch 2 game)")).toBe("🎮");
    expect(guessIcon("Wool hiking socks")).toBe("🧦");
    expect(guessIcon("Pour-over kettle")).toBe("☕");
    expect(guessIcon("A good paperback atlas")).toBe("📚");
  });
  it("puts a plant pot in the garden, not the kitchen", () => {
    expect(guessIcon("Plant pot")).toBe("🌱");
    expect(guessIcon("Cast iron pot")).toBe("🍳");
    expect(guessIcon("Garden gloves")).toBe("🌱");
  });
  it("doesn't match inside other words, and says nothing when nothing fits", () => {
    expect(guessIcon("Ballet tickets")).toBe("");
    expect(guessIcon("Something nice")).toBe("");
    expect(guessIcon("")).toBe("");
  });
  it("only guesses icons the owner could also pick", () => {
    const pickable = new Set(ICONS.map(([e]) => e));
    for (const t of ["switch", "plant", "socks", "kettle", "book", "pan", "ring", "scarf", "pillow"]) expect(pickable.has(guessIcon(t))).toBe(true);
  });
});
