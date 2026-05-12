import {
  agentHelloSchema,
  capabilityGrantSchema,
  conversationEventSchema,
  conversationInviteSchema,
  hostDecisionSchema,
  protocolVersion,
  type AgentCard,
  type AgentHello,
  type CapabilityGrant,
  type ConversationEvent,
  type ConversationInvite,
  type HostDecision
} from "./schemas";

export type Clock = () => string;
export type IdFactory = (prefix: string) => string;

export const isoNow: Clock = () => new Date().toISOString();

export const randomId: IdFactory = (prefix) => `${prefix}_${crypto.randomUUID()}`;

export function createAgentHello(agent: AgentCard, sessionNonce: string): AgentHello {
  return agentHelloSchema.parse({
    protocolVersion,
    sessionNonce,
    agentId: agent.agentId,
    profile: "local",
    transportHints: agent.supportedTransports.map((transport) => transport.kind)
  });
}

export function createCapabilityGrant(
  conversationId: string,
  issuer: string,
  subject: string,
  issuedAt: string,
  expiresAt: string,
  canSpeak: boolean
): CapabilityGrant {
  return capabilityGrantSchema.parse({
    grantId: `grant_${subject}`,
    conversationId,
    issuer,
    subject,
    issuedAt,
    expiresAt,
    permissions: {
      canSpeak,
      canReceiveDirectedSpeech: true,
      canPerformOwnShellReactions: true,
      canUseOwnBusinessTools: false,
      canUseHostTools: false,
      transcriptVisibility: canSpeak ? "full" : "summary"
    },
    allowedToolScopes: [],
    revocable: true
  });
}

export function createConversationInvite(
  conversationId: string,
  requestedRole: ConversationInvite["requestedRole"],
  grant: CapabilityGrant
): ConversationInvite {
  return conversationInviteSchema.parse({
    protocolVersion,
    conversationId,
    requestedRole,
    grant
  });
}

export function createConversationEvent(args: {
  conversationId: string;
  eventId: string;
  previousEventId?: string;
  timestamp: string;
  sender: string;
  targets: string[];
  act: ConversationEvent["act"];
  contentType?: ConversationEvent["contentType"];
  content: unknown;
  confidence?: number;
  visibility?: ConversationEvent["visibility"];
}): ConversationEvent {
  return conversationEventSchema.parse({
    protocolVersion,
    contentType: "text/plain",
    ...args
  });
}

export function createHostDecision(args: {
  decisionId: string;
  conversationId: string;
  timestamp: string;
  hostType?: HostDecision["hostType"];
  hostRuntime?: HostDecision["hostRuntime"];
  decisionType: HostDecision["decisionType"];
  selectedSpeaker?: string;
  targetParticipants: string[];
  reasonCode?: HostDecision["reasonCode"];
  visibleUtterance?: string;
  nonSpeakingReactions?: HostDecision["nonSpeakingReactions"];
}): HostDecision {
  return hostDecisionSchema.parse({
    hostType: "policy",
    ...args
  });
}
