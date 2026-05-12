import { agentCardSchema, protocolVersion, type AgentCard } from "./schemas";

export function createLocalAgentCard(args: {
  agentId: string;
  displayName: string;
  description: string;
  skills: string[];
  endpoint: string;
}): AgentCard {
  return agentCardSchema.parse({
    protocolVersion,
    agentId: args.agentId,
    displayName: args.displayName,
    description: args.description,
    speechStyle: "short, friendly, embodied",
    supportedTransports: [{ kind: "websocket", endpoint: args.endpoint, bindingUri: "urn:c2c:binding:websocket:local" }],
    capabilities: {
      canSpeak: true,
      supportsAudioRef: false,
      supportsReaction: true,
      supportsHandoff: true,
      supportsProposal: true,
      supportsSummaryResume: true
    },
    skills: args.skills,
    auth: { schemes: ["none"], publicCardOnly: true }
  });
}

export function discoverCompatibleAgents(cards: AgentCard[], requiredSkill: string): AgentCard[] {
  return cards.filter(
    (card) =>
      card.protocolVersion === protocolVersion &&
      card.capabilities.canSpeak === true &&
      card.supportedTransports.some((transport) => transport.kind === "websocket") &&
      (requiredSkill === "" || card.skills?.includes(requiredSkill) === true)
  );
}
