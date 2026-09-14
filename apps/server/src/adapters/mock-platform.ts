import type { GreetingResult, Job, PlatformAdapter, RawJob, RawReply } from "@offerpilot/shared";
import { createMockJobs, createMockReplies } from "./fixtures";

export class MockPlatformAdapter implements PlatformAdapter {
  readonly platform = "mock";
  readonly greetingOperations: Array<{ jobId: string; externalId: string; at: string }> = [];
  private jobs: RawJob[];

  constructor(jobs: RawJob[] = createMockJobs()) {
    this.jobs = jobs;
  }

  async collectJobs(): Promise<RawJob[]> {
    return structuredClone(this.jobs);
  }

  async sendGreeting(job: Job): Promise<GreetingResult> {
    if (job.platformStatus === "closed") {
      return { success: false, reason: "岗位已关闭，已降级为人工处理" };
    }
    this.greetingOperations.push({
      jobId: job.id,
      externalId: job.externalId,
      at: new Date().toISOString(),
    });
    return { success: true, reason: "Mock 平台已触发用户预设话术并记录本次操作" };
  }

  async checkReplies(): Promise<RawReply[]> {
    return structuredClone(createMockReplies());
  }
}
