import { createHash, randomUUID } from "node:crypto";
import {
  FormFieldSchema,
  RawJobSchema,
  ResumeFactSchema,
  UserIntentSchema,
  type Application,
  type FormDetection,
  type FormField,
  type JdAnalysis,
  type Job,
  type LivenessResult,
  type MatchResult,
  type RawJob,
  type RawReply,
  type Referral,
  type Reply,
  type ResumeChange,
  type ResumeFact,
  type ResumeProfile,
  type ResumeRevisionDraft,
  type ResumeVersion,
  type UserIntent,
} from "@offerpilot/shared";
import { z } from "zod";
import { SCORING_CONFIG, type AppConfig } from "../config";
import { createLlm, type LlmGateway } from "../llm";
import type { OfferPilotRepository, StoreData } from "../repository";
import { detectApplicationForm } from "./forms";
import { computeLiveness } from "./liveness";
import { scoreJobMatch } from "./matching";

const clean = (value: string) => value.trim().replace(/\s+/g, " ");
const hash = (value: string, length = 24) => createHash("sha256").update(value).digest("hex").slice(0, length);
const todayKey = (date = new Date()) => date.toISOString().slice(0, 10);

export interface JobInboxItem {
  job: Job;
  liveness: LivenessResult;
  match: MatchResult;
  view: "pending" | "observe" | "applied" | "excluded";
  recommendedAction: string;
  application: Application | null;
}

export interface BrowserGreetingResult {
  jobId: string;
  success: boolean;
  reason: string;
  evidence?: string;
}

interface ActionLogInput {
  action: string;
  targetType: string;
  targetId: string;
  input: unknown;
  output: unknown;
  result: "success" | "failure" | "needs_confirmation" | "skipped";
  reason: string;
}

function writeLog(data: StoreData, log: ActionLogInput) {
  data.actionLogs.unshift({
    id: randomUUID(),
    ...log,
    timestamp: new Date().toISOString(),
  });
  if (data.actionLogs.length > 2000) data.actionLogs.length = 2000;
}

function normalizeRawJob(rawInput: RawJob): { job: Job; hrId: string } {
  const raw = RawJobSchema.parse(rawInput);
  const normalizedHash = hash([
    clean(raw.company).toLowerCase(),
    clean(raw.title).toLowerCase(),
    clean(raw.city).toLowerCase(),
    clean(raw.description).replace(/\s+/g, "").slice(0, 500),
  ].join("|"));
  const hrId = `hr-${hash(`${raw.platform}:${raw.hr.externalId}`, 16)}`;
  const job: Job = {
    id: `job-${normalizedHash}`,
    platform: raw.platform,
    externalId: raw.externalId,
    company: raw.company,
    title: raw.title,
    city: raw.city,
    description: raw.description,
    requirements: raw.requirements,
    salary: raw.salary,
    publishedAt: raw.publishedAt,
    lastRefreshedAt: raw.lastRefreshedAt,
    platformStatus: raw.platformStatus,
    sourceUrl: raw.sourceUrl,
    rawSignals: raw.rawSignals,
    normalizedHash,
    hr: raw.hr,
  };
  return { job, hrId };
}

function makeDefaultIntent(limit: number): UserIntent {
  return {
    id: "default-intent",
    targetRoles: ["前端开发工程师"],
    targetCities: ["上海"],
    targetIndustries: ["互联网"],
    jobTypes: ["校招", "实习"],
    salaryRange: { min: 10, max: 25 },
    graduationYear: new Date().getFullYear() + 1,
    excludedCompanies: [],
    dailyGreetingLimit: limit,
    updatedAt: new Date().toISOString(),
  };
}

function applicationTimeline(event: string, detail: string) {
  return { at: new Date().toISOString(), event, detail };
}

export class OfferPilotService {
  private llm: LlmGateway;

  constructor(
    private readonly repository: OfferPilotRepository,
    private readonly config: AppConfig,
    private readonly platform: import("@offerpilot/shared").PlatformAdapter,
    llm?: LlmGateway,
  ) {
    this.llm = llm ?? createLlm(config);
  }

