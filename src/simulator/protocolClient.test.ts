import { describe, expect, it } from "vitest";
import { inspectProtocol } from "./protocolClient";

describe("protocol inspector client", () => {
  it("checks discovery, A2A, transport publish, and snapshot endpoints", async () => {
    const originalFetch = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.endsWith("/.well-known/agent-card.json")) {
        return Response.json({ protocolVersion: "0.1.0", agentId: "host", displayName: "Host", supportedTransports: [], capabilities: {} });
      }
      if (url.endsWith("/api/agents")) {
        return Response.json({ agents: [{ protocolVersion: "0.1.0", agentId: "mio", displayName: "Mio", supportedTransports: [], capabilities: {} }] });
      }
      if (url.endsWith("/api/debug/llm")) {
        return Response.json({ model: "gpt-test", maxOutputTokens: 1000, pid: 1, startedAt: "2026-05-12T00:00:00.000Z", requestCount: 0, lastRequestAt: null, lastRequestPromptLength: null, lastResponseStatus: null, lastResponseOutputLength: null, lastIncompleteReason: null });
      }
      if (url.endsWith("/api/a2a/hello")) {
        return Response.json({ accepted: true });
      }
      if (url.endsWith("/events")) {
        return Response.json({ event: JSON.parse(String(init?.body)) });
      }
      if (url.endsWith("/decisions")) {
        return Response.json({ decision: JSON.parse(String(init?.body)) });
      }
      return Response.json({ agents: [], events: [{ eventId: "event" }], decisions: [{ decisionId: "decision" }] });
    };
    const inspection = await inspectProtocol();
    globalThis.fetch = originalFetch;
    expect(inspection.hostCard.agentId).toBe("host");
    expect(inspection.agents[0]?.agentId).toBe("mio");
    expect(inspection.llmDebug?.maxOutputTokens).toBe(1000);
    expect(inspection.helloAccepted).toBe(true);
    expect(inspection.publishedEvent.sender).toBe("mio");
    expect(inspection.publishedDecision.selectedSpeaker).toBe("ren");
    expect(calls.map((call) => call.split(" ")[0])).toEqual(["GET", "GET", "GET", "POST", "POST", "POST", "GET"]);
  });

  it("throws on failed endpoint checks", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response("bad", { status: 500 });
    await expect(inspectProtocol()).rejects.toThrow("500");
    globalThis.fetch = originalFetch;
  });
});
