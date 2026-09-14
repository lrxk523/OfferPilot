import type { Job, MatchResult, ResumeFact, UserIntent } from "@offerpilot/shared";

const normalize = (value: string) => value.toLowerCase().replace(/[\s\-_/]/g, "");

export function scoreJobMatch(job: Job, intent: UserIntent, facts: ResumeFact[], now = new Date()): MatchResult {
  const corpus = normalize(`${job.title}${job.description}${job.requirements.join("")}`);
  const matchedRequirements: string[] = [];
  const missingRequirements: string[] = [];
  const matchedFactIds = new Set<string>();
  const risks: string[] = [];
  let score = 0;

  if (intent.excludedCompanies.some((name) => normalize(job.company).includes(normalize(name)))) {
    return {
      jobId: job.id,
      score: 0,
      matchedRequirements: [],
      missingRequirements: job.requirements,
      matchedFactIds: [],
      risks: ["命中用户排除公司"],
      explanation: "该岗位属于用户明确排除的公司，不进入投递队列。",
      createdAt: now.toISOString(),
    };
  }

  const roleMatch = intent.targetRoles.some((role) => job.title.includes(role) || role.includes(job.title));
  if (roleMatch) { score += 40; matchedRequirements.push(`岗位方向匹配：${job.title}`); }
  else risks.push("岗位方向与目标角色存在差异");

  if (intent.targetCities.includes(job.city)) { score += 20; matchedRequirements.push(`目标城市：${job.city}`); }
  else risks.push(`城市 ${job.city} 不在当前意向中`);

  const skillFacts = facts.filter((fact) => fact.type === "skill" || fact.type === "project" || fact.type === "internship");
  for (const fact of skillFacts) {
    const keywords = `${fact.title} ${fact.description}`.toLowerCase().match(/[a-z][a-z0-9.+#-]{1,}|[\u4e00-\u9fff]{2,8}/g)?.map(normalize).filter((value) => value.length >= 2) ?? [];
    const hitCount = keywords.filter((keyword) => corpus.includes(keyword)).length;
    if (hitCount > 0) {
      matchedFactIds.add(fact.id);
      score += fact.type === "skill" ? Math.min(24, 6 + hitCount * 4) : 5;
    }
  }

  for (const requirement of job.requirements) {
    const requirementKeywords = requirement.split(/[\s,，、;；]+/).map(normalize).filter((value) => value.length >= 2);
    const supported = skillFacts.some((fact) => {
      const factText = normalize(`${fact.title}${fact.description}`);
      return requirementKeywords.some((keyword) => factText.includes(keyword) || keyword.includes(normalize(fact.title)));
    });
    if (supported) matchedRequirements.push(requirement);
    else missingRequirements.push(requirement);
  }

  score = Math.max(0, Math.min(100, score));
  if (matchedFactIds.size === 0) risks.push("没有找到可引用的事实 ID，请补充简历证据");
  if (score < 60) risks.push("匹配分偏低，建议人工复核");
  return {
    jobId: job.id,
    score,
    matchedRequirements: [...new Set(matchedRequirements)].slice(0, 8),
    missingRequirements: [...new Set(missingRequirements)].slice(0, 8),
    matchedFactIds: [...matchedFactIds],
    risks,
    explanation: `匹配分 ${score}：${roleMatch ? "目标岗位方向命中" : "岗位方向偏差"}，${intent.targetCities.includes(job.city) ? "城市符合" : "城市需复核"}，引用 ${matchedFactIds.size} 条个人事实。`,
    createdAt: now.toISOString(),
  };
}


