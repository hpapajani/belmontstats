import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    interactions = { create };
  },
}));

import { askGemini } from "@/lib/ai-search/gemini";

const OLD_ENV = process.env.GEMINI_API_KEY;

describe("askGemini tool-calling round trip", () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    create.mockReset();
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = OLD_ENV;
  });

  it("returns text directly when the model answers with no tool call", async () => {
    create.mockResolvedValueOnce({
      id: "int_1",
      steps: [
        { type: "model_output", content: [{ type: "text", text: '{"answer":"hi","sourceUrl":null}' }] },
      ],
    });

    const result = await askGemini("question", "system");
    expect(result).toBe('{"answer":"hi","sourceUrl":null}');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("executes a tool call, feeds the result back via previous_interaction_id, and returns the follow-up text", async () => {
    create
      .mockResolvedValueOnce({
        id: "int_1",
        steps: [
          {
            type: "function_call",
            id: "call_1",
            name: "getAthleteStats",
            arguments: { name: "Jane Doe" },
          },
        ],
      })
      .mockResolvedValueOnce({
        id: "int_2",
        steps: [
          { type: "model_output", content: [{ type: "text", text: '{"answer":"3 goals","sourceUrl":null}' }] },
        ],
      });

    const execute = vi.fn().mockResolvedValue([{ firstName: "Jane" }]);
    const result = await askGemini("question", "system", {
      definitions: [{ name: "getAthleteStats", description: "d", parameters: {} }],
      execute,
    });

    expect(result).toBe('{"answer":"3 goals","sourceUrl":null}');
    expect(execute).toHaveBeenCalledWith("getAthleteStats", { name: "Jane Doe" });
    expect(create).toHaveBeenCalledTimes(2);

    const secondCallArgs = create.mock.calls[1]![0];
    expect(secondCallArgs.previous_interaction_id).toBe("int_1");
    expect(secondCallArgs.input).toEqual([
      {
        type: "function_result",
        call_id: "call_1",
        name: "getAthleteStats",
        result: JSON.stringify([{ firstName: "Jane" }]),
      },
    ]);
  });

  it("throws AISearchUnavailableError when the API call itself fails", async () => {
    create.mockRejectedValueOnce(new Error("network error"));
    await expect(askGemini("q", "s")).rejects.toThrow();
  });

  it("throws AISearchUnavailableError if no text ever arrives within the round-trip ceiling", async () => {
    // Every round returns another function_call, never a model_output — must not loop forever.
    create.mockResolvedValue({
      id: "int_loop",
      steps: [
        { type: "function_call", id: "call_x", name: "getAthleteStats", arguments: {} },
      ],
    });
    const execute = vi.fn().mockResolvedValue({});

    await expect(
      askGemini("q", "s", {
        definitions: [{ name: "getAthleteStats", description: "d", parameters: {} }],
        execute,
      }),
    ).rejects.toThrow();
    // Bounded, not infinite.
    expect(create.mock.calls.length).toBeLessThan(10);
  });
});
