import { createHostDecision } from "./builders";
import type { AgentCard, ConversationEvent, HostDecision } from "./schemas";

export interface FloorState {
  lastSpeaker?: string;
  turnIndex: number;
}

export function chooseNextSpeaker(agents: AgentCard[], state: FloorState, explicitTarget?: string): AgentCard {
  if (agents.length === 0) {
    throw new Error("No agents are available for floor control.");
  }
  const explicit = explicitTarget === undefined ? undefined : agents.find((agent) => agent.agentId === explicitTarget);
  if (explicit) {
    return explicit;
  }
  const candidates = agents.filter((agent) => agent.agentId !== state.lastSpeaker);
  const pool = candidates.length > 0 ? candidates : agents;
  return pool[state.turnIndex % pool.length]!;
}

export function decideTurn(args: {
  conversationId: string;
  decisionId: string;
  timestamp: string;
  agents: AgentCard[];
  state: FloorState;
  previousEvent?: ConversationEvent;
}): HostDecision {
  const explicitTarget = args.previousEvent?.act === "handoff" ? String(args.previousEvent.content) : undefined;
  const speaker = chooseNextSpeaker(args.agents, args.state, explicitTarget);
  const reasonCode = explicitTarget === undefined ? "topicPlan" : "explicitAddress";
  const targets = args.agents.filter((agent) => agent.agentId !== speaker.agentId).map((agent) => agent.agentId);
  return createHostDecision({
    decisionId: args.decisionId,
    conversationId: args.conversationId,
    timestamp: args.timestamp,
    hostRuntime: "companion",
    decisionType: "selectSpeaker",
    selectedSpeaker: speaker.agentId,
    targetParticipants: targets,
    reasonCode,
    nonSpeakingReactions: targets.map((participant) => ({ participant, reaction: "listen" }))
  });
}
