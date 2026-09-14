import type {
  ActionLog, Application, DashboardMetrics, FormDetection, FormField, Job, LivenessResult, MatchResult,
  Referral, Reply, ResumeProfile, ResumeRevisionDraft, ResumeVersion, UserIntent,
} from "@offerpilot/shared";
import type { BrowserResult, EnterpriseExtract, ExtensionRequest, ExtensionResponse, FormScanResult, JobScanPage, ReplyScanPage } from "./messages";

const SERVER_URL = "http://127.0.0.1:4310";

export interface AppState {
  intent: UserIntent | null;
  profile: ResumeProfile | null;
  resumeVersions: ResumeVersion[];
  jobs: Job[];
  livenessResults: LivenessResult[];
  matchResults: MatchResult[];
  revisionDrafts: ResumeRevisionDraft[];
  applications: Application[];
  replies: Reply[];
  referrals: Referral[];
  actionLogs: ActionLog[];
  counters: { scannedJobs: number };
}

export interface JobInboxItem {
  job: Job;
  liveness: LivenessResult;
  match: MatchResult;
  view: "pending" | "observe" | "applied" | "excluded";
  recommendedAction: string;
  application: Application | null;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${SERVER_URL}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers ?? {}) },
  });
  const payload = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(payload.error ?? `本地服务返回 ${response.status}`);
  return payload as T;
}

export const api = {
  health: () => request<{ ok: boolean; model: string }>("/api/health"),
  config: () => request<{ dailyGreetingLimit: number; replyCheckMinutes: number; llmMode: string; model: string; baseUrl: string }>("/api/config"),
  state: () => request<AppState>("/api/state"),
  metrics: () => request<DashboardMetrics>("/api/metrics"),
  configureLlm: (body: { mode: "mock" | "openai"; apiKey?: string; baseUrl?: string; model?: string }) => request<{ mode: string; model: string; baseUrl: string }>("/api/config/llm", { method: "POST", body: JSON.stringify(body) }),
  intent: (body: Omit<UserIntent, "id" | "updatedAt"> & { id?: string }) => request<UserIntent>("/api/intent", { method: "PUT", body: JSON.stringify(body) }),
  importResume: (text: string) => request<{ profile: ResumeProfile; version: ResumeVersion }>("/api/resume/import", { method: "POST", body: JSON.stringify({ text }) }),
  updateFact: (id: string, body: Record<string, unknown>) => request("/api/resume/facts/" + id, { method: "PATCH", body: JSON.stringify(body) }),
  scan: (rawJobs?: unknown[], pagesScanned = 1) => request<{ scanned: number; unique: number }>("/api/jobs/scan", { method: "POST", body: JSON.stringify({ rawJobs, pagesScanned }) }),
  jobs: (view?: JobInboxItem["view"]) => request<JobInboxItem[]>(`/api/jobs${view ? `?view=${view}` : ""}`),
  greet: (jobIds: string[], browserResults?: BrowserResult[]) => request<{ sent: number; outcomes: BrowserResult[] }>("/api/jobs/greet", { method: "POST", body: JSON.stringify({ jobIds, confirmed: true, browserResults }) }),
  checkReplies: (rawReplies?: unknown[]) => request("/api/replies/check", { method: "POST", body: JSON.stringify({ rawReplies }) }),
  replies: () => request<{ notifications: Reply[]; rejectionSummary: { count: number }; all: Reply[] }>("/api/replies"),
  analyzeJd: (body: EnterpriseExtract) => request("/api/jd/analyze", { method: "POST", body: JSON.stringify(body) }),
  revise: (jobId: string) => request<ResumeRevisionDraft>("/api/resume/revisions", { method: "POST", body: JSON.stringify({ jobId }) }),
  decideRevision: (revisionId: string, acceptedChangeIds: string[]) => request<{ version: ResumeVersion }>(`/api/resume/revisions/${revisionId}/decide`, { method: "POST", body: JSON.stringify({ acceptedChangeIds }) }),
  detectForm: (pageUrl: string, fields: FormField[]) => request<FormDetection>("/api/forms/detect", { method: "POST", body: JSON.stringify({ pageUrl, fields }) }),
  fillForm: (pageUrl: string, fields: FormField[], jobId?: string) => request<{ detection: FormDetection; application: Application }>("/api/forms/fill", { method: "POST", body: JSON.stringify({ pageUrl, fields, jobId }) }),
  searchReferral: (company: string) => request<Array<{ title: string; url: string; summary: string }>>(`/api/referrals/search?company=${encodeURIComponent(company)}`),
  saveReferral: (body: Record<string, unknown>) => request<Referral>("/api/referrals", { method: "POST", body: JSON.stringify(body) }),
  selectReferral: (referralId: string, applicationId: string) => request(`/api/referrals/${referralId}/select`, { method: "POST", body: JSON.stringify({ applicationId }) }),
  markSubmitted: (applicationId: string) => request<Application>(`/api/applications/${applicationId}/submit`, { method: "POST", body: "{}" }),
  logs: () => request<ActionLog[]>("/api/logs"),
  exportData: () => request<AppState>("/api/export"),
  deleteData: () => request("/api/data", { method: "DELETE", body: JSON.stringify({ confirmed: true }) }),
};

export async function pageAction<T>(request: ExtensionRequest): Promise<T> {
  if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) throw new Error("该页面操作需要在 Chrome 扩展侧边栏中运行。");
  const response = await chrome.runtime.sendMessage(request) as ExtensionResponse<T>;
  return response.data as T;
}

export type { BrowserResult, EnterpriseExtract, FormScanResult, JobScanPage, ReplyScanPage };
