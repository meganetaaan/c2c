// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createCapabilityGrant, createConversationEvent, createHostDecision } from "../src/protocol/builders";
import { createLocalAgentCard } from "../src/protocol/discovery";
import { createDefaultRelay } from "./app";
import { ProtocolRelay } from "./relay";

const now = "2026-05-11T00:00:00.000Z";
const later = "2099-01-01T00:00:00.000Z";

function hello(agentId = "mio") {
  return {
    protocolVersion: "0.1.0",
    sessionNonce: "nonce",
    agentId,
    profile: "local",
    transportHints: ["websocket"]
  };
}

function card(agentId = "mio") {
  return createLocalAgentCard({
    agentId,
    displayName: agentId,
    description: "test agent",
    skills: ["protocol"],
    endpoint: `ws://localhost/${agentId}`
  });
}

describe("ProtocolRelay", () => {
  it("registers, discovers, and retrieves AgentCards", () => {
    const relay = new ProtocolRelay();
    expect(relay.agentCard("mio")).toBeUndefined();
    relay.registerAgent(card("mio"));
    relay.registerAgent(card("ren"));
    expect(relay.agentCard("mio")?.displayName).toBe("mio");
    expect(relay.discoverAgents("protocol").map((agent) => agent.agentId)).toEqual(["mio", "ren"]);
    expect(relay.discoverAgents("missing")).toEqual([]);
    expect(relay.acceptHello(hello("mio"))).toMatchObject({ accepted: true });
  });

  it("issues and accepts A2A invites", () => {
    const relay = new ProtocolRelay();
    relay.registerAgent(card("mio"));
    const invite = relay.issueInvite("conv", "speaker", createCapabilityGrant("conv", "host", "mio", now, later, true));
    expect(invite.grant.subject).toBe("mio");
    expect(relay.acceptInvite(hello("mio"), "conv", "mio")).toMatchObject({ accepted: true, invite });
    expect(relay.acceptInvite(hello("mio"), "conv", "ren")).toEqual({ accepted: false, reason: "invalid-conversation-invite" });
  });

  it("publishes events, decisions, subscriptions, and snapshots", () => {
    const relay = new ProtocolRelay();
    relay.registerAgent(card("mio"));
    const seen: string[] = [];
    const unsubscribe = relay.subscribe("conv", (message) => seen.push(message.kind));
    const event = relay.publishEvent(
      createConversationEvent({
        conversationId: "conv",
        eventId: "event",
        timestamp: now,
        sender: "mio",
        targets: ["ren"],
        act: "inform",
        content: "hello"
      })
    );
    const decision = relay.publishDecision(
      createHostDecision({
        decisionId: "decision",
        conversationId: "conv",
        timestamp: now,
        decisionType: "selectSpeaker",
        selectedSpeaker: "mio",
        targetParticipants: ["ren"]
      })
    );
    unsubscribe();
    expect(event.eventId).toBe("event");
    expect(decision.decisionId).toBe("decision");
    expect(seen).toEqual(["conversation-event", "host-decision"]);
    expect(relay.snapshot("conv")).toMatchObject({ events: [event], decisions: [decision] });
  });

  it("creates a default relay with host and demo agents", () => {
    const relay = createDefaultRelay();
    expect(relay.agentCard("host")?.supportedTransports[0]?.kind).toBe("relay");
    expect(relay.discoverAgents().map((agent) => agent.agentId)).toEqual(["host", "mio", "ren"]);
    expect(relay.acceptInvite(hello("mio"), "conv_browser_demo", "mio")).toMatchObject({ accepted: true });
  });
});
