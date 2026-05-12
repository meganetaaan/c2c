import { describe, expect, it } from "vitest";
import { createCapabilityGrant, createConversationEvent, createHostDecision, isoNow, randomId } from "./builders";
import { collectCapabilityProposals, eventNeedsDelegation, selectProposal } from "./delegation";
import { createLocalAgentCard, discoverCompatibleAgents } from "./discovery";
import { chooseNextSpeaker, decideTurn } from "./orchestration";
import {
  agentCardSchema,
  agentHelloSchema,
  capabilityGrantSchema,
  contentTypeSchema,
  conversationActSchema,
  conversationEventSchema,
  conversationInviteSchema,
  conversationStateSummarySchema,
  decisionTypeSchema,
  type AgentCard,
  hostDecisionSchema,
  hostRuntimeSchema,
  hostTypeSchema,
  participantStateSchema,
  reasonCodeSchema,
  transcriptVisibilitySchema,
  transportKindSchema,
  visibilitySchema
} from "./schemas";
import { openSession } from "./session";
import { applyEventToParticipants, summarizeConversation } from "./state";

const now = "2026-05-11T00:00:00.000Z";
const later = "2099-01-01T00:00:00.000Z";

function agents(): [AgentCard, AgentCard] {
  return [
    createLocalAgentCard({
      agentId: "mio",
      displayName: "Mio",
      description: "facilitator",
      skills: ["facilitation"],
      endpoint: "ws://localhost/mio"
    }),
    createLocalAgentCard({
      agentId: "ren",
      displayName: "Ren",
      description: "protocol expert",
      skills: ["protocol"],
      endpoint: "ws://localhost/ren"
    })
  ];
}

describe("schema layer", () => {
  it("accepts every documented enum value", () => {
    expect(transportKindSchema.options).toEqual(["websocket", "mqtt", "webrtc", "matrix", "ble", "relay"]);
    expect(conversationActSchema.options).toContain("summary");
    expect(contentTypeSchema.options).toEqual(["text/plain", "application/json", "audio/ref"]);
    expect(visibilitySchema.options).toEqual(["public", "participants", "host-only"]);
    expect(transcriptVisibilitySchema.options).toEqual(["none", "summary", "full"]);
    expect(hostTypeSchema.options).toContain("operator");
    expect(hostRuntimeSchema.options).toContain("operatorConsole");
    expect(decisionTypeSchema.options).toContain("publishSummary");
    expect(reasonCodeSchema.options).toContain("manualOverride");
  });

  it("validates all minimum protocol objects", () => {
    const [agent] = agents();
    expect(agentCardSchema.parse(agent).agentId).toBe("mio");
    expect(agentHelloSchema.parse(openSession("conv", "host", [agent], now, later).hellos[0]).profile).toBe("local");
    expect(capabilityGrantSchema.parse(openSession("conv", "host", [agent], now, later).grants[0]).permissions.canSpeak).toBe(true);
    expect(conversationInviteSchema.parse(openSession("conv", "host", [agent], now, later).invites[0]).requestedRole).toBe("speaker");
    const event = createConversationEvent({
      conversationId: "conv",
      eventId: "event",
      timestamp: now,
      sender: "mio",
      targets: ["ren"],
      act: "join",
      contentType: "application/json",
      content: { ok: true },
      confidence: 1,
      visibility: "public"
    });
    expect(conversationEventSchema.parse(event).contentType).toBe("application/json");
    const decision = createHostDecision({
      decisionId: "decision",
      conversationId: "conv",
      timestamp: now,
      decisionType: "requestReactionOnly",
      targetParticipants: ["ren"],
      visibleUtterance: "nod",
      nonSpeakingReactions: [{ participant: "ren", reaction: "nod" }]
    });
    expect(hostDecisionSchema.parse(decision).hostType).toBe("policy");
    const participant = participantStateSchema.parse({ participantId: "mio", role: "speaker", present: true });
    expect(conversationStateSummarySchema.parse(summarizeConversation("conv", [participant], [event])).recentEventIds).toEqual(["event"]);
  });
});

describe("discovery and session layers", () => {
  it("creates A2A-style local cards and filters by transport, version, capability, and skill", () => {
    const [mio, ren] = agents();
    const silent = agentCardSchema.parse({ ...ren, agentId: "silent", capabilities: { ...ren.capabilities, canSpeak: false } });
    expect(discoverCompatibleAgents([mio, ren, silent], "protocol").map((agent) => agent.agentId)).toEqual(["ren"]);
    expect(discoverCompatibleAgents([mio, ren], "").map((agent) => agent.agentId)).toEqual(["mio", "ren"]);
  });

  it("opens hellos, grants, and invites for every participant", () => {
    const session = openSession("conv", "host", agents(), now, later);
    expect(session.hellos).toHaveLength(2);
    expect(session.grants.map((grant) => grant.permissions.transcriptVisibility)).toEqual(["full", "full"]);
    expect(session.invites.map((invite) => invite.grant.subject)).toEqual(["mio", "ren"]);
    expect(session.grants[0]!.permissions.canSpeak).toBe(true);
    expect(createCapabilityGrant("conv", "host", "observer", now, later, false).permissions.transcriptVisibility).toBe("summary");
  });
});

