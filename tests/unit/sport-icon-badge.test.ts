import { describe, expect, it } from "vitest";
import { getGenderBadgeClasses } from "@/lib/game/labels";

describe("getGenderBadgeClasses", () => {
  it("uses pink accent classes for girls teams", () => {
    const classes = getGenderBadgeClasses("girls");
    expect(classes).toContain("#ec4899");
    expect(classes).toContain("#fdf2f8");
  });

  it("uses blue accent classes for boys teams", () => {
    const classes = getGenderBadgeClasses("boys");
    expect(classes).toContain("#3b82f6");
    expect(classes).toContain("#eff6ff");
  });
});
