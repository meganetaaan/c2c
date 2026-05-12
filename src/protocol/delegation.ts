import type { AgentCard, ConversationEvent } from "./schemas";

export interface Proposal {
  agentId: string;
  confidence: number;
  reason: string;
}

export function collectCapabilityProposals(agents: AgentCard[], topic: string): Proposal[] {
  const normalizedTopic = topic.toLowerCase();
  return agents
    .map((agent) => {
      const skillHit = agent.skills?.some((skill) => normalizedTopic.includes(skill.toLowerCase())) === true;
      return {
        agentId: agent.agentId,
        confidence: skillHit ? 0.9 : 0.35,
        reason: skillHit ? "skill-match" : "generalist"
      };
    })
    .sort((left, right) => right.confidence - left.confidence || left.agentId.localeCompare(right.agentId));
}

export function selectProposal(proposals: Proposal[]): Proposal {
  const [winner] = proposals;
  if (winner === undefined) {
    throw new Error("Cannot select a proposal from an empty bid set.");
  }
  return winner;
}

export function eventNeedsDelegation(event: ConversationEvent): boolean {
  return event.act === "request" && typeof event.content === "string" && event.content.includes("?");
}
