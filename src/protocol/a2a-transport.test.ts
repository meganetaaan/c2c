import { describe, expect, it } from "vitest";
import { acceptA2AHandshake, agentCardWellKnownPath, parseDiscoveredAgentCard } from "./a2a";
import { createCapabilityGrant, createConversationEvent, createConversationInvite, createHostDecision } from "./builders";
import { createLocalAgentCard } from "./discovery";
import { conversationIdOf, InMemoryTransportAdapter, parseTransportMessage } from "./transport";

const now = "2026-05-11T00:00:00.000Z";
const later = "2099-01-01T00:00:00.000Z";

function card() {
  return createLocalAgentCard({
    agentId: "mio",
    displayName: "Mio",
    description: "facilitator",
    skills: ["facilitation"],
    endpoint: "ws://localhost/mio"
  });
}

describe("A2A protocol helpers", () => {
  it("parses discovered agent cards and publishes the well-known path", () => {
    expect(agentCardWellKnownPath).toBe("/.well-known/agent-card.json");
    expect(parseDiscoveredAgentCard(card()).agentId).toBe("mio");
  });

  it("accepts valid hello-only and invite-bound handshakes", () => {
    const hello = {
      protocolVersion: "0.1.0",
      sessionNonce: "nonce",
      agentId: "mio",
      profile: "local",
      transportHints: ["websocket"]
    };
    expect(acceptA2AHandshake(hello)).toMatchObject({ accepted: true, hello });
    const grant = createCapabilityGrant("conv", "host", "mio", now, later, true);
    const invite = createConversationInvite("conv", "speaker", grant);
    expect(acceptA2AHandshake(hello, invite)).toMatchObject({ accepted: true, invite });
  });

  it("rejects malformed handshakes and mismatched grants", () => {
    expect(acceptA2AHandshake({ agentId: "" })).toEqual({ accepted: false, reason: "invalid-agent-hello" });
    const hello = {
      protocolVersion: "0.1.0",
      sessionNonce: "nonce",
      agentId: "mio",
      profile: "local",
      transportHints: ["websocket"]
    };
    expect(acceptA2AHandshake(hello, { bad: true })).toEqual({ accepted: false, reason: "invalid-conversation-invite" });
    const invite = createConversationInvite("conv", "speaker", createCapabilityGrant("conv", "host", "ren", now, later, true));
    expect(acceptA2AHandshake(hello, invite)).toEqual({ accepted: false, reason: "grant-subject-mismatch" });
  });
});

describe("transport adapter", () => {
  it("parses and routes conversation events and host decisions", () => {
    const transport = new InMemoryTransportAdapter();
    const seen: string[] = [];
    const unsubscribe = transport.subscribe("conv", (message) => {
      seen.push(`${message.kind}:${conversationIdOf(message)}`);
    });
    const event = createConversationEvent({
      conversationId: "conv",
      eventId: "event",
      timestamp: now,
      sender: "mio",
      targets: ["ren"],
      act: "inform",
      content: "hello"
    });
    const decision = createHostDecision({
      decisionId: "decision",
      conversationId: "conv",
      timestamp: now,
      decisionType: "selectSpeaker",
      selectedSpeaker: "ren",
      targetParticipants: ["mio"]
    });
    transport.publish(parseTransportMessage({ kind: "conversation-event", payload: event }));
    transport.publish(parseTransportMessage({ kind: "host-decision", payload: decision }));
    unsubscribe();
    transport.publish(parseTransportMessage({ kind: "conversation-event", payload: { ...event, eventId: "event2" } }));
    expect(seen).toEqual(["conversation-event:conv", "host-decision:conv"]);
    expect(transport.history("conv")).toHaveLength(3);
    expect(transport.history("other")).toEqual([]);
  });

  it("publishes without listeners", () => {
    const transport = new InMemoryTransportAdapter();
    const decision = createHostDecision({
      decisionId: "decision",
      conversationId: "conv",
      timestamp: now,
      decisionType: "yieldTurn",
      targetParticipants: []
    });
    transport.publish({ kind: "host-decision", payload: decision });
    expect(transport.history("conv")).toHaveLength(1);
  });

  it("keeps a subscription bucket until the last listener unsubscribes", () => {
    const transport = new InMemoryTransportAdapter();
    const seen: string[] = [];
    const unsubscribeA = transport.subscribe("conv", () => seen.push("a"));
    const unsubscribeB = transport.subscribe("conv", () => seen.push("b"));
    unsubscribeA();
    const decision = createHostDecision({
      decisionId: "decision",
      conversationId: "conv",
      timestamp: now,
      decisionType: "yieldTurn",
      targetParticipants: []
    });
    transport.publish({ kind: "host-decision", payload: decision });
    unsubscribeB();
    expect(seen).toEqual(["b"]);
  });
});
