import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../../../", import.meta.url));
const defaultDataFile = resolve(projectRoot, process.env.DATA_FILE ?? "data/offerpilot.json");
export const SCORING_CONFIG = {
  jobWeights: {
    freshness: 0.30,
    platformStatus: 0.20,
    listingExists: 0.20,
    postingChange: 0.15,
    applicationStatus: 0.15,
  },
  hrWeights: {
    lastActiveAt: 0.30,
    lastReplyAt: 0.25,
    replyRate: 0.20,
    averageReplyMinutes: 0.15,
    recentActivitySignals: 0.10,
  },
  livenessWeights: {
    job: 0.60,
    hr: 0.40,
  },
  statusThresholds: {
    active: 80,
    likelyActive: 60,
    suspectedInactive: 40,
  },
  minimumValidSignals: 2,
  actionRules: {
    priorityMatchScore: 75,
    confirmationMatchScore: 75,
    unknownPriorityPenalty: 15,
  },
  form: {
    autoFillConfidence: 0.7,
  },
  workflow: {
    maxScanPages: 3,
    scanDelayMs: 800,
  },
} as const;

export interface AppConfig {
  port: number;
  host: string;
  dataFile: string;
  llmMode: "mock" | "openai";
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiModel: string;
  defaultDailyGreetingLimit: number;
  replyCheckMinutes: number;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    port: Number(process.env.PORT ?? 4310),
    host: process.env.HOST ?? "127.0.0.1",
    dataFile: defaultDataFile,
    llmMode: process.env.LLM_MODE === "openai" ? "openai" : "mock",
    openaiApiKey: process.env.OPENAI_API_KEY ?? "",
    openaiBaseUrl: process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
    openaiModel: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
    defaultDailyGreetingLimit: Number(process.env.DAILY_GREETING_LIMIT ?? 10),
    replyCheckMinutes: Number(process.env.REPLY_CHECK_MINUTES ?? 15),
    ...overrides,
  };
}

