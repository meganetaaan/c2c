import { conversationStateSummarySchema, protocolVersion, type ConversationEvent, type ParticipantState } from "./schemas";

export function applyEventToParticipants(participants: ParticipantState[], event: ConversationEvent): ParticipantState[] {
  return participants.map((participant) => {
    if (participant.participantId !== event.sender) {
      return participant;
    }
    const present = event.act === "leave" ? false : event.act === "join" ? true : participant.present;
    return { ...participant, present, lastEventId: event.eventId };
  });
}

export function summarizeConversation(conversationId: string, participants: ParticipantState[], events: ConversationEvent[]) {
  const recent = events.slice(-5);
  return conversationStateSummarySchema.parse({
    protocolVersion,
    conversationId,
    participants,
    recentEventIds: recent.map((event) => event.eventId),
    summary: recent.map((event) => `${event.sender}:${event.act}`).join(" | ")
  });
}
