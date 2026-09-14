import { loadConfig } from "../src/config";
import { MemoryRepository } from "../src/repository";
import { MockPlatformAdapter } from "../src/adapters/mock-platform";
import { OfferPilotService } from "../src/services/offer-pilot";

export const SAMPLE_RESUME = `张同学
手机：13800138000
邮箱：zhang@example.com
求职意向：前端开发工程师
- 教育：上海理工大学 计算机科学与技术 2022-2026 本科
- 技能：熟悉 TypeScript、React、Vue、JavaScript、CSS 和 Git
- 项目：校园岗位推荐平台，负责 React 前端、Fastify API 与 SQLite 数据模型
- 实习：某互联网公司前端实习生，参与企业后台页面开发与性能优化
- 证书：CET-6`;

export async function createTestContext() {
  const config = loadConfig({ llmMode: "mock", defaultDailyGreetingLimit: 20, dataFile: ":memory:" });
  const repository = new MemoryRepository();
  const adapter = new MockPlatformAdapter();
  const service = new OfferPilotService(repository, config, adapter);
  await service.setIntent({
    targetRoles: ["前端开发工程师", "Web前端"],
    targetCities: ["上海", "北京", "杭州", "深圳"],
    targetIndustries: ["互联网", "企业服务"],
    jobTypes: ["校招", "实习"],
    salaryRange: { min: 10, max: 25 },
    graduationYear: 2027,
    excludedCompanies: [],
    dailyGreetingLimit: 20,
  });
  await service.importResume(SAMPLE_RESUME);
  return { config, repository, adapter, service };
}
