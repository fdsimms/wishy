import { describe, expect, it } from "vitest";
import { addTax, parseRate } from "../../shared/tax.ts";

describe("parseRate", () => {
  it("reads a percent with or without the sign", () => {
    expect(parseRate("8.25")).toBe(8.25);
    expect(parseRate(" 8.25% ")).toBe(8.25);
    expect(parseRate("7")).toBe(7);
  });
  it("treats blank as no rate and anything else as invalid", () => {
    expect(parseRate("")).toBeNull();
    expect(parseRate("  ")).toBeNull();
    expect(parseRate("about 8")).toBeUndefined();
    expect(parseRate("-5")).toBeUndefined();
    expect(parseRate("8.")).toBeUndefined();
    expect(parseRate("31")).toBeUndefined();
  });
});

describe("addTax", () => {
  it("adds the tax and rounds it to the nearest cent", () => {
    expect(addTax(1399, 8.25)).toEqual({ taxCents: 115, totalCents: 1514 });
    expect(addTax(1000, 7)).toEqual({ taxCents: 70, totalCents: 1070 });
    expect(addTax(1, 8)).toEqual({ taxCents: 0, totalCents: 1 });
  });
  it("adds nothing at a rate of zero", () => {
    expect(addTax(2999, 0)).toEqual({ taxCents: 0, totalCents: 2999 });
  });
});
