import "dotenv/config";
import express from "express";
import OpenAI from "openai";
import { z } from "zod";
import { agentCardWellKnownPath } from "../src/protocol/a2a";
import { createCapabilityGrant } from "../src/protocol/builders";
import { createDefaultAgents } from "../src/simulator/scenario";
import type { LlmTurnInput } from "../src/simulator/llm";
import { ProtocolRelay } from "./relay";

export interface TextGenerator {
  generate(input: LlmTurnInput): Promise<string>;
}

interface DebuggableTextGenerator extends TextGenerator {
  debugState(): LlmDebugState;
}

export interface LlmDebugState {
  model: string;
  maxOutputTokens: number;
  startedAt: string;
  pid: number;
  requestCount: number;
  lastRequestAt: string | null;
  lastRequestPromptLength: number | null;
  lastResponseStatus: string | null;
  lastResponseOutputLength: number | null;
  lastIncompleteReason: string | null;
}

export interface ResponsesClient {
  create(input: {
    model: string;
    instructions: string;
    input: string;
    max_output_tokens: number;
  }): Promise<{ output_text: string; status?: string; incomplete_details?: { reason?: string } | null }>;
}

const turnInputSchema = z.object({
  agentName: z.string().min(1),
  agentDescription: z.string().min(1),
  topic: z.string().min(1),
  transcript: z.array(z.string()),
  peerName: z.string().min(1)
}).strict();

export const TURN_MAX_OUTPUT_TOKENS = 1000;

export class OpenAIResponsesGenerator implements TextGenerator {
  readonly client: { responses: ResponsesClient };
  private readonly startedAt = new Date().toISOString();
  private readonly pid = process.pid;
  private requestCount = 0;
  private lastRequestAt: string | null = null;
  private lastRequestPromptLength: number | null = null;
  private lastResponseStatus: string | null = null;
  private lastResponseOutputLength: number | null = null;
  private lastIncompleteReason: string | null = null;

  constructor(
    apiKey = process.env.OPENAI_API_KEY,
    private readonly model = "gpt-5.4",
    client?: { responses: ResponsesClient }
  ) {
    if (apiKey === undefined || apiKey === "") {
      throw new Error("OPENAI_API_KEY is required for OpenAIResponsesGenerator.");
    }
    this.client = client ?? new OpenAI({ apiKey });
  }

  async generate(input: LlmTurnInput): Promise<string> {
    const transcript = input.transcript.length === 0 ? "まだ発話はありません。" : input.transcript.join("\n");
    const instructions = [
      "You are an embodied conversational agent in a two-agent C2C protocol simulator.",
      "Reply in Japanese with only the next utterance spoken by the named agent.",
      "Stay in first person as that agent and address the peer directly.",
      "This is spoken dialogue for voice playback, not written prose.",
      "Keep each turn compact and easy to say aloud: usually 1 or 2 short sentences, one topic only, and leave room for the other speaker.",
      "Ask at most one short question in a turn.",
      "Do not give long explanations, summaries, examples, lists, or multiple alternative phrasings.",
      "Avoid parentheses, quoted stage directions, and formal essay-like structure.",
      "Make the persona vivid and consistent. Mio speaks loud, casual Kansai dialect and often turns topics into nosy everyday gossip. Ren speaks like a sheltered, graceful young lady and misunderstands ordinary things with polite innocence.",
      "The scene goal is private host context, not a user question to answer.",
      "Do not explain the protocol, do not critique the conversation, and do not provide examples unless the peer explicitly asks.",
      "Do not stop mid-sentence. End the utterance with Japanese punctuation."
    ].join(" ");
    const prompt = `Agent: ${input.agentName}\nPersona: ${input.agentDescription}\nPeer: ${input.peerName}\nPrivate scene goal: ${input.topic}\nTranscript:\n${transcript}`;
    this.requestCount += 1;
    this.lastRequestAt = new Date().toISOString();
    this.lastRequestPromptLength = prompt.length;
    const response = await this.client.responses.create({
      model: this.model,
      instructions,
      input: prompt,
      max_output_tokens: TURN_MAX_OUTPUT_TOKENS
    });
    this.lastResponseStatus = response.status ?? "completed";
    this.lastResponseOutputLength = response.output_text.trim().length;
    this.lastIncompleteReason = response.incomplete_details?.reason ?? null;
    assertCompleteResponse(response);
    return response.output_text.trim();
  }

