import type { RawJob } from "@offerpilot/shared";

const roles = [
  { title: "前端开发工程师", skills: ["TypeScript", "React", "Vue", "JavaScript", "CSS"] },
  { title: "Web前端开发", skills: ["JavaScript", "HTML", "CSS", "React"] },
  { title: "全栈开发工程师", skills: ["TypeScript", "Node.js", "React", "SQL"] },
  { title: "前端实习生", skills: ["JavaScript", "Vue", "Git"] },
  { title: "Node.js开发工程师", skills: ["Node.js", "TypeScript", "Fastify", "SQL"] },
  { title: "数据产品经理", skills: ["SQL", "沟通", "项目复盘"] },
] as const;

const companies = [
  ["星河科技", "互联网"], ["云帆软件", "企业服务"], ["微光智能", "人工智能"],
  ["海岳网络", "电商"], ["青木数据", "数据服务"], ["长桥教育", "在线教育"],
  ["极昼互动", "内容社区"], ["远峰云", "云计算"], ["拾光旅行", "本地生活"],
  ["启明金融科技", "金融科技"], ["北辰网络", "游戏"], ["知行工具", "效率工具"],
] as const;
const cities = ["上海", "北京", "杭州", "深圳", "南京", "成都"] as const;

export function createMockJobs(): RawJob[] {
  const jobs = Array.from({ length: 24 }, (_, index) => {
    const role = roles[index % roles.length]!;
    const company = companies[index % companies.length]!;
    const city = cities[index % cities.length]!;
    const isOld = index % 7 === 0;
    const isClosed = index === 23;
    const day = String((index % 10) + 1).padStart(2, "0");
    const hrActiveDay = String(Math.min(14, (index % 6) + 1)).padStart(2, "0");
    return {
      platform: "mock" as const,
      externalId: `boss-${String(index + 1).padStart(3, "0")}`,
      company: company[0],
      title: role.title,
      city,
      description: `${company[0]}正在招聘${role.title}。你将参与核心业务研发，与产品、设计和后端协作，持续改善用户体验。团队重视工程质量、清晰沟通与可验证的结果。本次招聘需求编号：${index + 1}。`,
      requirements: [
        `熟悉 ${role.skills[0]}`,
        `了解 ${role.skills[1]}`,
        index % 3 === 0 ? "有高质量项目经历" : "具备良好的学习能力",
        index % 2 === 0 ? "本科及以上学历" : "可尽快到岗",
      ],
      salary: index % 4 === 0 ? "15-25K" : index % 4 === 1 ? "12-20K" : "10-18K",
      publishedAt: `2026-09-${day}T09:00:00.000Z`,
      lastRefreshedAt: `2026-09-${isOld ? "01" : day}T10:00:00.000Z`,
      platformStatus: isClosed ? ("closed" as const) : ("open" as const),
      sourceUrl: `https://www.zhipin.com/job_detail/mock-${index + 1}.html`,
      rawSignals: {
        listingExists: !isClosed,
        repostCount: index % 4,
        recruitmentCountChanged: index % 5 === 0,
        descriptionChanged: index % 6 === 0,
        resumeViewed: index % 4 === 0,
        applicationStatusChanged: index % 3 === 0,
      },
      hr: {
        externalId: `hr-${(index % 12) + 1}`,
        nameOrAlias: `招聘负责人${(index % 12) + 1}`,
        lastActiveAt: `2026-09-${hrActiveDay}T08:30:00.000Z`,
        lastReplyAt: index % 5 === 0 ? "" : `2026-09-${String((index % 8) + 1).padStart(2, "0")}T08:00:00.000Z`,
        replyRate: index % 5 === 0 ? null : Math.max(0.35, 0.9 - index * 0.02),
        averageReplyMinutes: index % 5 === 0 ? null : 30 + index * 12,
        recentActivitySignals: index % 3 === 0 ? ["今日活跃", "查看过候选人"] : ["本周活跃"],
        accountType: index % 6 === 0 ? "recruiter" : "manager",
        signalConfidence: 0.9,
      },
    };
  });

  jobs[20] = structuredClone(jobs[0]!);
  jobs[21] = { ...structuredClone(jobs[1]!), externalId: "boss-022" };
  return jobs;
}

export const createMockReplies = () => [
  { externalId: "reply-001", jobExternalId: "boss-001", content: "你好，方便发一下简历吗？", repliedAt: "2026-09-14T02:00:00.000Z" },
  { externalId: "reply-002", jobExternalId: "boss-002", content: "感谢关注，请补充可到岗时间。", repliedAt: "2026-09-14T02:10:00.000Z" },
  { externalId: "reply-003", jobExternalId: "boss-003", content: "很遗憾，该岗位暂不匹配。", repliedAt: "2026-09-14T02:20:00.000Z" },
  { externalId: "reply-004", jobExternalId: "boss-004", content: "您好，我目前不在线，稍后回复。", repliedAt: "2026-09-14T02:30:00.000Z" },
  { externalId: "reply-005", jobExternalId: "boss-005", content: "收到。", repliedAt: "2026-09-14T02:40:00.000Z" },
  { externalId: "reply-006", jobExternalId: "boss-006", content: "下周二下午可以电话沟通吗？", repliedAt: "2026-09-14T02:50:00.000Z" },
];

