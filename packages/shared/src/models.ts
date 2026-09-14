import { z } from "zod";

export const isoDate = z.string().min(1);
export const PlatformSchema = z.enum(["boss", "mock", "company_site"]);
export const LivenessStatusSchema = z.enum([
  "active",
  "likely_active",
  "suspected_inactive",
  "closed",
  "unknown",
]);
export const ReplyCategorySchema = z.enum([
  "positive",
  "neutral",
  "rejection",
  "auto_reply",
  "unknown",
]);
export const ApplicationStatusSchema = z.enum([
  "queued",
  "greeted",
  "replied",
  "form_ready",
  "form_filled",
  "submitted",
  "rejected",
  "manual_action",
]);
export const ResumeFactTypeSchema = z.enum([
  "basic_info",
  "education",
  "internship",
  "project",
  "skill",
  "award",
  "certificate",
]);

export const UserIntentSchema = z.object({
  id: z.string().default("default-intent"),
  targetRoles: z.array(z.string()).min(1),
  targetCities: z.array(z.string()),
  targetIndustries: z.array(z.string()),
  jobTypes: z.array(z.string()),
  salaryRange: z.object({ min: z.number().nonnegative(), max: z.number().positive() }),
  graduationYear: z.number().int(),
  excludedCompanies: z.array(z.string()),
  dailyGreetingLimit: z.number().int().positive().max(100),
  updatedAt: isoDate,
});

export const ResumeFactSchema = z.object({
  id: z.string(),
  type: ResumeFactTypeSchema,
  title: z.string(),
  organization: z.string().default(""),
  startDate: z.string().default(""),
  endDate: z.string().default(""),
  description: z.string(),
  evidence: z.string(),
  verified: z.boolean().default(false),
});

export const ResumeProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string().default(""),
  email: z.string().default(""),
  headline: z.string().default(""),
  facts: z.array(ResumeFactSchema),
  sourceText: z.string(),
  createdAt: isoDate,
  updatedAt: isoDate,
});

export const ResumeVersionSchema = z.object({
  id: z.string(),
  baseVersionId: z.string().nullable(),
  targetJobId: z.string().nullable(),
  content: z.record(z.unknown()),
  changeSummary: z.array(z.string()),
  sourceFactIds: z.array(z.string()),
  userApproved: z.boolean(),
  createdAt: isoDate,
});

export const JobRawSignalsSchema = z.object({
  listingExists: z.boolean().optional(),
  repostCount: z.number().int().nonnegative().optional(),
  recruitmentCountChanged: z.boolean().optional(),
  descriptionChanged: z.boolean().optional(),
  resumeViewed: z.boolean().optional(),
  applicationStatusChanged: z.boolean().optional(),
});

export const JobSchema = z.object({
  id: z.string(),
  platform: PlatformSchema,
  externalId: z.string(),
  company: z.string(),
  title: z.string(),
  city: z.string(),
  description: z.string(),
  requirements: z.array(z.string()),
  salary: z.string().default("面议"),
  publishedAt: z.string().default(""),
  lastRefreshedAt: z.string().default(""),
  platformStatus: z.enum(["open", "closed", "unknown"]),
  sourceUrl: z.string(),
  rawSignals: JobRawSignalsSchema,
  normalizedHash: z.string(),
  hr: z.object({
    externalId: z.string(),
    nameOrAlias: z.string(),
    lastActiveAt: z.string().default(""),
    lastReplyAt: z.string().default(""),
    replyRate: z.number().min(0).max(1).nullable().default(null),
    averageReplyMinutes: z.number().nonnegative().nullable().default(null),
    recentActivitySignals: z.array(z.string()).default([]),
    accountType: z.string().default("unknown"),
    signalConfidence: z.number().min(0).max(1).default(0),
  }),
});

export const HRSchema = z.object({
  id: z.string(),
  platform: PlatformSchema,
  externalId: z.string(),
  nameOrAlias: z.string(),
  lastActiveAt: z.string().default(""),
  lastReplyAt: z.string().default(""),
  replyRate: z.number().min(0).max(1).nullable().default(null),
  averageReplyMinutes: z.number().nonnegative().nullable().default(null),
  recentActivitySignals: z.array(z.string()).default([]),
  accountType: z.string().default("unknown"),
  confidence: z.number().min(0).max(1).default(0),
});

export const LivenessResultSchema = z.object({
  jobId: z.string(),
  hrId: z.string(),
  livenessScore: z.number().min(0).max(100),
  jobActivityScore: z.number().min(0).max(100),
  hrActivityScore: z.number().min(0).max(100),
  status: LivenessStatusSchema,
  reasons: z.array(z.string()),
  evidence: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  lastVerifiedAt: isoDate,
});

export const MatchResultSchema = z.object({
  jobId: z.string(),
  score: z.number().min(0).max(100),
  matchedRequirements: z.array(z.string()),
  missingRequirements: z.array(z.string()),
  matchedFactIds: z.array(z.string()),
  risks: z.array(z.string()),
  explanation: z.string(),
  createdAt: isoDate,
});

export const ReplySchema = z.object({
  id: z.string(),
  applicationId: z.string(),
  externalId: z.string().default(""),
  content: z.string(),
  category: ReplyCategorySchema,
  confidence: z.number().min(0).max(1),
  reason: z.string(),
  notified: z.boolean(),
  createdAt: isoDate,
  classifiedAt: isoDate,
});

