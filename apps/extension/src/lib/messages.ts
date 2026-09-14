import type { RawJob, RawReply, FormField, FormMapping } from "@offerpilot/shared";

export interface PageJobSelection { id: string; externalId: string; company: string; title: string }
export interface BrowserResult { jobId: string; success: boolean; reason: string; evidence?: string }

export type ExtensionRequest =
  | { type: "CHECK_PLATFORM" }
  | { type: "SCAN_ACTIVE_JOBS" }
  | { type: "GREET_VISIBLE_JOBS"; jobs: PageJobSelection[] }
  | { type: "SCAN_VISIBLE_REPLIES" }
  | { type: "EXTRACT_ENTERPRISE_JD" }
  | { type: "SCAN_FORM" }
  | { type: "FILL_FORM"; mappings: FormMapping[] }
  | { type: "CONFIGURE_REPLY_ALARM"; enabled: boolean; minutes: number };

export interface ExtensionResponse<T = unknown> { ok: boolean; data?: T; error?: string }
export interface JobScanPage { jobs: RawJob[]; pagesScanned: number; warnings: string[] }
export interface ReplyScanPage { replies: RawReply[]; warnings: string[] }
export interface EnterpriseExtract { title: string; company: string; description: string; sourceUrl: string }
export interface FormScanResult { pageUrl: string; fields: FormField[] }
