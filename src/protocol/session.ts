import { createAgentHello, createCapabilityGrant, createConversationInvite } from "./builders";
import type { AgentCard, AgentHello, CapabilityGrant, ConversationInvite } from "./schemas";

export interface SessionHandshake {
  hellos: AgentHello[];
  grants: CapabilityGrant[];
  invites: ConversationInvite[];
}

export function openSession(
  conversationId: string,
  hostId: string,
  agents: AgentCard[],
  issuedAt: string,
  expiresAt: string
): SessionHandshake {
  const hellos = agents.map((agent) => createAgentHello(agent, `${conversationId}_${agent.agentId}`));
  const grants = agents.map((agent) =>
    createCapabilityGrant(conversationId, hostId, agent.agentId, issuedAt, expiresAt, agent.capabilities.canSpeak === true)
  );
  const invites = grants.map((grant) => createConversationInvite(conversationId, "speaker", grant));
  return { hellos, grants, invites };
}
