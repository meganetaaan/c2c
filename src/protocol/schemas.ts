import { z } from "zod";

export const protocolVersion = "0.1.0" as const;

export const transportKindSchema = z.enum(["websocket", "mqtt", "webrtc", "matrix", "ble", "relay"]);
export const conversationActSchema = z.enum([
  "hello",
  "invite",
  "request",
  "inform",
  "propose",
  "agree",
  "refuse",
  "not-understood",
  "failure",
  "reaction",
  "handoff",
  "join",
  "leave",
  "summary"
]);
export const contentTypeSchema = z.enum(["text/plain", "application/json", "audio/ref"]);
export const visibilitySchema = z.enum(["public", "participants", "host-only"]);
export const transcriptVisibilitySchema = z.enum(["none", "summary", "full"]);
export const hostTypeSchema = z.enum(["policy", "systemVoice", "agentParticipant", "operator"]);
export const hostRuntimeSchema = z.enum(["edge", "companion", "cloud", "operatorConsole"]);
export const decisionTypeSchema = z.enum([
  "selectSpeaker",
  "yieldTurn",
  "setAddressee",
  "requestReactionOnly",
  "openBidding",
  "acceptProposal",
  "safetyStop",
  "suspendParticipant",
  "resumeParticipant",
  "publishSummary"
]);
export const reasonCodeSchema = z.enum([
  "explicitAddress",
  "roleMatch",
  "capabilityMatch",
  "topicPlan",
  "engagementRebalance",
  "latencyRecovery",
  "safetyFallback",
  "manualOverride"
]);

export const agentCardSchema = z.object({
  protocolVersion: z.literal(protocolVersion),
  agentId: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string().optional(),
  avatar: z
    .object({
      kind: z.enum(["image", "face-summary"]),
      url: z.string().url().optional(),
      summary: z.string().optional()
    })
    .strict()
    .optional(),
  speechStyle: z.string().optional(),
  supportedTransports: z
    .array(
      z
        .object({
          kind: transportKindSchema,
          endpoint: z.string().optional(),
          topic: z.string().optional(),
          roomId: z.string().optional(),
          bindingUri: z.string().optional()
        })
        .strict()
    )
    .min(1),
  capabilities: z
    .object({
      canSpeak: z.boolean().optional(),
      supportsAudioRef: z.boolean().optional(),
      supportsReaction: z.boolean().optional(),
      supportsHandoff: z.boolean().optional(),
      supportsProposal: z.boolean().optional(),
      supportsSummaryResume: z.boolean().optional()
    })
    .strict(),
  jobs: z.array(z.string()).optional(),
  skills: z.array(z.string()).optional(),
  auth: z
    .object({
      schemes: z.array(z.enum(["none", "bearer", "oauth2", "oidc", "mtls"])).optional(),
      publicCardOnly: z.boolean().optional()
    })
    .strict()
    .optional(),
  signatures: z.array(z.string()).optional()
}).strict();

export const agentHelloSchema = z.object({
  protocolVersion: z.literal(protocolVersion),
  sessionNonce: z.string().min(1),
  agentId: z.string().min(1),
  profile: z.enum(["local", "embedded-brokered", "companion-media", "managed-room"]),
  transportHints: z.array(transportKindSchema)
}).strict();

export const capabilityGrantSchema = z.object({
  grantId: z.string().min(1),
  conversationId: z.string().min(1),
  issuer: z.string().min(1),
  subject: z.string().min(1),
  issuedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  permissions: z
    .object({
      canSpeak: z.boolean().optional(),
      canReceiveDirectedSpeech: z.boolean().optional(),
      canPerformOwnShellReactions: z.boolean().optional(),
      canUseOwnBusinessTools: z.boolean().optional(),
      canUseHostTools: z.boolean().optional(),
      transcriptVisibility: transcriptVisibilitySchema.optional()
    })
    .strict(),
  allowedToolScopes: z.array(z.string()).optional(),
  revocable: z.boolean().optional(),
  signature: z.string().optional()
}).strict();

export const conversationInviteSchema = z.object({
  protocolVersion: z.literal(protocolVersion),
  conversationId: z.string().min(1),
  requestedRole: z.enum(["host", "speaker", "listener", "observer"]),
  grant: capabilityGrantSchema
}).strict();

export const conversationEventSchema = z.object({
  protocolVersion: z.literal(protocolVersion),
  conversationId: z.string().min(1),
  eventId: z.string().min(1),
  previousEventId: z.string().optional(),
  timestamp: z.string().datetime(),
  sender: z.string().min(1),
  targets: z.array(z.string()),
  act: conversationActSchema,
  contentType: contentTypeSchema,
  content: z.unknown(),
  confidence: z.number().min(0).max(1).optional(),
  visibility: visibilitySchema.optional(),
  expiresAt: z.string().datetime().optional(),
  signature: z.string().optional()
}).strict();

export const hostDecisionSchema = z.object({
  decisionId: z.string().min(1),
  conversationId: z.string().min(1),
  timestamp: z.string().datetime(),
  hostType: hostTypeSchema,
  hostRuntime: hostRuntimeSchema.optional(),
  decisionType: decisionTypeSchema,
  selectedSpeaker: z.string().optional(),
  targetParticipants: z.array(z.string()),
  reasonCode: reasonCodeSchema.optional(),
  visibleUtterance: z.string().optional(),
  nonSpeakingReactions: z
    .array(
      z
        .object({
          participant: z.string().min(1),
          reaction: z.string().min(1)
        })
        .strict()
    )
    .optional()
}).strict();

export const participantStateSchema = z.object({
  participantId: z.string().min(1),
  role: z.enum(["host", "speaker", "listener", "observer"]),
  present: z.boolean(),
  lastEventId: z.string().optional()
}).strict();

export const conversationStateSummarySchema = z.object({
  protocolVersion: z.literal(protocolVersion),
  conversationId: z.string().min(1),
  participants: z.array(participantStateSchema),
  recentEventIds: z.array(z.string()),
  summary: z.string()
}).strict();

export type AgentCard = z.infer<typeof agentCardSchema>;
export type AgentHello = z.infer<typeof agentHelloSchema>;
export type CapabilityGrant = z.infer<typeof capabilityGrantSchema>;
export type ConversationInvite = z.infer<typeof conversationInviteSchema>;
export type ConversationEvent = z.infer<typeof conversationEventSchema>;
export type HostDecision = z.infer<typeof hostDecisionSchema>;
export type ParticipantState = z.infer<typeof participantStateSchema>;
export type ConversationStateSummary = z.infer<typeof conversationStateSummarySchema>;
