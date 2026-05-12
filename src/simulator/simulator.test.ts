import { describe, expect, it } from "vitest";
import { HttpLlmClient, MockLlmClient, type LlmTurnInput } from "./llm";
import { createDefaultAgents, runTwoAgentConversation, type SimulatorSnapshot } from "./scenario";

const input: LlmTurnInput = {
  agentName: "other",
  agentDescription: "facilitator",
  topic: "protocol",
  transcript: [],
  peerName: "peer"
};

describe("LLM clients", () => {
  it("mock client handles first and follow-up turns", async () => {
    const client = new MockLlmClient();
    await expect(client.completeTurn(input)).resolves.toContain("はじめまして、otherです");
    await expect(client.completeTurn({ ...input, transcript: ["hello"] })).resolves.toContain("peerさん、ありがとうございます");
    await expect(client.completeTurn({ ...input, agentName: "みお" })).resolves.toContain("まいど、みおやで");
    await expect(client.completeTurn({ ...input, agentName: "みお", transcript: ["hello"], peerName: "れん" })).resolves.toContain("せやろせやろ");
    await expect(client.completeTurn({ ...input, agentName: "れん" })).resolves.toContain("ごきげんよう");
    await expect(client.completeTurn({ ...input, agentName: "れん", transcript: ["hello"] })).resolves.toContain("わたくし");
  });

  it("HTTP client returns valid payload text and rejects HTTP or invalid payloads", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ text: "ok" }), { status: 200 });
    await expect(new HttpLlmClient("/ok").completeTurn(input)).resolves.toBe("ok");
    globalThis.fetch = async () => new Response("no", { status: 503 });
    await expect(new HttpLlmClient("/fail").completeTurn(input)).rejects.toThrow("503");
    globalThis.fetch = async () => new Response(JSON.stringify({ nope: true }), { status: 200 });
    await expect(new HttpLlmClient("/bad").completeTurn(input)).rejects.toThrow("invalid");
    globalThis.fetch = originalFetch;
  });
});

describe("browser scenario core", () => {
  it("creates default C2C agents", () => {
    expect(createDefaultAgents().map((agent) => agent.displayName)).toEqual(["みお", "れん"]);
    expect(createDefaultAgents().map((agent) => agent.description)).toEqual([
      "関西弁で、きさくで、声が大きく、すぐ下世話な方向に寄せる盛り上げ役",
      "お嬢様口調で、おしとやかだが、世間知らずで少しずれた受け答えをする令嬢"
    ]);
  });

  it("runs a two-agent conversation with host decisions and state summary", async () => {
    const snapshots: SimulatorSnapshot[] = [];
    const snapshot = await runTwoAgentConversation({
      llm: new MockLlmClient(),
      topic: "protocol はどう動く?",
      now: "2026-05-11T00:00:00.000Z",
      turns: 4,
      onSnapshot: (next) => snapshots.push(next)
    });
    expect(snapshot.agents).toHaveLength(2);
    expect(snapshot.decisions.map((decision) => decision.selectedSpeaker)).toEqual(["mio", "ren", "mio", "ren"]);
    expect(snapshot.events.map((event) => event.act)).toEqual(["inform", "inform", "inform", "inform"]);
    expect(snapshot.summary.recentEventIds).toEqual(["event_0", "event_1", "event_2", "event_3"]);
    expect(snapshots.map((next) => next.events.length)).toEqual([1, 2, 3, 4]);
  });

  it("runs non-delegating topics as inform turns", async () => {
    const snapshot = await runTwoAgentConversation({
      llm: new MockLlmClient(),
      topic: "自己紹介",
      now: "2026-05-11T00:00:00.000Z",
      turns: 2
    });
    expect(snapshot.events.map((event) => event.act)).toEqual(["inform", "inform"]);
  });

  it("continues from an existing snapshot in four-turn chunks", async () => {
    const first = await runTwoAgentConversation({
      llm: new MockLlmClient(),
      topic: "自己紹介",
      now: "2026-05-11T00:00:00.000Z",
      turns: 4
    });
    const secondSnapshots: SimulatorSnapshot[] = [];
    const second = await runTwoAgentConversation({
      llm: new MockLlmClient(),
      topic: "自己紹介",
      now: "2026-05-11T00:00:01.000Z",
      turns: 4,
      initialSnapshot: first,
      onSnapshot: (next) => secondSnapshots.push(next)
    });
    expect(second.events.map((event) => event.eventId)).toEqual([
      "event_0",
      "event_1",
      "event_2",
      "event_3",
      "event_4",
      "event_5",
      "event_6",
      "event_7"
    ]);
    expect(second.decisions.map((decision) => decision.selectedSpeaker)).toEqual(["mio", "ren", "mio", "ren", "mio", "ren", "mio", "ren"]);
    expect(secondSnapshots.map((next) => next.events.length)).toEqual([5, 6, 7, 8]);
  });

  it("rejects empty simulations", async () => {
    await expect(
      runTwoAgentConversation({
        llm: new MockLlmClient(),
        topic: "x",
        now: "2026-05-11T00:00:00.000Z",
        turns: 0
      })
    ).rejects.toThrow("At least one turn");
  });
});