describe("conversation, orchestration, delegation, and state layers", () => {
  it("generates ids and conversation events with defaults", () => {
    expect(Date.parse(isoNow())).not.toBeNaN();
    expect(randomId("event")).toMatch(/^event_/);
    const event = createConversationEvent({
      conversationId: "conv",
      eventId: "event",
      timestamp: now,
      sender: "mio",
      targets: ["ren"],
      act: "inform",
      content: "hello"
    });
    expect(event.contentType).toBe("text/plain");
  });

  it("selects explicit speakers, rotates normal speakers, and rejects empty floors", () => {
    const [mio, ren] = agents();
    expect(chooseNextSpeaker([mio, ren], { lastSpeaker: "mio", turnIndex: 0 }).agentId).toBe("ren");
    expect(chooseNextSpeaker([mio], { lastSpeaker: "mio", turnIndex: 3 }).agentId).toBe("mio");
    expect(chooseNextSpeaker([mio, ren], { turnIndex: 0 }, "ren").agentId).toBe("ren");
    expect(() => chooseNextSpeaker([], { turnIndex: 0 })).toThrow("No agents");
  });

  it("creates host decisions for normal turns and handoff turns", () => {
    const normal = decideTurn({
      conversationId: "conv",
      decisionId: "decision_0",
      timestamp: now,
      agents: agents(),
      state: { turnIndex: 0 }
    });
    expect(normal.reasonCode).toBe("topicPlan");
    const handoff = createConversationEvent({
      conversationId: "conv",
      eventId: "event_0",
      timestamp: now,
      sender: "mio",
      targets: ["ren"],
      act: "handoff",
      content: "ren"
    });
    expect(
      decideTurn({
        conversationId: "conv",
        decisionId: "decision_1",
        timestamp: now,
        agents: agents(),
        state: { turnIndex: 1 },
        previousEvent: handoff
      }).reasonCode
    ).toBe("explicitAddress");
  });

  it("collects proposals, resolves ties, detects delegation, and rejects empty bids", () => {
    expect(collectCapabilityProposals(agents(), "protocol はどう動く?").map((proposal) => proposal.agentId)).toEqual(["ren", "mio"]);
    expect(collectCapabilityProposals(agents(), "unknown").map((proposal) => proposal.agentId)).toEqual(["mio", "ren"]);
    expect(selectProposal([{ agentId: "a", confidence: 0.5, reason: "x" }]).agentId).toBe("a");
    expect(() => selectProposal([])).toThrow("empty bid set");
    expect(
      eventNeedsDelegation(
        createConversationEvent({
          conversationId: "conv",
          eventId: "event",
          timestamp: now,
          sender: "mio",
          targets: ["ren"],
          act: "request",
          content: "誰が答えられる?"
        })
      )
    ).toBe(true);
    expect(
      eventNeedsDelegation(
        createConversationEvent({
          conversationId: "conv",
          eventId: "event2",
          timestamp: now,
          sender: "mio",
          targets: ["ren"],
          act: "inform",
          content: "hello"
        })
      )
    ).toBe(false);
  });

  it("applies join, leave, and ordinary events, then summarizes recent history", () => {
    const base = [
      { participantId: "mio", role: "speaker" as const, present: true },
      { participantId: "ren", role: "speaker" as const, present: true }
    ];
    const leave = createConversationEvent({
      conversationId: "conv",
      eventId: "event_leave",
      timestamp: now,
      sender: "mio",
      targets: ["ren"],
      act: "leave",
      content: "bye"
    });
    const join = createConversationEvent({
      conversationId: "conv",
      eventId: "event_join",
      timestamp: now,
      sender: "mio",
      targets: ["ren"],
      act: "join",
      content: "back"
    });
    const unchanged = createConversationEvent({
      conversationId: "conv",
      eventId: "event_info",
      timestamp: now,
      sender: "ren",
      targets: ["mio"],
      act: "inform",
      content: "info"
    });
    expect(applyEventToParticipants(base, leave)[0]).toMatchObject({ present: false, lastEventId: "event_leave" });
    expect(applyEventToParticipants(base, join)[0]).toMatchObject({ present: true, lastEventId: "event_join" });
    expect(applyEventToParticipants(base, unchanged)[0]).toMatchObject({ present: true });
    expect(summarizeConversation("conv", base, [leave, join, unchanged]).summary).toContain("ren:inform");
  });
});
