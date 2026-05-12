import { createConversationEvent } from "../protocol/builders";
import { createLocalAgentCard } from "../protocol/discovery";
import { decideTurn, type FloorState } from "../protocol/orchestration";
import { openSession } from "../protocol/session";
import { applyEventToParticipants, summarizeConversation } from "../protocol/state";
import type { AgentCard, ConversationEvent, ConversationStateSummary, HostDecision, ParticipantState } from "../protocol/schemas";
import type { LlmClient } from "./llm";

export interface SimulatorSnapshot {
  agents: AgentCard[];
  events: ConversationEvent[];
  decisions: HostDecision[];
  summary: ConversationStateSummary;
}

export type SnapshotListener = (snapshot: SimulatorSnapshot) => void;

export function createDefaultAgents(): AgentCard[] {
  return [
    createLocalAgentCard({
      agentId: "mio",
      displayName: "みお",
      description: "関西弁で、きさくで、声が大きく、すぐ下世話な方向に寄せる盛り上げ役",
      skills: ["雑談", "関西弁", "facilitation"],
      endpoint: "ws://localhost:8787/agents/mio"
    }),
    createLocalAgentCard({
      agentId: "ren",
      displayName: "れん",
      description: "お嬢様口調で、おしとやかだが、世間知らずで少しずれた受け答えをする令嬢",
      skills: ["お嬢様", "世間知らず", "protocol", "technical"],
      endpoint: "ws://localhost:8787/agents/ren"
    })
  ];
}

export async function runTwoAgentConversation(args: {
  llm: LlmClient;
  topic: string;
  now: string;
  turns: number;
  onSnapshot?: SnapshotListener;
  initialSnapshot?: SimulatorSnapshot;
}): Promise<SimulatorSnapshot> {
  if (args.turns < 1) {
    throw new Error("At least one turn is required.");
  }
  const conversationId = "conv_browser_demo";
  const agents = createDefaultAgents();
  openSession(conversationId, "host", agents, args.now, "2099-01-01T00:00:00.000Z");
  let participants: ParticipantState[] =
    args.initialSnapshot?.summary.participants ?? agents.map((agent) => ({
      participantId: agent.agentId,
      role: "speaker",
      present: true
    }));
  const events: ConversationEvent[] = [...(args.initialSnapshot?.events ?? [])];
  const decisions: HostDecision[] = [...(args.initialSnapshot?.decisions ?? [])];
  const floor: FloorState = { lastSpeaker: events.at(-1)?.sender, turnIndex: events.length };
  const publishSnapshot = args.onSnapshot ?? (() => undefined);

  const finalTurn = events.length + args.turns;
  for (let index = events.length; index < finalTurn; index += 1) {
    const previousEvent = events.at(-1);
    const decision = decideTurn({
      conversationId,
      decisionId: `decision_${index}`,
      timestamp: args.now,
      agents,
      state: floor,
      previousEvent
    });
    decisions.push(decision);
    const speaker = agents.find((agent) => agent.agentId === decision.selectedSpeaker)!;
    const peer = agents.find((agent) => agent.agentId !== speaker.agentId)!;
    const text = await args.llm.completeTurn({
      agentName: speaker.displayName,
      agentDescription: speaker.description!,
      topic: args.topic,
      transcript: events.map((event) => `${event.sender}: ${String(event.content)}`),
      peerName: peer.displayName
    });
    const event = createConversationEvent({
      conversationId,
      eventId: `event_${index}`,
      previousEventId: previousEvent?.eventId,
      timestamp: args.now,
      sender: speaker.agentId,
      targets: [peer.agentId],
      act: "inform",
      content: text,
      visibility: "participants"
    });
    events.push(event);
    participants = applyEventToParticipants(participants, event);
    floor.lastSpeaker = speaker.agentId;
    floor.turnIndex += 1;
    publishSnapshot({
      agents,
      events: [...events],
      decisions: [...decisions],
      summary: summarizeConversation(conversationId, participants, events)
    });
  }

  return {
    agents,
    events,
    decisions,
    summary: summarizeConversation(conversationId, participants, events)
  };
}
