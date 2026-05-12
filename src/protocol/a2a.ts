import {
  agentCardSchema,
  agentHelloSchema,
  conversationInviteSchema,
  type AgentCard,
  type AgentHello,
  type ConversationInvite
} from "./schemas";

export const agentCardWellKnownPath = "/.well-known/agent-card.json" as const;

export type A2AHandshakeResult =
  | { accepted: true; hello: AgentHello; invite?: ConversationInvite }
  | { accepted: false; reason: string };

export function parseDiscoveredAgentCard(payload: unknown): AgentCard {
  return agentCardSchema.parse(payload);
}

export function acceptA2AHandshake(payload: unknown, invite?: unknown): A2AHandshakeResult {
  const hello = agentHelloSchema.safeParse(payload);
  if (!hello.success) {
    return { accepted: false, reason: "invalid-agent-hello" };
  }
  if (invite === undefined) {
    return { accepted: true, hello: hello.data };
  }
  const parsedInvite = conversationInviteSchema.safeParse(invite);
  if (!parsedInvite.success) {
    return { accepted: false, reason: "invalid-conversation-invite" };
  }
  if (parsedInvite.data.grant.subject !== hello.data.agentId) {
    return { accepted: false, reason: "grant-subject-mismatch" };
  }
  return { accepted: true, hello: hello.data, invite: parsedInvite.data };
}