  private async ensureIntent(data: StoreData): Promise<UserIntent> {
    if (!data.intent) data.intent = makeDefaultIntent(this.config.defaultDailyGreetingLimit);
    return data.intent;
  }

  async configureLlm(input: { mode: "mock" | "openai"; apiKey?: string; baseUrl?: string; model?: string }) {
    if (input.mode === "openai" && !input.apiKey && !this.config.openaiApiKey) throw new Error("切换到 OpenAI-compatible 模式需要 API Key");
    this.config.llmMode = input.mode;
    if (input.apiKey !== undefined) this.config.openaiApiKey = input.apiKey;
    if (input.baseUrl) this.config.openaiBaseUrl = input.baseUrl;
    if (input.model) this.config.openaiModel = input.model;
    this.llm = createLlm(this.config);
    await this.repository.update((data) => writeLog(data, {
      action: "configure_llm", targetType: "LocalSettings", targetId: "llm",
      input: { mode: input.mode, baseUrl: this.config.openaiBaseUrl, model: this.config.openaiModel, apiKeyConfigured: Boolean(this.config.openaiApiKey) },
      output: { model: this.llm.model }, result: "success", reason: "用户更新本地 LLM 配置；API Key 仅保存在进程内，不写入数据文件",
    }));
    return { mode: this.config.llmMode, model: this.llm.model, baseUrl: this.config.openaiBaseUrl };
  }

  async getState() {
    return this.repository.read();
  }

  async setIntent(input: Omit<UserIntent, "id" | "updatedAt"> & { id?: string }) {
    const parsed = UserIntentSchema.parse({ ...input, id: input.id ?? "default-intent", updatedAt: new Date().toISOString() });
    return this.repository.update((data) => {
      data.intent = parsed;
      writeLog(data, { action: "configure_intent", targetType: "UserIntent", targetId: parsed.id, input, output: parsed, result: "success", reason: "用户更新求职意向" });
      return parsed;
    });
  }

  async importResume(text: string) {
    if (clean(text).length < 20) throw new Error("简历内容过短，无法建立可靠事实库");
    const parsed = await this.llm.parseResume(text);
    const now = new Date().toISOString();
    const facts = parsed.facts.map((fact) => ResumeFactSchema.parse({ id: `fact-${randomUUID()}`, ...fact }));
    const profile: ResumeProfile = {
      id: `profile-${randomUUID()}`,
      name: parsed.name,
      phone: parsed.phone,
      email: parsed.email,
      headline: parsed.headline,
      facts,
      sourceText: text,
      createdAt: now,
      updatedAt: now,
    };
    const version: ResumeVersion = {
      id: `resume-${randomUUID()}`,
      baseVersionId: null,
      targetJobId: null,
      content: { originalText: text },
      changeSummary: ["导入原始简历，建立可追溯事实库"],
      sourceFactIds: facts.map((fact) => fact.id),
      userApproved: true,
      createdAt: now,
    };
    await this.repository.update((data) => {
      data.profile = profile;
      data.resumeVersions = [version];
      writeLog(data, {
        action: "import_resume", targetType: "ResumeProfile", targetId: profile.id,
        input: { characters: text.length }, output: { factCount: facts.length, versionId: version.id },
        result: "success", reason: `使用 ${this.llm.model} 抽取简历事实，所有事实保留原文证据`,
      });
      if (this.llm.lastFallbackReason) writeLog(data, { action: "llm_fallback", targetType: "ResumeProfile", targetId: profile.id, input: {}, output: { fallback: true }, result: "success", reason: this.llm.lastFallbackReason });
    });
    return { profile, version };
  }

  async updateResumeFact(factId: string, patch: Partial<ResumeFact>) {
    return this.repository.update((data) => {
      if (!data.profile) throw new Error("尚未导入简历");
      const index = data.profile.facts.findIndex((fact) => fact.id === factId);
      if (index < 0) throw new Error("未找到该事实");
      const updated = ResumeFactSchema.parse({ ...data.profile.facts[index], ...patch, id: factId });
      data.profile.facts[index] = updated;
      data.profile.updatedAt = new Date().toISOString();
      writeLog(data, { action: "confirm_resume_fact", targetType: "ResumeFact", targetId: factId, input: patch, output: updated, result: "success", reason: "用户确认或修订个人事实" });
      return updated;
    });
  }

