import { describe, expect, it } from "vitest";
import { DESKTOP_ASPECT, clampCrop, cropToCss, frameSize } from "@/lib/ui/crop";

describe("crop maths", () => {
  it("the biggest frame fits the photo's width for a wide frame, its height for a square one", () => {
    expect(frameSize(2000, 1000, DESKTOP_ASPECT, 1)).toEqual([2000, 625]); // wide frame: width-limited
    expect(frameSize(600, 400, 1, 1)).toEqual([400, 400]); // square frame on a 600x400 photo: height-limited
  });

  it("zooming in makes the frame smaller", () => {
    expect(frameSize(2000, 1000, DESKTOP_ASPECT, 2)[0]).toBe(1000);
  });

  it("keeps the frame inside the photo", () => {
    const c = clampCrop({ cx: -5, cy: 9, zoom: 1 }, 2000, 1000, DESKTOP_ASPECT);
    expect(c.cx).toBe(0.5); // a full-width frame can only sit in the middle horizontally
    expect(c.cy).toBeCloseTo(1 - 625 / 2 / 1000); // pushed up from the bottom edge
  });

  it("clamps zoom to 1..4", () => {
    expect(clampCrop({ cx: 0.5, cy: 0.5, zoom: 99 }, 2000, 1000, 1).zoom).toBe(4);
    expect(clampCrop({ cx: 0.5, cy: 0.5, zoom: 0 }, 2000, 1000, 1).zoom).toBe(1);
  });

  it("css offsets are zero when the frame starts at the photo's top-left corner", () => {
    const css = cropToCss({ cx: 0.5, cy: 0.3125, zoom: 1 }, 2000, 1000, DESKTOP_ASPECT, 1000);
    expect(css.backgroundPosition).toBe("0px 0px");
    expect(css.backgroundSize).toBe("1000px 500px");
  });
});
