import type { FormDetection, FormField, FormMapping, ResumeProfile } from "@offerpilot/shared";
import { SCORING_CONFIG } from "../config";

const normalize = (value: string) => value.toLowerCase().replace(/[\s_\-:：*]/g, "");
const joined = (field: FormField) => normalize(`${field.label}${field.name}${field.placeholder}${field.ariaLabel}`);

interface MappingRule {
  semanticKey: string;
  keywords: string[];
  confidence: number;
  source: string;
  resolve: (profile: ResumeProfile) => string;
  manual?: boolean;
}

const factText = (profile: ResumeProfile, type: string, fallback = "") => profile.facts.filter((fact) => fact.type === type).map((fact) => `${fact.title}${fact.description ? `：${fact.description}` : ""}`).join("；") || fallback;

const rules: MappingRule[] = [
  { semanticKey: "basicInfo.name", keywords: ["姓名", "name", "fullname"], confidence: 0.98, source: "ResumeProfile", resolve: (p) => p.name },
  { semanticKey: "basicInfo.phone", keywords: ["手机", "电话", "mobile", "phone"], confidence: 0.98, source: "ResumeProfile", resolve: (p) => p.phone },
  { semanticKey: "basicInfo.email", keywords: ["邮箱", "email", "mail"], confidence: 0.98, source: "ResumeProfile", resolve: (p) => p.email },
  { semanticKey: "education", keywords: ["学历", "education", "degree"], confidence: 0.88, source: "ResumeFact.education", resolve: (p) => factText(p, "education") },
  { semanticKey: "school", keywords: ["学校", "毕业院校", "university", "school"], confidence: 0.9, source: "ResumeFact.education", resolve: (p) => p.facts.find((f) => f.type === "education")?.organization || p.facts.find((f) => f.type === "education")?.title || "" },
  { semanticKey: "major", keywords: ["专业", "major"], confidence: 0.86, source: "ResumeFact.education", resolve: (p) => p.facts.find((f) => f.type === "education")?.description || "" },
  { semanticKey: "internship", keywords: ["实习", "工作经历", "internship", "experience"], confidence: 0.84, source: "ResumeFact.internship", resolve: (p) => factText(p, "internship") },
  { semanticKey: "project", keywords: ["项目", "project", "作品"], confidence: 0.84, source: "ResumeFact.project", resolve: (p) => factText(p, "project") },
  { semanticKey: "skill", keywords: ["技能", "专长", "skill", "技术栈"], confidence: 0.89, source: "ResumeFact.skill", resolve: (p) => factText(p, "skill") },
  { semanticKey: "resumeFile", keywords: ["简历", "附件", "resumefile", "upload"], confidence: 0.99, source: "ResumeVersion.file", resolve: () => "", manual: true },
  { semanticKey: "coverLetter", keywords: ["自荐", "开放题", "coverletter", "自我介绍"], confidence: 0.35, source: "manual", resolve: () => "", manual: true },
];

function mapField(field: FormField, profile: ResumeProfile): FormMapping {
  const text = joined(field);
  const rule = rules.find((candidate) => candidate.keywords.some((keyword) => text.includes(normalize(keyword))));
  const isFile = field.type === "file";
  const manual = rule?.manual || isFile || ["checkbox", "radio"].includes(field.type);
  const confidence = rule ? Math.min(0.99, rule.confidence + (field.ariaLabel ? 0.01 : 0)) : 0.2;
  return {
    fieldId: field.id,
    semanticKey: rule?.semanticKey ?? "manual.review",
    value: rule?.resolve(profile) ?? "",
    confidence,
    source: rule?.source ?? "manual",
    requiresManualAction: Boolean(manual),
    reason: rule ? `根据 ${rule.keywords.find((keyword) => text.includes(normalize(keyword))) ?? "语义"} 命中 ${rule.semanticKey}` : "未找到可靠语义映射，保留人工填写",
  };
}

export function detectApplicationForm(pageUrl: string, fields: FormField[], profile: ResumeProfile): FormDetection {
  const mappings = fields.map((field) => mapField(field, profile));
  const lowConfidenceFieldIds = mappings.filter((mapping) => mapping.confidence < SCORING_CONFIG.form.autoFillConfidence || mapping.requiresManualAction).map((mapping) => mapping.fieldId);
  const autoFillMappings = mappings.filter((mapping) => mapping.confidence >= SCORING_CONFIG.form.autoFillConfidence && !mapping.requiresManualAction && mapping.value);
  const warnings = [
    "OfferPilot 不会自动提交表单。",
    ...lowConfidenceFieldIds.map((fieldId) => `字段 ${fieldId} 置信度低或需人工处理，请在浏览器中检查。`),
  ];
  return { pageUrl, fields, mappings, lowConfidenceFieldIds, autoFillMappings, autoSubmit: false, warnings };
}
