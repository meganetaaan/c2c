import {
  conversationEventSchema,
  hostDecisionSchema,
  type ConversationEvent,
  type HostDecision
} from "./schemas";

export type TransportMessage =
  | { kind: "conversation-event"; payload: ConversationEvent }
  | { kind: "host-decision"; payload: HostDecision };

export interface TransportAdapter {
  publish(message: TransportMessage): void;
  subscribe(conversationId: string, listener: (message: TransportMessage) => void): () => void;
  history(conversationId: string): TransportMessage[];
}

export class InMemoryTransportAdapter implements TransportAdapter {
  private readonly messages: TransportMessage[] = [];
  private readonly listeners = new Map<string, Set<(message: TransportMessage) => void>>();

  publish(message: TransportMessage): void {
    const parsed = parseTransportMessage(message);
    this.messages.push(parsed);
    const listeners = this.listeners.get(conversationIdOf(parsed));
    if (listeners === undefined) {
      return;
    }
    for (const listener of listeners) {
      listener(parsed);
    }
  }

  subscribe(conversationId: string, listener: (message: TransportMessage) => void): () => void {
    const listeners = this.listeners.get(conversationId) ?? new Set<(message: TransportMessage) => void>();
    listeners.add(listener);
    this.listeners.set(conversationId, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        this.listeners.delete(conversationId);
      }
    };
  }

  history(conversationId: string): TransportMessage[] {
    return this.messages.filter((message) => conversationIdOf(message) === conversationId);
  }
}

export function parseTransportMessage(message: TransportMessage): TransportMessage {
  if (message.kind === "conversation-event") {
    return { kind: message.kind, payload: conversationEventSchema.parse(message.payload) };
  }
  return { kind: message.kind, payload: hostDecisionSchema.parse(message.payload) };
}

export function conversationIdOf(message: TransportMessage): string {
  return message.payload.conversationId;
}
