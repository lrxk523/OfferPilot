import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import {
  FormFieldSchema,
  RawJobSchema,
  RawReplySchema,
  UserIntentSchema,
} from "@offerpilot/shared";
import { z } from "zod";
import type { AppConfig } from "./config";
import type { OfferPilotService } from "./services/offer-pilot";

const IntentInputSchema = UserIntentSchema.omit({ id: true, updatedAt: true }).extend({ id: z.string().optional() });
const ResumeTextSchema = z.object({ text: z.string().min(20) });
const ResumeFactPatchSchema = z.object({
  type: z.enum(["basic_info", "education", "internship", "project", "skill", "award", "certificate"]).optional(),
  title: z.string().optional(),
  organization: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  description: z.string().optional(),
  evidence: z.string().optional(),
  verified: z.boolean().optional(),
});
const ScanSchema = z.object({ rawJobs: z.array(RawJobSchema).optional(), pagesScanned: z.number().int().min(1).max(3).default(1) });
const GreetingSchema = z.object({
  jobIds: z.array(z.string()).min(1),
  confirmed: z.boolean(),
  browserResults: z.array(z.object({ jobId: z.string(), success: z.boolean(), reason: z.string(), evidence: z.string().optional() })).optional(),
});
const ReplyCheckSchema = z.object({ rawReplies: z.array(RawReplySchema).optional() });
const JdSchema = z.object({ title: z.string().min(1), company: z.string().min(1), description: z.string().min(20), sourceUrl: z.string().default("") });
const RevisionSchema = z.object({ jobId: z.string().min(1) });
const DecisionSchema = z.object({ acceptedChangeIds: z.array(z.string()).min(1) });
const FormDetectSchema = z.object({ pageUrl: z.string().min(1), fields: z.array(FormFieldSchema) });
const FormFillSchema = FormDetectSchema.extend({ jobId: z.string().optional() });
const ReferralInputSchema = z.object({
  company: z.string().min(1), jobId: z.string().nullable(), code: z.string().min(1), sourceUrl: z.string().min(1),
  sourceName: z.string().min(1), publisher: z.string().default(""), publishedAt: z.string().default(""),
  verificationMethod: z.string().min(1), confidence: z.number().min(0).max(1), expiresAt: z.string().nullable(), selectedByUser: z.boolean().optional(),
});

function errorMessage(error: unknown) {
  if (error instanceof z.ZodError) return `输入校验失败：${error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`;
  return error instanceof Error ? error.message : String(error);
}

export async function createServer(service: OfferPilotService, config: AppConfig): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(cors, { origin: true });
  app.setErrorHandler((error, _request, reply) => {
    const message = error instanceof Error ? error.message : String(error);
    const status = error instanceof z.ZodError ? 400 : /需要|未配置|未找到|请先|最多|已达上限|至少|无法|禁止/.test(message) ? 400 : 500;
    reply.status(status).send({ error: errorMessage(error) });
  });

  app.get("/api/health", async () => ({ ok: true, service: "OfferPilot", llmMode: config.llmMode, model: config.llmMode === "openai" ? config.openaiModel : "rule-based-mock" }));
  app.get("/api/config", async () => ({ dailyGreetingLimit: config.defaultDailyGreetingLimit, replyCheckMinutes: config.replyCheckMinutes, maxScanPages: 3, autoSubmitForms: false, localOnly: true, llmMode: config.llmMode, model: config.llmMode === "openai" ? config.openaiModel : "rule-based-mock", baseUrl: config.openaiBaseUrl }));
  app.get("/api/state", async () => service.getState());
  app.post("/api/config/llm", async (request) => service.configureLlm(z.object({ mode: z.enum(["mock", "openai"]), apiKey: z.string().optional(), baseUrl: z.string().url().optional(), model: z.string().optional() }).parse(request.body)));
  app.put("/api/intent", async (request) => service.setIntent(IntentInputSchema.parse(request.body)));
  app.post("/api/resume/import", async (request) => service.importResume(ResumeTextSchema.parse(request.body).text));
  app.patch("/api/resume/facts/:factId", async (request) => {
    const { factId } = request.params as { factId: string };
    return service.updateResumeFact(factId, ResumeFactPatchSchema.parse(request.body));
  });
  app.post("/api/jobs/scan", async (request) => {
    const body = ScanSchema.parse(request.body ?? {});
    return service.scanJobs(body.rawJobs, body.pagesScanned);
  });
  app.get("/api/jobs", async (request) => {
    const view = (request.query as { view?: "pending" | "observe" | "applied" | "excluded" }).view;
    return service.listJobs(view);
  });
  app.post("/api/jobs/greet", async (request) => {
    const body = GreetingSchema.parse(request.body);
    return service.sendGreetings(body.jobIds, body.confirmed, body.browserResults);
  });
  app.post("/api/replies/check", async (request) => {
    const body = ReplyCheckSchema.parse(request.body ?? {});
    return service.checkReplies(body.rawReplies);
  });
  app.get("/api/replies", async () => service.getReplies());
  app.post("/api/jd/analyze", async (request) => service.parseJd(JdSchema.parse(request.body)));
  app.post("/api/resume/revisions", async (request) => service.createResumeRevision(RevisionSchema.parse(request.body).jobId));
  app.post("/api/resume/revisions/:revisionId/decide", async (request) => {
    const { revisionId } = request.params as { revisionId: string };
    const { acceptedChangeIds } = DecisionSchema.parse(request.body);
    return service.decideRevision(revisionId, acceptedChangeIds);
  });
  app.post("/api/forms/detect", async (request) => {
    const body = FormDetectSchema.parse(request.body);
    return service.detectForm(body.pageUrl, body.fields);
  });
  app.post("/api/forms/fill", async (request) => {
    const body = FormFillSchema.parse(request.body);
    const detection = await service.detectForm(body.pageUrl, body.fields);
    const application = await service.recordFormFill(body.pageUrl, detection, body.jobId);
    return { detection, application };
  });
  app.get("/api/referrals/search", async (request) => {
    const query = request.query as { company?: string; jobId?: string };
    if (!query.company) throw new Error("缺少公司名");
    return service.searchReferralCandidates(query.company, query.jobId);
  });
  app.post("/api/referrals", async (request) => service.saveReferral(ReferralInputSchema.parse(request.body)));
  app.post("/api/referrals/:referralId/select", async (request) => {
    const { referralId } = request.params as { referralId: string };
    const { applicationId } = z.object({ applicationId: z.string() }).parse(request.body);
    return service.selectReferral(referralId, applicationId);
  });
  app.post("/api/applications/:applicationId/submit", async (request) => {
    const { applicationId } = request.params as { applicationId: string };
    return service.markSubmitted(applicationId);
  });
  app.get("/api/metrics", async () => service.getMetrics());
  app.get("/api/logs", async () => {
    const data = await service.getState();
    return data.actionLogs;
  });
  app.get("/api/export", async () => service.exportData());
  app.delete("/api/data", async (request) => {
    const { confirmed } = z.object({ confirmed: z.literal(true) }).parse(request.body);
    if (!confirmed) throw new Error("删除本地数据需要确认");
    return service.deleteAllData();
  });
  return app;
}