  async scanJobs(rawJobs?: RawJob[], pagesScanned = 1) {
    if (pagesScanned > SCORING_CONFIG.workflow.maxScanPages) throw new Error(`单次最多扫描 ${SCORING_CONFIG.workflow.maxScanPages} 页`);
    const collected = rawJobs ?? await this.platform.collectJobs();
    const extracted = collected.map((raw) => {
      const parsed = normalizeRawJob(raw);
      return { ...parsed, liveness: computeLiveness(parsed.job, parsed.hrId) };
    });
    const unique = new Map<string, (typeof extracted)[number]>();
    for (const item of extracted) {
      if (!unique.has(item.job.normalizedHash)) unique.set(item.job.normalizedHash, item);
    }
    const result = await this.repository.update((data) => {
      const intent = data.intent ?? makeDefaultIntent(this.config.defaultDailyGreetingLimit);
      data.intent = intent;
      const jobs = [...unique.values()];
      const matches: MatchResult[] = [];
      for (const item of jobs) {
        const existingIndex = data.jobs.findIndex((job) => job.id === item.job.id);
        if (existingIndex >= 0) data.jobs[existingIndex] = item.job;
        else data.jobs.push(item.job);
        const hrIndex = data.hrs.findIndex((hr) => hr.id === item.hrId);
        const hr = {
          id: item.hrId, platform: item.job.platform, externalId: item.job.hr.externalId,
          nameOrAlias: item.job.hr.nameOrAlias, lastActiveAt: item.job.hr.lastActiveAt,
          lastReplyAt: item.job.hr.lastReplyAt, replyRate: item.job.hr.replyRate,
          averageReplyMinutes: item.job.hr.averageReplyMinutes,
          recentActivitySignals: item.job.hr.recentActivitySignals,
          accountType: item.job.hr.accountType, confidence: item.job.hr.signalConfidence,
        };
        if (hrIndex >= 0) data.hrs[hrIndex] = hr; else data.hrs.push(hr);
        const livenessIndex = data.livenessResults.findIndex((value) => value.jobId === item.job.id);
        if (livenessIndex >= 0) data.livenessResults[livenessIndex] = item.liveness; else data.livenessResults.push(item.liveness);
        const match = scoreJobMatch(item.job, intent, data.profile?.facts ?? []);
        const matchIndex = data.matchResults.findIndex((value) => value.jobId === item.job.id);
        if (matchIndex >= 0) data.matchResults[matchIndex] = match; else data.matchResults.push(match);
        matches.push(match);
      }
      data.counters.scannedJobs += collected.length;
      writeLog(data, {
        action: "scan_jobs", targetType: "JobBatch", targetId: `batch-${randomUUID()}`,
        input: { pagesScanned, collected: collected.length },
        output: { unique: jobs.length, jobIds: jobs.map((item) => item.job.id) },
        result: "success", reason: "用户主动触发当前可见搜索结果扫描，已完成标准化与去重",
      });
      return { scanned: collected.length, unique: jobs.length, jobs: jobs.map((item) => item.job), matches };
    });
    return result;
  }

  async listJobs(view?: JobInboxItem["view"]): Promise<JobInboxItem[]> {
    const data = await this.repository.read();
    const items = data.jobs.map((job) => {
      const liveness = data.livenessResults.find((value) => value.jobId === job.id) ?? computeLiveness(job, job.hr.externalId);
      const match = data.matchResults.find((value) => value.jobId === job.id) ?? {
        jobId: job.id, score: 0, matchedRequirements: [], missingRequirements: job.requirements,
        matchedFactIds: [], risks: ["尚未完成匹配评分"], explanation: "尚未评分", createdAt: new Date().toISOString(),
      };
      const application = data.applications.find((value) => value.jobId === job.id && value.greetingsSent > 0) ?? null;
      let itemView: JobInboxItem["view"];
      let recommendedAction: string;
      if (liveness.status === "closed" || match.risks.includes("命中用户排除公司")) {
        itemView = "excluded"; recommendedAction = "排除，不执行打招呼";
      } else if (application) {
        itemView = "applied"; recommendedAction = "跟踪回复或进入企业官网流程";
      } else if (liveness.status === "active" && match.score >= SCORING_CONFIG.actionRules.priorityMatchScore) {
        itemView = "pending"; recommendedAction = "优先确认后打招呼";
      } else if ((liveness.status === "likely_active" || liveness.status === "unknown") && match.score >= SCORING_CONFIG.actionRules.confirmationMatchScore) {
        itemView = "pending"; recommendedAction = liveness.status === "unknown" ? "信号不足，复核后打招呼" : "待用户确认";
      } else {
        itemView = "observe"; recommendedAction = "进入观察区，补充证据或人工复核";
      }
      return { job, liveness, match, view: itemView, recommendedAction, application };
    }).sort((a, b) => b.match.score - a.match.score || b.liveness.livenessScore - a.liveness.livenessScore);
    return view ? items.filter((item) => item.view === view) : items;
  }

