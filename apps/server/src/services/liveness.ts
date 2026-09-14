import type { Job, LivenessResult, LivenessStatus } from "@offerpilot/shared";
import { SCORING_CONFIG } from "../config";

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
const daysSince = (value: string, now: Date) => {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return null;
  return Math.max(0, (now.getTime() - time) / 86_400_000);
};

function freshnessScore(job: Job, now: Date): number | null {
  const days = daysSince(job.lastRefreshedAt || job.publishedAt, now);
  if (days === null) return null;
  if (days <= 2) return 100;
  if (days <= 7) return 80;
  if (days <= 30) return 50;
  return 20;
}

function recencyScore(value: string, now: Date): number | null {
  const days = daysSince(value, now);
  if (days === null) return null;
  if (days <= 1) return 100;
  if (days <= 3) return 85;
  if (days <= 7) return 65;
  if (days <= 30) return 35;
  return 15;
}

export function scoreJobSignals(job: Job, now = new Date()): { score: number; signals: number; reasons: string[]; evidence: string[] } {
  const reasons: string[] = [];
  const evidence: string[] = [];
  const parts: Array<{ key: keyof typeof SCORING_CONFIG.jobWeights; score: number | null; label: string }> = [
    { key: "freshness", score: freshnessScore(job, now), label: "岗位刷新时间" },
    { key: "platformStatus", score: job.platformStatus === "open" ? 100 : job.platformStatus === "closed" ? 0 : null, label: "平台状态" },
    { key: "listingExists", score: typeof job.rawSignals.listingExists === "boolean" ? (job.rawSignals.listingExists ? 100 : 0) : null, label: "职位列表可见性" },
    { key: "postingChange", score: job.rawSignals.descriptionChanged ? 100 : job.rawSignals.recruitmentCountChanged ? 85 : job.rawSignals.repostCount === undefined ? null : job.rawSignals.repostCount > 0 ? 70 : 50, label: "岗位信息变化" },
    { key: "applicationStatus", score: job.rawSignals.resumeViewed || job.rawSignals.applicationStatusChanged ? 100 : job.rawSignals.listingExists === undefined ? null : 50, label: "投递反馈信号" },
  ];
  let total = 0;
  let usedWeight = 0;
  for (const part of parts) {
    if (part.score === null) continue;
    const weight = SCORING_CONFIG.jobWeights[part.key];
    total += part.score * weight;
    usedWeight += weight;
    evidence.push(`${part.label}: ${part.score}`);
    if (part.score >= 80) reasons.push(`${part.label}积极`);
    if (part.score <= 20) reasons.push(`${part.label}偏弱`);
  }
  return { score: clamp(usedWeight ? total / usedWeight : 0), signals: parts.filter((part) => part.score !== null).length, reasons, evidence };
}

export function scoreHrSignals(job: Job, now = new Date()): { score: number; signals: number; reasons: string[]; evidence: string[] } {
  const hr = job.hr;
  const reasons: string[] = [];
  const evidence: string[] = [];
  const lastActive = recencyScore(hr.lastActiveAt, now);
  const lastReply = recencyScore(hr.lastReplyAt, now);
  const average = hr.averageReplyMinutes === null ? null : hr.averageReplyMinutes <= 60 ? 100 : hr.averageReplyMinutes <= 240 ? 75 : hr.averageReplyMinutes <= 1440 ? 50 : 20;
  const parts: Array<{ key: keyof typeof SCORING_CONFIG.hrWeights; score: number | null; label: string }> = [
    { key: "lastActiveAt", score: lastActive, label: "HR最近活跃" },
    { key: "lastReplyAt", score: lastReply, label: "HR最近回复" },
    { key: "replyRate", score: hr.replyRate === null ? null : hr.replyRate * 100, label: "历史回复率" },
    { key: "averageReplyMinutes", score: average, label: "平均回复速度" },
    { key: "recentActivitySignals", score: hr.recentActivitySignals.length ? 90 : null, label: "近期活跃信号" },
  ];
  let total = 0;
  let usedWeight = 0;
  for (const part of parts) {
    if (part.score === null) continue;
    const weight = SCORING_CONFIG.hrWeights[part.key];
    total += part.score * weight;
    usedWeight += weight;
    evidence.push(`${part.label}: ${Math.round(part.score)}`);
    if (part.score >= 80) reasons.push(`${part.label}积极`);
    if (part.score <= 20) reasons.push(`${part.label}偏弱`);
  }
  return { score: clamp(usedWeight ? total / usedWeight : 0), signals: parts.filter((part) => part.score !== null).length, reasons, evidence };
}

export function computeLiveness(job: Job, hrId: string, now = new Date()): LivenessResult {
  const jobResult = scoreJobSignals(job, now);
  const hrResult = scoreHrSignals(job, now);
  const totalSignals = jobResult.signals + hrResult.signals;
  const livenessScore = clamp(jobResult.score * SCORING_CONFIG.livenessWeights.job + hrResult.score * SCORING_CONFIG.livenessWeights.hr);
  let status: LivenessStatus;
  if (totalSignals < SCORING_CONFIG.minimumValidSignals) status = "unknown";
  else if (job.platformStatus === "closed" || !job.rawSignals.listingExists) status = "closed";
  else if (livenessScore >= SCORING_CONFIG.statusThresholds.active) status = "active";
  else if (livenessScore >= SCORING_CONFIG.statusThresholds.likelyActive) status = "likely_active";
  else if (livenessScore >= SCORING_CONFIG.statusThresholds.suspectedInactive) status = "suspected_inactive";
  else status = "suspected_inactive";
  return {
    jobId: job.id,
    hrId,
    livenessScore,
    jobActivityScore: jobResult.score,
    hrActivityScore: hrResult.score,
    status,
    reasons: [...new Set([...jobResult.reasons, ...hrResult.reasons])].slice(0, 8),
    evidence: [...jobResult.evidence, ...hrResult.evidence],
    confidence: Math.min(1, Number((totalSignals / 10).toFixed(2))),
    lastVerifiedAt: now.toISOString(),
  };
}