export const ApplicationSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  channel: z.string(),
  resumeVersionId: z.string().nullable().default(null),
  referralId: z.string().nullable().default(null),
  status: ApplicationStatusSchema,
  greetingsSent: z.number().int().nonnegative().default(0),
  submittedAt: isoDate.nullable().default(null),
  replies: z.array(ReplySchema).default([]),
  nextActionAt: isoDate.nullable().default(null),
  timeline: z.array(z.object({ at: isoDate, event: z.string(), detail: z.string() })).default([]),
  createdAt: isoDate,
  updatedAt: isoDate,
});

export const ReferralSchema = z.object({
  id: z.string(),
  company: z.string(),
  jobId: z.string().nullable(),
  code: z.string(),
  sourceUrl: z.string(),
  sourceName: z.string(),
  publisher: z.string().default(""),
  publishedAt: z.string().default(""),
  verificationMethod: z.string(),
  confidence: z.number().min(0).max(1),
  expiresAt: z.string().nullable(),
  selectedByUser: z.boolean(),
  createdAt: isoDate,
});

export const ActionLogSchema = z.object({
  id: z.string(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  input: z.unknown(),
  output: z.unknown(),
  result: z.enum(["success", "failure", "needs_confirmation", "skipped"]),
  reason: z.string(),
  timestamp: isoDate,
});

export const RawJobSchema = z.object({
  platform: PlatformSchema,
  externalId: z.string(),
  company: z.string(),
  title: z.string(),
  city: z.string(),
  description: z.string(),
  requirements: z.array(z.string()),
  salary: z.string().default("面议"),
  publishedAt: z.string().default(""),
  lastRefreshedAt: z.string().default(""),
  platformStatus: z.enum(["open", "closed", "unknown"]),
  sourceUrl: z.string(),
  rawSignals: JobRawSignalsSchema,
  hr: JobSchema.shape.hr,
});

export const RawReplySchema = z.object({
  externalId: z.string(),
  jobExternalId: z.string(),
  content: z.string(),
  repliedAt: z.string(),
});

export const JdAnalysisSchema = z.object({
  title: z.string(),
  company: z.string(),
  hardRequirements: z.array(z.string()),
  niceToHaves: z.array(z.string()),
  keywords: z.array(z.string()),
  summary: z.string(),
});

export const ResumeChangeSchema = z.object({
  id: z.string(),
  section: z.string(),
  before: z.string(),
  after: z.string(),
  reason: z.string(),
  sourceFactIds: z.array(z.string()).min(1),
  accepted: z.boolean().nullable().default(null),
});

export const ResumeRevisionDraftSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  baseVersionId: z.string().nullable(),
  jdAnalysis: JdAnalysisSchema,
  changes: z.array(ResumeChangeSchema),
  createdAt: isoDate,
});

export const FormFieldSchema = z.object({
  id: z.string(),
  label: z.string(),
  name: z.string().default(""),
  placeholder: z.string().default(""),
  ariaLabel: z.string().default(""),
  type: z.string().default("text"),
  required: z.boolean().default(false),
  options: z.array(z.string()).default([]),
});

export const FormMappingSchema = z.object({
  fieldId: z.string(),
  semanticKey: z.string(),
  value: z.string(),
  confidence: z.number().min(0).max(1),
  source: z.string(),
  requiresManualAction: z.boolean().default(false),
  reason: z.string(),
});

export const FormDetectionSchema = z.object({
  pageUrl: z.string(),
  fields: z.array(FormFieldSchema),
  mappings: z.array(FormMappingSchema),
  lowConfidenceFieldIds: z.array(z.string()),
  autoFillMappings: z.array(FormMappingSchema),
  autoSubmit: z.literal(false),
  warnings: z.array(z.string()),
});

export const SearchCandidateSchema = z.object({
  title: z.string(),
  url: z.string(),
  summary: z.string().default(""),
});

export const DashboardMetricsSchema = z.object({
  scannedJobs: z.number().int(),
  deduplicatedJobs: z.number().int(),
  activeJobs: z.number().int(),
  pendingConfirmation: z.number().int(),
  greetingsSent: z.number().int(),
  repliesNeedingAttention: z.number().int(),
  applications: z.number().int(),
});

export type UserIntent = z.infer<typeof UserIntentSchema>;
export type ResumeFact = z.infer<typeof ResumeFactSchema>;
export type ResumeProfile = z.infer<typeof ResumeProfileSchema>;
export type ResumeVersion = z.infer<typeof ResumeVersionSchema>;
export type Job = z.infer<typeof JobSchema>;
export type HR = z.infer<typeof HRSchema>;
export type LivenessResult = z.infer<typeof LivenessResultSchema>;
export type MatchResult = z.infer<typeof MatchResultSchema>;
export type Reply = z.infer<typeof ReplySchema>;
export type Application = z.infer<typeof ApplicationSchema>;
export type Referral = z.infer<typeof ReferralSchema>;
export type ActionLog = z.infer<typeof ActionLogSchema>;
export type RawJob = z.infer<typeof RawJobSchema>;
export type RawReply = z.infer<typeof RawReplySchema>;
export type JdAnalysis = z.infer<typeof JdAnalysisSchema>;
export type ResumeChange = z.infer<typeof ResumeChangeSchema>;
export type ResumeRevisionDraft = z.infer<typeof ResumeRevisionDraftSchema>;
export type FormField = z.infer<typeof FormFieldSchema>;
export type FormMapping = z.infer<typeof FormMappingSchema>;
export type FormDetection = z.infer<typeof FormDetectionSchema>;
export type SearchCandidate = z.infer<typeof SearchCandidateSchema>;
export type DashboardMetrics = z.infer<typeof DashboardMetricsSchema>;
export type ReplyCategory = z.infer<typeof ReplyCategorySchema>;
export type LivenessStatus = z.infer<typeof LivenessStatusSchema>;
