import type { JdAnalysis, ReplyCategory } from "@offerpilot/shared";
import { z } from "zod";
import type { AppConfig } from "./config";
import { prompts } from "./prompts";

const ParsedResumeSchema = z.object({
  name: z.string(),
  phone: z.string(),
  email: z.string(),
  headline: z.string(),
  facts: z.array(z.object({
    type: z.enum(["basic_info", "education", "internship", "project", "skill", "award", "certificate"]),
    title: z.string(),
    organization: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    description: z.string(),
    evidence: z.string(),
    verified: z.boolean(),
  })),
});
export type ParsedResume = z.infer<typeof ParsedResumeSchema>;
const ReplyClassificationSchema = z.object({ category: z.enum(["positive", "neutral", "rejection", "auto_reply", "unknown"]), confidence: z.number().min(0).max(1), reason: z.string() });
export type ReplyClassification = z.infer<typeof ReplyClassificationSchema>;

const JdSchema = z.object({
  title: z.string(),
  company: z.string(),
  hardRequirements: z.array(z.string()),
  niceToHaves: z.array(z.string()),
  keywords: z.array(z.string()),
  summary: z.string(),
});

export interface LlmAdapter {
  parseResume(text: string): Promise<ParsedResume>;
  analyzeJd(input: { title: string; company: string; description: string }): Promise<JdAnalysis>;
  classifyReply(content: string): Promise<ReplyClassification>;
}

function inferFactType(line: string): ParsedResume["facts"][number]["type"] {
  if (/教育|大学|学院|本科|硕士|博士|GPA/.test(line)) return "education";
  if (/实习|intern|任职|工作经历/.test(line)) return "internship";
  if (/项目|开发了|搭建|实现/.test(line)) return "project";
  if (/技能|熟悉|掌握|语言|框架|工具/.test(line)) return "skill";
  if (/奖|荣誉|奖学金/.test(line)) return "award";
  if (/证书|认证|CET|雅思|托福/.test(line)) return "certificate";
  return "basic_info";
}

export class RuleBasedLlm implements LlmAdapter {
  async parseResume(text: string): Promise<ParsedResume> {
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const nameLine = lines[0]?.replace(/^(姓名|名字)[:：]\s*/, "") ?? "候选人";
    const phone = text.match(/(?:\+?86[- ]?)?1[3-9]\d{9}/)?.[0] ?? "";
    const email = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0] ?? "";
    const headline = lines.find((line) => /求职意向|目标岗位|期望岗位/.test(line))?.split(/[:：]/).slice(1).join(":").trim() ?? "";
    const facts = lines.slice(1).filter((line) => /^[-•*·]|^\d+[.、]/.test(line) || line.length >= 12).map((line, index) => {
      const cleaned = line.replace(/^[-•*·]\s*|^\d+[.、]\s*/, "");
      return {
        type: inferFactType(cleaned),
        title: cleaned.slice(0, 28),
        organization: "",
        startDate: cleaned.match(/20\d{2}[./-]\d{1,2}/)?.[0]?.replaceAll("/", "-").replace(".", "-") ?? "",
        endDate: "",
        description: cleaned,
        evidence: cleaned,
        verified: false,
      };
    });
    return ParsedResumeSchema.parse({ name: nameLine.slice(0, 30), phone, email, headline, facts });
  }

  async analyzeJd(input: { title: string; company: string; description: string }): Promise<JdAnalysis> {
    const lines = input.description.split(/\r?\n|。|；/).map((line) => line.trim()).filter(Boolean);
    const hardRequirements = lines.filter((line) => /要求|熟悉|掌握|本科|专科|经验|专业|能够|负责/.test(line)).slice(0, 12);
    const niceToHaves = lines.filter((line) => /优先|加分|了解|有.*更佳|欢迎/.test(line)).slice(0, 8);
    const dictionary = ["TypeScript", "JavaScript", "React", "Vue", "Node.js", "HTML", "CSS", "SQL", "Fastify", "Git", "沟通", "项目复盘"];
    const keywords = dictionary.filter((word) => input.description.toLowerCase().includes(word.toLowerCase()));
    return JdSchema.parse({
      title: input.title,
      company: input.company,
      hardRequirements,
      niceToHaves,
      keywords,
      summary: `${input.company}的${input.title}，提取到 ${hardRequirements.length} 条硬性要求、${keywords.length} 个关键词。`,
    });
  }

  async classifyReply(content: string): Promise<ReplyClassification> {
    if (/自动回复|不在线|机器人|稍后回复|感谢投递/.test(content)) return { category: "auto_reply", confidence: 0.92, reason: "文本包含自动回复特征" };
    if (/不匹配|不合适|暂不考虑|很遗憾|未通过|拒绝/.test(content)) return { category: "rejection", confidence: 0.94, reason: "文本明确表达拒绝" };
    if (/面试|电话沟通|发.*简历|简历吗|约.*时间|方便聊|通过筛选|加微信/.test(content)) return { category: "positive", confidence: 0.91, reason: "文本包含推进下一步的积极信号" };
    if (/收到|好的|谢谢|知道了/.test(content)) return { category: "neutral", confidence: 0.82, reason: "文本为确认或中性回应" };
    return { category: "unknown", confidence: 0.5, reason: "未命中明确分类规则，需人工复核" };
  }
}

