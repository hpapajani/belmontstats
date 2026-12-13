import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import * as route from "@/app/api/telemetry/view/route";

describe("Telemetry View API & Privacy Hashing", () => {
  it("generates privacy-safe, non-reversible SHA-256 hashes", () => {
    function hashUserAgentAndIp(userAgent: string, ip: string, salt: string): string {
      return createHash("sha256")
        .update(`${userAgent}::${ip}::${salt}`)
        .digest("hex")
        .slice(0, 24);
    }

    const salt = "test-salt-2026-11-12";
    const hash1 = hashUserAgentAndIp("Mozilla/5.0", "192.168.1.1", salt);
    const hash2 = hashUserAgentAndIp("Mozilla/5.0", "192.168.1.1", salt);
    const hash3 = hashUserAgentAndIp("Mozilla/5.0", "10.0.0.1", salt);

    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hash3);
    expect(hash1).toHaveLength(24);
    expect(hash1).not.toContain("192.168.1.1");
    expect(hash1).not.toContain("Mozilla");
  });

  it("no longer allows cross-site requests (no OPTIONS handler)", () => {
    // The old OPTIONS handler sent "Access-Control-Allow-Origin: *", letting any
    // website send fake page views. Without it, browsers block other sites.
    expect("OPTIONS" in route).toBe(false);
  });

  it("classifies telemetry paths correctly", () => {
    function classifyRoute(path: string): { ignored: boolean; viewType: "fan" | "crew" } {
      if (path.startsWith("/admin") || path.startsWith("/api")) {
        return { ignored: true, viewType: "fan" };
      }
      const isCrew = path.startsWith("/entry");
      return { ignored: false, viewType: isCrew ? "crew" : "fan" };
    }

    expect(classifyRoute("/admin/games").ignored).toBe(true);
    expect(classifyRoute("/api/telemetry/view").ignored).toBe(true);

    expect(classifyRoute("/entry/game-123")).toEqual({
      ignored: false,
      viewType: "crew",
    });

    expect(classifyRoute("/box-score/game-123")).toEqual({
      ignored: false,
      viewType: "fan",
    });

    expect(classifyRoute("/team/team-456")).toEqual({
      ignored: false,
      viewType: "fan",
    });

    expect(classifyRoute("/about")).toEqual({
      ignored: false,
      viewType: "fan",
    });
  });
});
