import { acceptA2AHandshake, parseDiscoveredAgentCard, type A2AHandshakeResult } from "../src/protocol/a2a";
import { createConversationInvite } from "../src/protocol/builders";
import { InMemoryTransportAdapter, type TransportMessage } from "../src/protocol/transport";
import {
  capabilityGrantSchema,
  conversationEventSchema,
  hostDecisionSchema,
  type AgentCard,
  type ConversationEvent,
  type ConversationInvite,
  type HostDecision
} from "../src/protocol/schemas";

export interface ConversationSnapshot {
  agents: AgentCard[];
  events: ConversationEvent[];
  decisions: HostDecision[];
}

export class ProtocolRelay {
  private readonly agents = new Map<string, AgentCard>();
  private readonly invites = new Map<string, ConversationInvite>();
  private readonly transport = new InMemoryTransportAdapter();

  registerAgent(payload: unknown): AgentCard {
    const card = parseDiscoveredAgentCard(payload);
    this.agents.set(card.agentId, card);
    return card;
  }

  agentCard(agentId: string): AgentCard | undefined {
    return this.agents.get(agentId);
  }

  discoverAgents(requiredSkill = ""): AgentCard[] {
    return [...this.agents.values()].filter((agent) => requiredSkill === "" || agent.skills?.includes(requiredSkill) === true);
  }

  acceptHello(payload: unknown): A2AHandshakeResult {
    return acceptA2AHandshake(payload);
  }

  issueInvite(conversationId: string, requestedRole: ConversationInvite["requestedRole"], grantPayload: unknown): ConversationInvite {
    const grant = capabilityGrantSchema.parse(grantPayload);
    const invite = createConversationInvite(conversationId, requestedRole, grant);
    this.invites.set(`${conversationId}:${grant.subject}`, invite);
    return invite;
  }

  acceptInvite(helloPayload: unknown, conversationId: string, agentId: string): A2AHandshakeResult {
    const invite = this.invites.get(`${conversationId}:${agentId}`);
    if (invite === undefined) {
      return { accepted: false, reason: "invalid-conversation-invite" };
    }
    return acceptA2AHandshake(helloPayload, invite);
  }

  publishEvent(payload: unknown): ConversationEvent {
    const event = conversationEventSchema.parse(payload);
    this.transport.publish({ kind: "conversation-event", payload: event });
    return event;
  }

  publishDecision(payload: unknown): HostDecision {
    const decision = hostDecisionSchema.parse(payload);
    this.transport.publish({ kind: "host-decision", payload: decision });
    return decision;
  }

  subscribe(conversationId: string, listener: (message: TransportMessage) => void): () => void {
    return this.transport.subscribe(conversationId, listener);
  }

  snapshot(conversationId: string): ConversationSnapshot {
    const messages = this.transport.history(conversationId);
    return {
      agents: [...this.agents.values()],
      events: messages.flatMap((message) => (message.kind === "conversation-event" ? [message.payload] : [])),
      decisions: messages.flatMap((message) => (message.kind === "host-decision" ? [message.payload] : []))
    };
  }
}