export class OpenAiCompatibleLlm implements LlmAdapter {
  constructor(private readonly config: AppConfig) {}

  private async jsonCompletion<T>(schema: z.ZodType<T>, system: string, user: string): Promise<T> {
    if (!this.config.openaiApiKey) throw new Error("OPENAI_API_KEY 未配置");
    const response = await fetch(`${this.config.openaiBaseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.config.openaiApiKey}` },
      body: JSON.stringify({
        model: this.config.openaiModel,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
      }),
    });
    if (!response.ok) throw new Error(`LLM HTTP ${response.status}: ${await response.text()}`);
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new Error("LLM 未返回内容");
    return schema.parse(JSON.parse(content));
  }

  parseResume(text: string) { return this.jsonCompletion(ParsedResumeSchema, prompts.parseResume.system, prompts.parseResume.user(text)); }
  analyzeJd(input: { title: string; company: string; description: string }) { return this.jsonCompletion(JdSchema, prompts.analyzeJd.system, prompts.analyzeJd.user(input)); }
  classifyReply(content: string) { return this.jsonCompletion(ReplyClassificationSchema, prompts.classifyReply.system, prompts.classifyReply.user(content)); }
}

export class LlmGateway implements LlmAdapter {
  private fallback = new RuleBasedLlm();
  readonly model: string;
  lastFallbackReason = "";

  constructor(private readonly primary: LlmAdapter, model: string) { this.model = model; }

  private async withFallback<T>(name: string, primaryCall: () => Promise<T>, fallbackCall: () => Promise<T>): Promise<T> {
    try {
      this.lastFallbackReason = "";
      return await primaryCall();
    } catch (error) {
      this.lastFallbackReason = `${name} 调用失败，已降级规则引擎：${error instanceof Error ? error.message : String(error)}`;
      return fallbackCall();
    }
  }

  parseResume(text: string) { return this.withFallback("resume.parse", () => this.primary.parseResume(text), () => this.fallback.parseResume(text)); }
  analyzeJd(input: { title: string; company: string; description: string }) { return this.withFallback("jd.analyze", () => this.primary.analyzeJd(input), () => this.fallback.analyzeJd(input)); }
  classifyReply(content: string) { return this.withFallback("reply.classify", () => this.primary.classifyReply(content), () => this.fallback.classifyReply(content)); }
}

export function createLlm(config: AppConfig): LlmGateway {
  const primary: LlmAdapter = config.llmMode === "openai" ? new OpenAiCompatibleLlm(config) : new RuleBasedLlm();
  return new LlmGateway(primary, config.llmMode === "openai" ? config.openaiModel : "rule-based-mock");
}

