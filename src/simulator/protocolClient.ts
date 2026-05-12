import { createConversationEvent, createHostDecision } from "../protocol/builders";
import type { AgentCard, ConversationEvent, HostDecision } from "../protocol/schemas";

export interface ProtocolInspection {
  hostCard: AgentCard;
  agents: AgentCard[];
  llmDebug: {
    model: string;
    maxOutputTokens: number;
    startedAt: string;
    pid: number;
    requestCount: number;
    lastRequestAt: string | null;
    lastRequestPromptLength: number | null;
    lastResponseStatus: string | null;
    lastResponseOutputLength: number | null;
    lastIncompleteReason: string | null;
  } | null;
  helloAccepted: boolean;
  publishedEvent: ConversationEvent;
  publishedDecision: HostDecision;
  snapshot: {
    agents: AgentCard[];
    events: ConversationEvent[];
    decisions: HostDecision[];
  };
}

export async function inspectProtocol(baseUrl = ""): Promise<ProtocolInspection> {
  const conversationId = `browser_${Date.now()}`;
  const now = new Date().toISOString();
  const hostCard = await requestJson<AgentCard>(`${baseUrl}/.well-known/agent-card.json`);
  const agentsResponse = await requestJson<{ agents: AgentCard[] }>(`${baseUrl}/api/agents`);
  const llmDebug = await requestJson<ProtocolInspection["llmDebug"]>(`${baseUrl}/api/debug/llm`);
  const hello = await postJson<{ accepted: boolean }>(`${baseUrl}/api/a2a/hello`, {
    protocolVersion: "0.1.0",
    sessionNonce: `nonce_${conversationId}`,
    agentId: "mio",
    profile: "local",
    transportHints: ["relay"]
  });
  const event = createConversationEvent({
    conversationId,
    eventId: `event_${conversationId}`,
    timestamp: now,
    sender: "mio",
    targets: ["ren"],
    act: "inform",
    content: "browser transport smoke",
    visibility: "participants"
  });
  const decision = createHostDecision({
    decisionId: `decision_${conversationId}`,
    conversationId,
    timestamp: now,
    hostRuntime: "companion",
    decisionType: "selectSpeaker",
    selectedSpeaker: "ren",
    targetParticipants: ["mio"],
    reasonCode: "topicPlan"
  });
  const publishedEvent = await postJson<{ event: ConversationEvent }>(`${baseUrl}/api/conversations/${conversationId}/events`, event);
  const publishedDecision = await postJson<{ decision: HostDecision }>(`${baseUrl}/api/conversations/${conversationId}/decisions`, decision);
  const snapshot = await requestJson<ProtocolInspection["snapshot"]>(`${baseUrl}/api/conversations/${conversationId}`);
  return {
    hostCard,
    agents: agentsResponse.agents,
    llmDebug,
    helloAccepted: hello.accepted,
    publishedEvent: publishedEvent.event,
    publishedDecision: publishedDecision.decision,
    snapshot
  };
}

async function requestJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  return parseJsonResponse<T>(response);
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return parseJsonResponse<T>(response);
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new Error(`Protocol request failed with ${response.status}`);
  }
  return (await response.json()) as T;
}