  async sendGreetings(jobIds: string[], confirmed: boolean, browserResults?: BrowserGreetingResult[]) {
    if (!confirmed) {
      await this.repository.update((data) => writeLog(data, { action: "send_platform_greeting", targetType: "JobBatch", targetId: jobIds.join(","), input: { jobIds }, output: {}, result: "needs_confirmation", reason: "批量打招呼必须由用户最终确认" }));
      throw new Error("批量打招呼需要用户最终确认");
    }
    if (!jobIds.length) throw new Error("未选择岗位");
    const dataBefore = await this.repository.read();
    const intent = dataBefore.intent ?? makeDefaultIntent(this.config.defaultDailyGreetingLimit);
    const sentToday = dataBefore.applications.filter((app) => app.createdAt.startsWith(todayKey())).reduce((sum, app) => sum + app.greetingsSent, 0);
    const remaining = Math.max(0, intent.dailyGreetingLimit - sentToday);
    if (remaining === 0) throw new Error("今日打招呼次数已达上限，已降级为人工处理");
    const selected = (await this.listJobs()).filter((item) => jobIds.includes(item.job.id));
    const browserMap = new Map((browserResults ?? []).map((result) => [result.jobId, result]));
    const outcomes: Array<{ jobId: string; success: boolean; reason: string }> = [];
    for (const item of selected.slice(0, remaining)) {
      if (item.view === "excluded" || item.view === "applied") {
        outcomes.push({ jobId: item.job.id, success: false, reason: item.view === "applied" ? "同一岗位不得重复打招呼" : "岗位已排除或关闭" });
        continue;
      }
      let greeting: BrowserGreetingResult = browserMap.get(item.job.id) ?? { jobId: item.job.id, success: false, reason: "尚未执行浏览器操作" };
      if (!browserMap.has(item.job.id)) {
        const adapterResult = await this.platform.sendGreeting(item.job);
        greeting = { jobId: item.job.id, ...adapterResult };
      }
      const now = new Date().toISOString();
      await this.repository.update((data) => {
        if (greeting?.success) {
          const app: Application = {
            id: `application-${randomUUID()}`, jobId: item.job.id, channel: item.job.platform,
            resumeVersionId: data.resumeVersions.at(-1)?.id ?? null, referralId: null,
            status: "greeted", greetingsSent: 1, submittedAt: null, replies: [], nextActionAt: null,
            timeline: [applicationTimeline("greeting_sent", "用户确认后发送平台预设话术")],
            createdAt: now, updatedAt: now,
          };
          data.applications.push(app);
        }
        writeLog(data, {
          action: "send_platform_greeting", targetType: "Job", targetId: item.job.id,
          input: { confirmed: true, source: browserResults ? "browser_visible_page" : "mock_adapter" },
          output: greeting, result: greeting.success ? "success" : "failure",
          reason: greeting.reason,
        });
      });
      outcomes.push({ jobId: item.job.id, success: greeting.success, reason: greeting.reason });
    }
    return { sent: outcomes.filter((value) => value.success).length, outcomes, dailyLimit: intent.dailyGreetingLimit, sentToday };
  }

