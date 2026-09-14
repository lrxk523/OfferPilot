import { describe, expect, it } from "vitest";
import { RuleBasedLlm } from "../src/llm";

describe("回复分类与通知规则", () => {
  it("支持五类回复且只通知积极、中性、不确定", async () => {
    const llm = new RuleBasedLlm();
    const cases = [
      ["方便发一下简历吗？", "positive"],
      ["收到，谢谢。", "neutral"],
      ["很遗憾，暂不匹配。", "rejection"],
      ["您好，我不在线，稍后自动回复。", "auto_reply"],
      ["我们再研究一下。", "unknown"],
    ] as const;
    const results = [];
    for (const [content, expected] of cases) {
      const result = await llm.classifyReply(content);
      expect(result.category).toBe(expected);
      results.push(result);
    }
    const notified = results.filter((result) => ["positive", "neutral", "unknown"].includes(result.category));
    expect(notified).toHaveLength(3);
    expect(notified.some((result) => result.category === "rejection" || result.category === "auto_reply")).toBe(false);
  });
});
