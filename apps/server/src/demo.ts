import enterpriseJd from "../../../fixtures/enterprise-jd.json";
import applicationForm from "../../../fixtures/application-form.json";
import { loadConfig } from "./config";
import { MemoryRepository } from "./repository";
import { MockPlatformAdapter } from "./adapters/mock-platform";
import { OfferPilotService } from "./services/offer-pilot";

const resume = `张同学
手机：13800138000
邮箱：zhang@example.com
求职意向：前端开发工程师
- 教育：上海理工大学 计算机科学与技术 2022-2026 本科
- 技能：熟悉 TypeScript、React、Vue、JavaScript、CSS 和 Git
- 项目：校园岗位推荐平台，负责 React 前端、Fastify API 与 SQLite 数据模型
- 实习：某互联网公司前端实习生，参与企业后台页面开发与性能优化
- 证书：CET-6`;

const config = loadConfig({ llmMode: "mock", defaultDailyGreetingLimit: 10, dataFile: ":memory:" });
const repository = new MemoryRepository();
const adapter = new MockPlatformAdapter();
const service = new OfferPilotService(repository, config, adapter);

await service.setIntent({
  targetRoles: ["前端开发工程师", "Web前端"], targetCities: ["上海", "北京", "杭州", "深圳"],
  targetIndustries: ["互联网", "企业服务"], jobTypes: ["校招", "实习"], salaryRange: { min: 10, max: 25 },
  graduationYear: 2027, excludedCompanies: [], dailyGreetingLimit: 10,
});
const imported = await service.importResume(resume);
console.log(`1. 求职意向与事实库：${imported.profile.facts.length} 条 ResumeFact，全部保留原文证据。`);

const scan = await service.scanJobs();
console.log(`2. 岗位扫描：读取 ${scan.scanned} 个，标准化去重后 ${scan.unique} 个。`);

const inbox = await service.listJobs();
const pending = inbox.filter((item) => item.view === "pending");
console.log(`3. 活性过滤与匹配：${inbox.filter((item) => item.liveness.status === "closed").length} 个关闭，${pending.length} 个进入待确认；最高匹配分 ${inbox[0]?.match.score ?? 0}。`);
if (!pending.length) throw new Error("演示 Fixture 未产生待确认岗位");

const greeting = await service.sendGreetings(pending.slice(0, 3).map((item) => item.job.id), true);
console.log(`4. 用户确认打招呼：成功 ${greeting.sent} 个，Mock 平台已记录 ${adapter.greetingOperations.length} 次操作。`);

const replies = await service.checkReplies([
  { externalId: "demo-positive", jobExternalId: pending[0]!.job.externalId, content: "方便发一下简历吗？", repliedAt: new Date().toISOString() },
  { externalId: "demo-auto", jobExternalId: pending[1]!.job.externalId, content: "我不在线，稍后自动回复。", repliedAt: new Date().toISOString() },
  { externalId: "demo-unknown", jobExternalId: pending[2]!.job.externalId, content: "我们再研究一下。", repliedAt: new Date().toISOString() },
]);
console.log(`5. 回复分类：${replies.replies.map((reply) => reply.category).join(" / ")}；通知 ${replies.notifications.length} 条，自动回复不打扰。`);

const target = inbox[0]!;
const jd = await service.parseJd(enterpriseJd);
const draft = await service.createResumeRevision(target.job.id);
const version = await service.decideRevision(draft.id, draft.changes.slice(0, 2).map((change) => change.id));
console.log(`6. JD 与简历：提取 ${jd.keywords.length} 个关键词，生成 ${draft.changes.length} 条有事实引用的修改，用户接受后生成版本 ${version.version.id.slice(0, 18)}…`);

const form = await service.detectForm(applicationForm.pageUrl, applicationForm.fields);
const application = await service.recordFormFill(applicationForm.pageUrl, form, target.job.id);
console.log(`7. 网申填充：映射 ${form.mappings.filter((mapping) => mapping.semanticKey !== "manual.review").length} 个字段，自动填充 ${form.autoFillMappings.length} 个，低置信度高亮 ${form.lowConfidenceFieldIds.length} 个，自动提交=${form.autoSubmit}。`);

const referral = await service.saveReferral({
  company: target.job.company, jobId: target.job.id, code: "REF2027", sourceUrl: "https://www.nowcoder.com/search",
  sourceName: "牛客搜索页", publisher: "校招内推官", publishedAt: "2026-09-01", verificationMethod: "用户人工核对",
  confidence: 0.85, expiresAt: null,
});
await service.selectReferral(referral.id, application.id);
await service.markSubmitted(application.id);
const metrics = await service.getMetrics();
console.log(`8. 投递跟踪：状态 submitted，当前累计投递 ${metrics.applications} 条，ActionLog ${(await repository.read()).actionLogs.length} 条。`);
console.log("演示完成：OfferPilot 全程只执行确定性工具，高风险动作均在用户确认后完成。");
