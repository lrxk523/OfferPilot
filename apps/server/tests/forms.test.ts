import { describe, expect, it } from "vitest";
import type { ResumeProfile } from "@offerpilot/shared";
import { detectApplicationForm } from "../src/services/forms";

const profile: ResumeProfile = {
  id: "profile-test", name: "张同学", phone: "13800138000", email: "zhang@example.com", headline: "前端开发工程师",
  sourceText: "测试简历", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  facts: [
    { id: "fact-edu", type: "education", title: "计算机科学与技术", organization: "上海理工大学", startDate: "2022-09", endDate: "2026-06", description: "计算机科学与技术", evidence: "本科", verified: true },
    { id: "fact-skill", type: "skill", title: "TypeScript", organization: "", startDate: "", endDate: "", description: "熟悉 TypeScript、React、Vue", evidence: "技能栏", verified: true },
    { id: "fact-intern", type: "internship", title: "前端实习生", organization: "某互联网公司", startDate: "", endDate: "", description: "参与企业后台页面开发", evidence: "实习经历", verified: true },
    { id: "fact-project", type: "project", title: "岗位推荐平台", organization: "", startDate: "", endDate: "", description: "负责 React 前端", evidence: "项目经历", verified: true },
  ],
};

describe("企业网申字段映射", () => {
  it("至少 10 个字段正确映射，低置信度字段高亮且永不自动提交", () => {
    const labels = ["姓名", "手机号", "邮箱", "最高学历", "毕业院校", "专业", "实习经历", "项目经历", "技能专长", "简历附件", "自我介绍", "验证码"];
    const fields = labels.map((label, index) => ({ id: `f${index}`, label, name: `field_${index}`, placeholder: "", ariaLabel: "", type: label === "简历附件" ? "file" : "text", required: index < 3, options: [] }));
    const result = detectApplicationForm("https://company.example/apply", fields, profile);
    expect(result.mappings.filter((mapping) => mapping.semanticKey !== "manual.review")).toHaveLength(11);
    expect(result.autoFillMappings.length).toBeGreaterThanOrEqual(9);
    expect(result.lowConfidenceFieldIds).toContain("f9");
    expect(result.lowConfidenceFieldIds).toContain("f10");
    expect(result.autoSubmit).toBe(false);
  });
});
