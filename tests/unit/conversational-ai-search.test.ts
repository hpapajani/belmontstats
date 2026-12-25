import { describe, expect, it, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const createMock = vi.fn();

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    interactions = { create: createMock };
  },
}));

import { askGemini, askGeminiWithInteraction, getLastInteractionId } from "@/lib/ai-search/gemini";

const projectRoot = path.resolve(import.meta.dirname, "../..");

describe("Conversational Google AI Overview Search", () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    createMock.mockReset();
  });

  describe("Multi-turn Interaction Chaining in gemini.ts", () => {
    it("passes previous_interaction_id when continuing a conversation", async () => {
      createMock.mockResolvedValueOnce({
        id: "int_followup",
        steps: [
          {
            type: "model_output",
            content: [{ type: "text", text: '{"answer":"They won 3-1","sourceUrl":null}' }],
          },
        ],
      });

      const result = await askGeminiWithInteraction(
        "What was the score?",
        "You are sports assistant",
        undefined,
        "int_previous_turn",
      );

      expect(result.text).toBe('{"answer":"They won 3-1","sourceUrl":null}');
      expect(result.interactionId).toBe("int_followup");
      expect(createMock).toHaveBeenCalledTimes(1);

      const callArgs = createMock.mock.calls[0]![0];
      expect(callArgs.previous_interaction_id).toBe("int_previous_turn");
      expect(callArgs.input).toBe("What was the score?");
      expect(getLastInteractionId()).toBe("int_followup");
    });

    it("gracefully retries without previous_interaction_id if the interaction is stale", async () => {
      createMock
        .mockRejectedValueOnce(new Error("Interaction int_stale expired"))
        .mockResolvedValueOnce({
          id: "int_fresh_fallback",
          steps: [
            {
              type: "model_output",
              content: [{ type: "text", text: '{"answer":"Fresh start answer","sourceUrl":null}' }],
            },
          ],
        });

      const result = await askGeminiWithInteraction(
        "Who scored?",
        "System prompt",
        undefined,
        "int_stale",
      );

      expect(result.text).toBe('{"answer":"Fresh start answer","sourceUrl":null}');
      expect(result.interactionId).toBe("int_fresh_fallback");
      expect(createMock).toHaveBeenCalledTimes(2);

      // First call attempted with stale interaction
      expect(createMock.mock.calls[0]![0].previous_interaction_id).toBe("int_stale");
      // Second call retried fresh without previous_interaction_id
      expect(createMock.mock.calls[1]![0].previous_interaction_id).toBeUndefined();
    });

    it("askGemini convenience wrapper returns string while updating interaction ID", async () => {
      createMock.mockResolvedValueOnce({
        id: "int_conv_wrapper",
        steps: [
          {
            type: "model_output",
            content: [{ type: "text", text: '{"answer":"Jane scored 2 goals","sourceUrl":null}' }],
          },
        ],
      });

      const text = await askGemini("How many goals?", "System", undefined, "int_turn_1");
      expect(text).toBe('{"answer":"Jane scored 2 goals","sourceUrl":null}');
      expect(getLastInteractionId()).toBe("int_conv_wrapper");
    });
  });

  describe("Search UI source inspection", () => {
    const searchFiles = [
      "app/(public)/search/page.tsx",
      "app/(public)/search/search-chat.tsx",
      "app/(public)/search/widgets.tsx",
      "app/(public)/search/loading.tsx",
      "lib/ai-search/templates.ts",
      "lib/ai-search/chips.ts",
    ];
    const read = (rel: string) => fs.readFileSync(path.join(projectRoot, rel), "utf-8");

    it("has every search component in its assigned path", () => {
      for (const relPath of searchFiles) {
        expect(fs.existsSync(path.join(projectRoot, relPath))).toBe(true);
      }
    });

    it("removes the old AI Overview card, entity grid and search form", () => {
      for (const gone of ["search-form.tsx", "ai-overview-card.tsx", "ai-overview-skeleton.tsx", "entity-card-grid.tsx", "follow-up-chips.tsx"]) {
        expect(fs.existsSync(path.join(projectRoot, "app/(public)/search", gone))).toBe(false);
      }
    });

    it("sends only entity context and the question to /api/search, never answer text", () => {
      const chat = read("app/(public)/search/search-chat.tsx");
      expect(chat).toContain("/api/search");
      expect(chat).toContain("context");
      // Look for a chat-history field being sent to the API ("history:"). The bare
      // word "history" also appears in window.history (the browser back button),
      // which is harmless, so we only ban the field form.
      expect(chat).not.toMatch(/history\s*:/);
      expect(chat).not.toContain("answer:");
    });

    it("shows the photo band only on the start screen", () => {
      const chat = read("app/(public)/search/search-chat.tsx");
      expect(chat).toContain("showBand = turns.length === 0");
    });

    it("marks the page noindex and runs ?q= links through the router only", () => {
      const page = read("app/(public)/search/page.tsx");
      expect(page).toContain("index: false");
      expect(page).toContain("routerOnly: true");
    });

    it("shows Copy link only when the answer is shareable", () => {
      const chat = read("app/(public)/search/search-chat.tsx");
      expect(chat).toContain("Copy link");
      expect(chat).toContain("r.shareQuery");
    });

    it("has no em dashes, en dashes or double hyphens in user-facing files", () => {
      for (const relPath of searchFiles) {
        const content = read(relPath);
        expect(content).not.toContain("—");
        expect(content).not.toContain("–");
        expect(content).not.toContain(" -- ");
      }
    });

    it("has no AI buzzwords or filler cliches", () => {
      const banned = ["delve", "testament", "pivotal", "landscape", "beacon", "tapestry", "groundbreaking", "revolutionize", "nestled"];
      for (const relPath of searchFiles) {
        const content = read(relPath).toLowerCase();
        for (const word of banned) expect(content).not.toContain(word);
      }
    });
  });
});
