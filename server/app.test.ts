// @vitest-environment node
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  createApp,
  generateTurn,
  hasDebugState,
  OpenAIResponsesGenerator,
  TURN_MAX_OUTPUT_TOKENS,
  type TextGenerator
} from "./app";

describe("server app", () => {
  it("creates an Express app and validates turn generation", async () => {
    const generator: TextGenerator = { generate: async (input) => `${input.agentName}:ok` };
    expect(createApp(generator).route).toBeDefined();
    await expect(
      generateTurn({
        agentName: "Mio",
        agentDescription: "facilitator",
        topic: "protocol",
        transcript: [],
        peerName: "Ren"
      }, generator)
    ).resolves.toEqual({ text: "Mio:ok" });
  });

  it("exposes debug state for OpenAI generator configuration", () => {
    const generator = new OpenAIResponsesGenerator("test-key", "gpt-test", {
      responses: {
        create: async () => ({ output_text: "unused" })
      }
    });
    expect(generator.debugState()).toMatchObject({
      model: "gpt-test",
      maxOutputTokens: TURN_MAX_OUTPUT_TOKENS,
      pid: expect.any(Number),
      requestCount: 0
    });
    expect(hasDebugState(generator)).toBe(true);
    expect(hasDebugState({ generate: async () => "x" })).toBe(false);
  });

  it("reports validation errors before generator execution", async () => {
    await expect(generateTurn({ agentName: "" }, { generate: async () => "unused" })).rejects.toBeInstanceOf(z.ZodError);
  });

  it("surfaces generator errors", async () => {
    await expect(
      generateTurn({
        agentName: "Mio",
        agentDescription: "facilitator",
        topic: "protocol",
        transcript: [],
        peerName: "Ren"
      }, {
        generate: async () => {
          throw new Error("boom");
        }
      })
    ).rejects.toThrow("boom");
  });

  it("requires an API key and calls the Responses API", async () => {
    expect(() => new OpenAIResponsesGenerator("")).toThrow("OPENAI_API_KEY");
    expect(new OpenAIResponsesGenerator("test-key").client.responses).toBeDefined();
    const generator = new OpenAIResponsesGenerator("test-key", "gpt-test", {
      responses: {
        create: async (payload: unknown) => {
          expect(payload).toMatchObject({ model: "gpt-test", max_output_tokens: TURN_MAX_OUTPUT_TOKENS });
          expect(String((payload as { instructions: string }).instructions)).toContain("only the next utterance");
          expect(String((payload as { instructions: string }).instructions)).toContain("spoken dialogue for voice playback");
          expect(String((payload as { instructions: string }).instructions)).toContain("1 or 2 short sentences");
          expect(String((payload as { instructions: string }).instructions)).toContain("Do not stop mid-sentence");
          expect(String((payload as { input: string }).input)).toContain("Private scene goal: protocol");
          return { output_text: "  こんにちは  " };
        }
      }
    });
    await expect(
      generator.generate({
        agentName: "Mio",
        agentDescription: "facilitator",
        topic: "protocol",
        transcript: [],
        peerName: "Ren"
      })
    ).resolves.toBe("こんにちは");
    await expect(
      generator.generate({
        agentName: "Mio",
        agentDescription: "facilitator",
        topic: "protocol",
        transcript: ["hello"],
        peerName: "Ren"
      })
    ).resolves.toBe("こんにちは");
    expect(generator.debugState()).toMatchObject({
      requestCount: 2,
      lastResponseStatus: "completed",
      lastIncompleteReason: null
    });
  });

  it("reports incomplete OpenAI responses instead of showing truncated text", async () => {
    const generator = new OpenAIResponsesGenerator("test-key", "gpt-test", {
      responses: {
        create: async () => ({
          output_text: "途中で",
          status: "incomplete",
          incomplete_details: { reason: "max_output_tokens" }
        })
      }
    });
    await expect(
      generator.generate({
        agentName: "Mio",
        agentDescription: "facilitator",
        topic: "protocol",
        transcript: [],
        peerName: "Ren"
      })
    ).rejects.toThrow("max_output_tokens");
  });

  it("reports incomplete OpenAI responses without a reason", async () => {
    const generator = new OpenAIResponsesGenerator("test-key", "gpt-test", {
      responses: {
        create: async () => ({
          output_text: "途中で",
          status: "incomplete",
          incomplete_details: null
        })
      }
    });
    await expect(
      generator.generate({
        agentName: "Mio",
        agentDescription: "facilitator",
        topic: "protocol",
        transcript: [],
        peerName: "Ren"
      })
    ).rejects.toThrow("unknown");
  });
});
