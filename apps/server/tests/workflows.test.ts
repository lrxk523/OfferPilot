import { describe, expect, it } from "vitest";
import enterpriseJd from "../../../fixtures/enterprise-jd.json";
import applicationForm from "../../../fixtures/application-form.json";
import { createTestContext } from "./helpers";

describe("Workflow A: 招聘平台闭环", () => {
  it("扫描、过滤、评分、确认打招呼、回复分类与通知", async () => {
    const { service, adapter, repository } = await createTestContext();
    const scan = await service.scanJobs();
    expect(scan.unique).toBeGreaterThanOrEqual(20);
    const allJobs = await service.listJobs();
    const targetExternalIds = new Set(["boss-001", "boss-002", "boss-003", "boss-004", "boss-005", "boss-006"]);
    const jobs = allJobs.filter((item) => targetExternalIds.has(item.job.externalId));
    expect(jobs).toHaveLength(6);
    await expect(service.sendGreetings(jobs.map((item) => item.job.id), false)).rejects.toThrow("最终确认");
    const greeting = await service.sendGreetings(jobs.map((item) => item.job.id), true);
    expect(greeting.sent).toBe(6);
    expect(adapter.greetingOperations).toHaveLength(6);
    const secondGreeting = await service.sendGreetings(jobs.map((item) => item.job.id), true);
    expect(secondGreeting.sent).toBe(0);

    const replyResult = await service.checkReplies([
      { externalId: "custom-positive", jobExternalId: "boss-001", content: "方便发一下简历吗？", repliedAt: new Date().toISOString() },
      { externalId: "custom-neutral", jobExternalId: "boss-002", content: "收到，谢谢。", repliedAt: new Date().toISOString() },
      { externalId: "custom-rejection", jobExternalId: "boss-003", content: "很遗憾，不合适。", repliedAt: new Date().toISOString() },
      { externalId: "custom-auto", jobExternalId: "boss-004", content: "我不在线，稍后自动回复。", repliedAt: new Date().toISOString() },
      { externalId: "custom-unknown", jobExternalId: "boss-005", content: "我们再研究一下。", repliedAt: new Date().toISOString() },
    ]);
    expect(new Set(replyResult.replies.map((reply) => reply.category))).toEqual(new Set(["positive", "neutral", "rejection", "auto_reply", "unknown"]));
    expect(replyResult.notifications).toHaveLength(3);
    expect(replyResult.notifications.every((reply) => ["positive", "neutral", "unknown"].includes(reply.category))).toBe(true);
    const logs = (await repository.read()).actionLogs;
    expect(logs.some((log) => log.action === "send_platform_greeting")).toBe(true);
    expect(logs.some((log) => log.action === "classify_reply")).toBe(true);
  });
});

describe("Workflow B: 企业官网闭环", () => {
  it("JD 解析、事实约束简历修改、版本确认、表单填充、内推溯源与人工提交", async () => {
    const { service, repository } = await createTestContext();
    const parsedJd = await service.parseJd(enterpriseJd);
    expect(parsedJd.title).toBe("前端开发工程师");
    expect(parsedJd.keywords).toContain("React");
    await service.scanJobs();
    const jobs = await service.listJobs();
    const target = jobs.find((item) => item.job.title.includes("前端") && item.match.score >= 60) ?? jobs[0];
    expect(target).toBeTruthy();
    const draft = await service.createResumeRevision(target!.job.id);
    const validFacts = new Set((await repository.read()).profile?.facts.map((fact) => fact.id));
    expect(draft.changes.length).toBeGreaterThan(0);
    expect(draft.changes.every((change) => change.sourceFactIds.length > 0 && change.sourceFactIds.every((id) => validFacts.has(id)))).toBe(true);
    const generated = await service.decideRevision(draft.id, draft.changes.slice(0, 2).map((change) => change.id));
    expect(generated.version.userApproved).toBe(true);
    expect(generated.version.sourceFactIds.every((id) => validFacts.has(id))).toBe(true);

    const detection = await service.detectForm(applicationForm.pageUrl, applicationForm.fields);
    expect(detection.mappings.filter((mapping) => mapping.semanticKey !== "manual.review").length).toBeGreaterThanOrEqual(10);
    expect(detection.lowConfidenceFieldIds.length).toBeGreaterThan(0);
    expect(detection.autoSubmit).toBe(false);
    const application = await service.recordFormFill(applicationForm.pageUrl, detection, target!.job.id);
    expect(application.status).toBe("form_filled");

    const candidates = await service.searchReferralCandidates(target!.job.company, target!.job.id);
    expect(candidates.length).toBeGreaterThanOrEqual(2);
    const referral = await service.saveReferral({
      company: target!.job.company, jobId: target!.job.id, code: "REF2027", sourceUrl: candidates[0]!.url,
      sourceName: candidates[0]!.title, publisher: "校招内推官", publishedAt: "2026-09-01", verificationMethod: "用户人工核对",
      confidence: 0.85, expiresAt: null,
    });
    const selected = await service.selectReferral(referral.id, application.id);
    expect(selected.application.referralId).toBe(referral.id);
    const submitted = await service.markSubmitted(application.id);
    expect(submitted.status).toBe("submitted");
    expect(submitted.submittedAt).toBeTruthy();
  });
});
