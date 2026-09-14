export const PROMPT_VERSION = "2026-09-14.1";

export const prompts = {
  parseResume: {
    version: PROMPT_VERSION,
    system: "你是简历事实抽取器。只能摘录原文中明确存在的信息，不得推断或补全。输出 JSON。",
    user: (text: string) => `请按以下结构抽取简历：{"name":"","phone":"","email":"","headline":"","facts":[{"type":"education|internship|project|skill|award|certificate|basic_info","title":"","organization":"","startDate":"","endDate":"","description":"","evidence":"","verified":false}]}\n\n简历原文：\n${text}`,
  },
  analyzeJd: {
    version: PROMPT_VERSION,
    system: "你是岗位 JD 解析器。只提取 JD 中明确表达的要求，输出 JSON，不得猜测。",
    user: (input: { title: string; company: string; description: string }) => `输出结构：{"title":"","company":"","hardRequirements":[],"niceToHaves":[],"keywords":[],"summary":""}\n岗位：${input.title}\n公司：${input.company}\nJD：\n${input.description}`,
  },
  classifyReply: {
    version: PROMPT_VERSION,
    system: "你是招聘回复分类器。分类只能是 positive、neutral、rejection、auto_reply、unknown，并返回 confidence 和 reason。输出 JSON。",
    user: (content: string) => `输出结构：{"category":"positive|neutral|rejection|auto_reply|unknown","confidence":0.0,"reason":""}\n回复：${content}`,
  },
} as const;