  async checkReplies(rawReplies?: RawReply[]) {
    const replies = rawReplies ?? await this.platform.checkReplies();
    const dataBefore = await this.repository.read();
    const results: Reply[] = [];
    for (const raw of replies) {
      if (dataBefore.replies.some((reply) => reply.externalId === raw.externalId)) continue;
      const job = dataBefore.jobs.find((value) => value.externalId === raw.jobExternalId);
      if (!job) continue;
      const application = dataBefore.applications.find((value) => value.jobId === job.id && value.greetingsSent > 0);
      if (!application) continue;
      const classification = await this.llm.classifyReply(raw.content);
      const reply: Reply = {
        id: `reply-${randomUUID()}`, applicationId: application.id, externalId: raw.externalId,
        content: raw.content, category: classification.category, confidence: classification.confidence,
        reason: classification.reason, notified: ["positive", "neutral", "unknown"].includes(classification.category),
        createdAt: raw.repliedAt, classifiedAt: new Date().toISOString(),
      };
      await this.repository.update((data) => {
        const app = data.applications.find((value) => value.id === application.id);
        if (!app) return;
        data.replies.push(reply);
        app.replies.push(reply);
        app.status = "replied";
        app.updatedAt = new Date().toISOString();
        app.timeline.push(applicationTimeline("reply_received", `${reply.category}: ${reply.content.slice(0, 60)}`));
        writeLog(data, {
          action: "classify_reply", targetType: "Reply", targetId: reply.id,
          input: { externalId: raw.externalId, model: this.llm.model, promptVersion: "2026-09-14.1" },
          output: { category: reply.category, confidence: reply.confidence, notified: reply.notified },
          result: "success", reason: reply.reason,
        });
      });
      results.push(reply);
    }
    const rejectionSummary = results.filter((reply) => reply.category === "rejection").length;
    return { classified: results.length, notifications: results.filter((reply) => reply.notified), rejectionSummary, replies: results };
  }

  async parseJd(input: { title: string; company: string; description: string }) {
    const analysis = await this.llm.analyzeJd(input);
    await this.repository.update((data) => writeLog(data, {
      action: "parse_job_description", targetType: "CompanySite", targetId: hash(input.description, 16),
      input: { title: input.title, company: input.company, characters: input.description.length },
      output: analysis, result: "success", reason: `JD 已结构化，使用 ${this.llm.model}`,
    }));
    return analysis;
  }

  async createResumeRevision(jobId: string) {
    const data = await this.repository.read();
    if (!data.profile) throw new Error("请先导入简历");
    const job = data.jobs.find((value) => value.id === jobId);
    if (!job) throw new Error("未找到目标岗位");
    const analysis = await this.llm.analyzeJd({ title: job.title, company: job.company, description: `${job.description}\n${job.requirements.join("\n")}` });
    const changes: ResumeChange[] = [];
    for (const fact of data.profile.facts) {
      const keyword = analysis.keywords.find((word) => `${fact.title}${fact.description}`.toLowerCase().includes(word.toLowerCase()));
      const roleHit = analysis.title.includes(fact.title) || fact.description.includes(analysis.title);
      if (!keyword && !roleHit) continue;
      const after = `${fact.title}：${fact.description}`;
      changes.push({
        id: `change-${randomUUID()}`,
        section: fact.type,
        before: fact.description,
        after,
        reason: keyword ? `岗位 JD 明确出现“${keyword}”，仅重排并强调事实库中的原文` : `与目标岗位“${analysis.title}”相关，前置真实经历`,
        sourceFactIds: [fact.id],
        accepted: null,
      });
      if (changes.length >= 8) break;
    }
    if (!changes.length) throw new Error("事实库中没有足够证据支撑本次简历修改，已停止生成");
    const draft: ResumeRevisionDraft = { id: `revision-${randomUUID()}`, jobId, baseVersionId: data.resumeVersions.at(-1)?.id ?? null, jdAnalysis: analysis, changes, createdAt: new Date().toISOString() };
    await this.repository.update((store) => {
      store.revisionDrafts.push(draft);
      writeLog(store, {
        action: "create_resume_revision", targetType: "ResumeRevision", targetId: draft.id,
        input: { jobId, promptVersion: "2026-09-14.1" }, output: { changeCount: changes.length, sourceFactIds: [...new Set(changes.flatMap((change) => change.sourceFactIds))] },
        result: "success", reason: "仅在事实库证据范围内生成重排和强调建议",
      });
    });
    return draft;
  }

