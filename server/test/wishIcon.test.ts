import { describe, expect, it } from "vitest";
import { iconFor } from "../../web/src/wishIcon.tsx";

describe("the drawing on a wish without a photo", () => {
  it("is what the name says it is", () => {
    const names = {
      "Wool socks for hiking": "sock",
      "Book light": "lightbulb",
      "Tennis racket or balls": "ball",
      "Ski gloves": "mitten",
      "USB microphone": "microphone",
      "Rain pants": "pants",
      "Water bottle, 24 oz": "bottle",
      "Kitchen scale": "scale",
      "Leather card holder": "wallet",
      "Watch band": "watch",
      "Amazon.com: Queen Duvet Cover Set, White": "bed",
    };
    expect(Object.fromEntries(Object.keys(names).map((n) => [n, iconFor(n)]))).toEqual(names);
  });

  it("looks in parentheses when the name itself says nothing", () => {
    expect(iconFor("Star Racer: Deluxe (Switch 2 game)", "toy")).toBe("gamepad");
    expect(iconFor("Harvest Village (board game)", "toy")).toBe("dice");
    expect(iconFor("Trowel (for the garden)")).toBe("leaf");
  });

  it("is a book or a gift card when that's the category, whatever the title says", () => {
    expect(iconFor("The Hat and the Watch", "book")).toBe("book");
    expect(iconFor("Corner Coffee", "giftcard")).toBe("card");
  });

  it("is a plain gift, not a guess, when only a wide category is known", () => {
    for (const category of ["clothing", "toy", "electronics", "home", "kitchen", "beauty", "outdoors", "other", ""]) expect(iconFor("Something nice", category)).toBe("gift");
    expect(iconFor("A day out", "experience")).toBe("ticket");
    // A category someone typed is their own word for it.
    expect(iconFor("Something nice", "Jewelry")).toBe("gem");
  });
});