  debugState(): LlmDebugState {
    return {
      model: this.model,
      maxOutputTokens: TURN_MAX_OUTPUT_TOKENS,
      startedAt: this.startedAt,
      pid: this.pid,
      requestCount: this.requestCount,
      lastRequestAt: this.lastRequestAt,
      lastRequestPromptLength: this.lastRequestPromptLength,
      lastResponseStatus: this.lastResponseStatus,
      lastResponseOutputLength: this.lastResponseOutputLength,
      lastIncompleteReason: this.lastIncompleteReason
    };
  }
}

function assertCompleteResponse(response: { status?: string; incomplete_details?: { reason?: string } | null }): void {
  if (response.status === "incomplete") {
    throw new Error(`OpenAI response was incomplete: ${response.incomplete_details?.reason ?? "unknown"}`);
  }
}

export function hasDebugState(generator: TextGenerator): generator is DebuggableTextGenerator {
  return typeof (generator as Partial<DebuggableTextGenerator>).debugState === "function";
}

export async function generateTurn(input: unknown, generator: TextGenerator): Promise<{ text: string }> {
  const parsed = turnInputSchema.parse(input);
  return { text: await generator.generate(parsed) };
}

/* v8 ignore start */
export function createApp(generator: TextGenerator, relay = createDefaultRelay()): express.Express {
  const app = express();
  app.use(express.json());
  app.get(agentCardWellKnownPath, (_request, response) => {
    response.json(relay.agentCard("host"));
  });
  app.get("/api/health", (_request, response) => {
    response.json({ ok: true });
  });
  app.get("/api/debug/llm", (_request, response) => {
    response.json(hasDebugState(generator) ? generator.debugState() : null);
  });
  app.get("/api/agents", (request, response) => {
    response.json({ agents: relay.discoverAgents(String(request.query.skill ?? "")) });
  });
  app.post("/api/agents", (request, response, next) => {
    try {
      response.status(201).json({ agent: relay.registerAgent(request.body) });
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/a2a/hello", (request, response) => {
    const result = relay.acceptHello(request.body);
    response.status(result.accepted ? 200 : 400).json(result);
  });
  app.post("/api/conversations/:conversationId/invites", (request, response, next) => {
    try {
      response.status(201).json({
        invite: relay.issueInvite(request.params.conversationId, request.body.requestedRole, request.body.grant)
      });
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/conversations/:conversationId/accept", (request, response) => {
    const result = relay.acceptInvite(request.body.hello, request.params.conversationId, String(request.body.agentId));
    response.status(result.accepted ? 200 : 400).json(result);
  });
  app.get("/api/conversations/:conversationId", (request, response) => {
    response.json(relay.snapshot(request.params.conversationId));
  });
  app.post("/api/conversations/:conversationId/events", (request, response, next) => {
    try {
      response.status(201).json({ event: relay.publishEvent({ ...request.body, conversationId: request.params.conversationId }) });
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/conversations/:conversationId/decisions", (request, response, next) => {
    try {
      response.status(201).json({ decision: relay.publishDecision({ ...request.body, conversationId: request.params.conversationId }) });
    } catch (error) {
      next(error);
    }
  });
  app.post("/api/turn", async (request, response, next) => {
    try {
      response.json(await generateTurn(request.body, generator));
    } catch (error) {
      next(error);
    }
  });
  app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
    const status = error instanceof z.ZodError ? 400 : 500;
    response.status(status).json({ error: error instanceof Error ? error.message : "Unknown error" });
  });
  return app;
}
/* v8 ignore stop */

export function createDefaultRelay(): ProtocolRelay {
  const relay = new ProtocolRelay();
  relay.registerAgent({
    protocolVersion: "0.1.0",
    agentId: "host",
    displayName: "C2C Host",
    description: "Local HTTP relay and floor-control host",
    supportedTransports: [{ kind: "relay", endpoint: "http://localhost:8787", bindingUri: "urn:c2c:binding:http-relay:local" }],
    capabilities: {
      canSpeak: false,
      supportsReaction: false,
      supportsHandoff: true,
      supportsProposal: true,
      supportsSummaryResume: true
    },
    skills: ["floor-control", "relay"],
    auth: { schemes: ["none"], publicCardOnly: true }
  });
  for (const agent of createDefaultAgents()) {
    relay.registerAgent({
      ...agent,
      supportedTransports: [{ kind: "relay", endpoint: "http://localhost:8787", bindingUri: "urn:c2c:binding:http-relay:local" }]
    });
    relay.issueInvite(
      "conv_browser_demo",
      "speaker",
      createCapabilityGrant("conv_browser_demo", "host", agent.agentId, new Date(0).toISOString(), "2099-01-01T00:00:00.000Z", true)
    );
  }
  return relay;
}