  async decideRevision(revisionId: string, acceptedChangeIds: string[]) {
    if (acceptedChangeIds.length === 0) throw new Error("至少接受一条修改才能生成新版本");
    return this.repository.update((data) => {
      const draft = data.revisionDrafts.find((value) => value.id === revisionId);
      if (!draft) throw new Error("未找到简历修改草稿");
      const accepted = new Set(acceptedChangeIds);
      for (const change of draft.changes) change.accepted = accepted.has(change.id);
      const selected = draft.changes.filter((change) => change.accepted);
      const validFactIds = new Set(data.profile?.facts.map((fact) => fact.id) ?? []);
      for (const change of selected) {
        if (!change.sourceFactIds.length || change.sourceFactIds.some((id) => !validFactIds.has(id))) throw new Error("修改引用了不存在的事实，已拒绝生成");
      }
      const version: ResumeVersion = {
        id: `resume-${randomUUID()}`, baseVersionId: draft.baseVersionId, targetJobId: draft.jobId,
        content: { originalText: data.profile?.sourceText ?? "", acceptedChanges: selected.map((change) => ({ section: change.section, text: change.after, sourceFactIds: change.sourceFactIds })) },
        changeSummary: selected.map((change) => change.reason), sourceFactIds: [...new Set(selected.flatMap((change) => change.sourceFactIds))],
        userApproved: true, createdAt: new Date().toISOString(),
      };
      data.resumeVersions.push(version);
      writeLog(data, { action: "approve_resume_version", targetType: "ResumeVersion", targetId: version.id, input: { revisionId, acceptedChangeIds }, output: { sourceFactIds: version.sourceFactIds }, result: "success", reason: "用户逐条确认后生成新简历版本" });
      return { draft, version };
    });
  }

  detectForm(pageUrl: string, fields: FormField[]) {
    return this.repository.read().then((data) => {
      if (!data.profile) throw new Error("请先导入简历");
      const parsedFields = fields.map((field) => FormFieldSchema.parse(field));
      return detectApplicationForm(pageUrl, parsedFields, data.profile);
    });
  }

  async recordFormFill(pageUrl: string, detection: FormDetection, jobId?: string) {
    const now = new Date().toISOString();
    return this.repository.update((data) => {
      let application = jobId ? data.applications.find((value) => value.jobId === jobId) : undefined;
      if (!application) {
        application = {
          id: `application-${randomUUID()}`, jobId: jobId ?? `site-${hash(pageUrl, 16)}`, channel: "company_site",
          resumeVersionId: data.resumeVersions.at(-1)?.id ?? null, referralId: null, status: "form_filled",
          greetingsSent: 0, submittedAt: null, replies: [], nextActionAt: null,
          timeline: [applicationTimeline("form_filled", "自动填充高置信度字段，等待用户检查并手动提交")],
          createdAt: now, updatedAt: now,
        };
        data.applications.push(application);
      } else {
        application.status = "form_filled"; application.updatedAt = now;
        application.timeline.push(applicationTimeline("form_filled", "企业官网表单已填充，未自动提交"));
      }
      writeLog(data, { action: "fill_application_form", targetType: "Application", targetId: application.id, input: { pageUrl, fields: detection.fields.length }, output: { autoFilled: detection.autoFillMappings.length, highlighted: detection.lowConfidenceFieldIds.length, autoSubmit: false }, result: "success", reason: "仅填充高置信度字段，低置信度字段交由用户处理" });
      return application;
    });
  }

  async searchReferralCandidates(company: string, jobId?: string) {
    await this.repository.read();
    const query = encodeURIComponent(jobId ? `${company} ${jobId} 内推码` : `${company} 内推码`);
    const candidates = [
      { title: `牛客 · ${company} 内推搜索`, url: `https://www.nowcoder.com/search?query=${query}`, summary: "仅提供用户主动打开的搜索页，不自动解析或抓取。" },
      { title: `Bing · ${company} 内推来源搜索`, url: `https://www.bing.com/search?q=${query}`, summary: "候选结果需用户核对发布者、日期和来源后再录入。" },
    ];
    return candidates;
  }

