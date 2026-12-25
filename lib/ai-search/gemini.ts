import { GoogleGenAI } from "@google/genai";
import { AISearchUnavailableError } from "@/lib/errors";
import type { ToolDefinition } from "./tools";

/**
 * research.md #5 originally chose gemini-3.1-flash-lite via the
 * Interactions API — the newest Flash-Lite tier available at the time
 * (cheaper/faster than plain Flash), matching this feature's small
 * per-query workload. Upgraded to gemini-3.5-flash-lite once it shipped,
 * same tier/tradeoff, newer model.
 */
const MODEL = "gemini-3.5-flash-lite";

/** Hard ceiling on tool-call round trips per question — avoids an infinite loop if the model keeps calling tools. */
const MAX_TOOL_ROUNDS = 4;

function requireApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is required");
  }
  return apiKey;
}

/** Builds the "unavailable" error and keeps the original error as `cause` (callers use it to spot a 429). */
function unavailable(cause: unknown): AISearchUnavailableError {
  const err = new AISearchUnavailableError();
  (err as Error).cause = cause;
  return err;
}

let client: GoogleGenAI | undefined;

function getClient(): GoogleGenAI {
  client ??= new GoogleGenAI({ apiKey: requireApiKey() });
  return client;
}

/** Narrows one of the SDK's internal (unexported) Step union members without needing its type name. */
function isModelOutputText(
  part: unknown,
): part is { type: "text"; text: string } {
  return (
    typeof part === "object" &&
    part !== null &&
    (part as { type?: unknown }).type === "text" &&
    typeof (part as { text?: unknown }).text === "string"
  );
}

function isFunctionCallStep(
  step: unknown,
): step is {
  type: "function_call";
  id: string;
  name: string;
  arguments: Record<string, unknown>;
} {
  return (
    typeof step === "object" &&
    step !== null &&
    (step as { type?: unknown }).type === "function_call"
  );
}

function extractModelOutputText(steps: unknown[]): string | null {
  for (const step of steps) {
    if (
      typeof step === "object" &&
      step !== null &&
      (step as { type?: unknown }).type === "model_output"
    ) {
      const content = (step as { content?: unknown[] }).content ?? [];
      const text = content
        .filter(isModelOutputText)
        .map((part) => part.text)
        .join("")
        .trim();
      if (text.length > 0) {
        return text;
      }
    }
  }
  return null;
}

export interface ToolConfig {
  definitions: ToolDefinition[];
  execute: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}

let latestInteractionId: string | null = null;

export function getLastInteractionId(): string | null {
  return latestInteractionId;
}

/**
 * Executes a Gemini request with support for multi-turn interactions
 * via `previousInteractionId` and tool round-trips.
 */
export async function askGeminiWithInteraction(
  prompt: string,
  systemInstruction: string,
  toolConfig?: ToolConfig,
  previousInteractionId?: string | null,
): Promise<{ text: string; interactionId: string | null }> {
  const model = getClient();
  const tools = toolConfig?.definitions.map((d) => ({
    type: "function" as const,
    name: d.name,
    description: d.description,
    parameters: d.parameters,
  }));

  let interaction;
  try {
    const params: {
      model: string;
      input: string;
      system_instruction: string;
      tools?: typeof tools;
      previous_interaction_id?: string;
    } = {
      model: MODEL,
      input: prompt,
      system_instruction: systemInstruction,
      tools,
    };
    if (previousInteractionId) {
      params.previous_interaction_id = previousInteractionId;
    }
    interaction = await model.interactions.create(params);
  } catch (firstError) {
    // If a multi-turn previous interaction ID expired or failed, retry fresh without it
    if (previousInteractionId) {
      try {
        interaction = await model.interactions.create({
          model: MODEL,
          input: prompt,
          system_instruction: systemInstruction,
          tools,
        });
      } catch (retryError) {
        throw unavailable(retryError);
      }
    } else {
      throw unavailable(firstError);
    }
  }

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const steps: unknown[] = interaction.steps;
    const text = extractModelOutputText(steps);
    if (text !== null) {
      latestInteractionId = interaction.id ?? null;
      return { text, interactionId: interaction.id ?? null };
    }

    const callSteps = steps.filter(isFunctionCallStep);
    if (callSteps.length === 0 || !toolConfig) {
      break;
    }

    const results = await Promise.all(
      callSteps.map(async (step) => {
        const result = await toolConfig.execute(step.name, step.arguments);
        return {
          type: "function_result" as const,
          call_id: step.id,
          name: step.name,
          result: JSON.stringify(result),
        };
      }),
    );

    try {
      interaction = await model.interactions.create({
        model: MODEL,
        previous_interaction_id: interaction.id,
        input: results,
        system_instruction: systemInstruction,
        tools,
      });
    } catch (roundError) {
      throw unavailable(roundError);
    }
  }

  throw unavailable(new Error("Gemini kept calling tools without answering"));
}

/**
 * Sends `prompt` to Gemini Flash-Lite and returns its raw text answer.
 * When `toolConfig` is provided, the model may call one or more of the
 * declared tools before answering — this function executes each call via
 * `toolConfig.execute()` and feeds the result back (research.md #1),
 * looping up to MAX_TOOL_ROUNDS times.
 * Supports multi-turn interaction chaining via optional `previousInteractionId`.
 */
export async function askGemini(
  prompt: string,
  systemInstruction: string,
  toolConfig?: ToolConfig,
  previousInteractionId?: string | null,
): Promise<string> {
  const { text } = await askGeminiWithInteraction(
    prompt,
    systemInstruction,
    toolConfig,
    previousInteractionId,
  );
  return text;
}
