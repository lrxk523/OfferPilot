import { describe, expect, it } from "vitest";
import { createTestContext } from "./helpers";

describe("岗位标准化、去重、活性与匹配评分", () => {
  it("扫描 20+ Fixture，完成去重且重复扫描不新增岗位", async () => {
    const { service, repository } = await createTestContext();
    const first = await service.scanJobs();
    expect(first.scanned).toBe(24);
    expect(first.unique).toBeGreaterThanOrEqual(20);
    expect(first.unique).toBeLessThan(24);
    expect(first.matches.every((match) => match.score >= 0 && match.score <= 100)).toBe(true);
    expect(first.matches.some((match) => match.matchedFactIds.length > 0)).toBe(true);

    const before = (await repository.read()).jobs.length;
    await service.scanJobs();
    const after = (await repository.read()).jobs.length;
    expect(after).toBe(before);
    expect((await service.listJobs("pending")).length).toBeGreaterThan(0);
    const closed = (await service.listJobs("excluded")).some((item) => item.liveness.status === "closed");
    expect(closed).toBe(true);
  });
});