  async saveReferral(input: Omit<Referral, "id" | "createdAt" | "selectedByUser"> & { selectedByUser?: boolean }) {
    const referral: Referral = { ...input, id: `referral-${randomUUID()}`, selectedByUser: input.selectedByUser ?? false, createdAt: new Date().toISOString() };
    await this.repository.update((data) => {
      data.referrals.push(referral);
      writeLog(data, { action: "save_referral_code", targetType: "Referral", targetId: referral.id, input: { company: referral.company, sourceUrl: referral.sourceUrl }, output: referral, result: "success", reason: "用户手动录入内推码并保存完整来源与置信度" });
    });
    return referral;
  }

  async selectReferral(referralId: string, applicationId: string) {
    return this.repository.update((data) => {
      const referral = data.referrals.find((value) => value.id === referralId);
      const application = data.applications.find((value) => value.id === applicationId);
      if (!referral || !application) throw new Error("未找到内推码或投递记录");
      for (const item of data.referrals) item.selectedByUser = item.id === referralId;
      application.referralId = referralId;
      application.updatedAt = new Date().toISOString();
      application.timeline.push(applicationTimeline("referral_selected", `选择内推码 ${referral.code}`));
      writeLog(data, { action: "select_referral_code", targetType: "Application", targetId: applicationId, input: { referralId }, output: referral, result: "success", reason: "用户确认后方可填写内推码" });
      return { referral, application };
    });
  }

  async markSubmitted(applicationId: string) {
    return this.repository.update((data) => {
      const application = data.applications.find((value) => value.id === applicationId);
      if (!application) throw new Error("未找到投递记录");
      application.status = "submitted";
      application.submittedAt = new Date().toISOString();
      application.updatedAt = application.submittedAt;
      application.timeline.push(applicationTimeline("submitted_by_user", "用户在平台或企业官网手动提交"));
      writeLog(data, { action: "record_manual_submission", targetType: "Application", targetId: applicationId, input: {}, output: { status: application.status }, result: "success", reason: "用户手动提交后记录状态，系统未代理提交" });
      return application;
    });
  }

  async getMetrics() {
    const data = await this.repository.read();
    const inbox = await this.listJobs();
    const greetingsSent = data.applications.reduce((sum, application) => sum + application.greetingsSent, 0);
    return {
      scannedJobs: data.counters.scannedJobs,
      deduplicatedJobs: data.jobs.length,
      activeJobs: data.livenessResults.filter((value) => value.status === "active").length,
      pendingConfirmation: inbox.filter((value) => value.view === "pending").length,
      greetingsSent,
      repliesNeedingAttention: data.replies.filter((reply) => reply.notified).length,
      applications: data.applications.length,
    };
  }

  async getReplies() {
    const data = await this.repository.read();
    const notifications = data.replies.filter((reply) => reply.notified);
    return {
      notifications,
      rejectionSummary: { count: data.replies.filter((reply) => reply.category === "rejection").length },
      all: data.replies,
    };
  }

  async exportData() {
    const data = await this.repository.read();
    await this.repository.update((store) => writeLog(store, { action: "export_data", targetType: "LocalData", targetId: "all", input: {}, output: { exported: true }, result: "success", reason: "用户主动导出本地数据" }));
    return data;
  }

  async deleteAllData() {
    return this.repository.update((data) => {
      const fresh = { ...data };
      fresh.intent = null; fresh.profile = null; fresh.resumeVersions = []; fresh.jobs = []; fresh.hrs = [];
      fresh.livenessResults = []; fresh.matchResults = []; fresh.revisionDrafts = []; fresh.applications = [];
      fresh.replies = []; fresh.referrals = []; fresh.actionLogs = []; fresh.counters = { scannedJobs: 0 };
      writeLog(fresh, { action: "delete_data", targetType: "LocalData", targetId: "all", input: {}, output: {}, result: "success", reason: "用户确认删除本地数据" });
      Object.assign(data, fresh);
      return { deleted: true };
    });
  }
}


