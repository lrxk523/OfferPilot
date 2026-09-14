import type { Job, RawJob, RawReply } from "./models";

export interface GreetingResult {
  success: boolean;
  reason: string;
  evidence?: string;
}

export interface PlatformAdapter {
  readonly platform: string;
  collectJobs(): Promise<RawJob[]>;
  sendGreeting(job: Job): Promise<GreetingResult>;
  checkReplies(): Promise<RawReply[]>;
}
