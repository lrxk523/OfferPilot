import type { FormField, FormMapping, RawJob, RawReply } from "@offerpilot/shared";
import type { BrowserResult, EnterpriseExtract, ExtensionRequest, ExtensionResponse, FormScanResult, JobScanPage, ReplyScanPage } from "./lib/messages";
import { bossSiteProfile, getEnterpriseProfile } from "./lib/site-profiles";

declare global {
  interface Window { __offerPilotContentLoaded?: boolean }
}

if (!window.__offerPilotContentLoaded) {
  window.__offerPilotContentLoaded = true;
  chrome.runtime.onMessage.addListener((request: ExtensionRequest, _sender, sendResponse: (response: ExtensionResponse) => void) => {
    void handleRequest(request).then((data) => sendResponse({ ok: true, data })).catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    return true;
  });
}

const text = (root: ParentNode, selector: string) => {
  const element = root.querySelector<HTMLElement>(selector);
  return element?.innerText?.trim() ?? "";
};

const isVisible = (element: Element) => {
  const html = element as HTMLElement;
  const rect = html.getBoundingClientRect();
  const style = getComputedStyle(html);
  return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
};

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function hashText(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function captchaPresent() {
  const candidates = ["iframe[src*='captcha']", "[class*='captcha']", "[id*='captcha']", "[class*='verify']"];
  return candidates.some((selector) => Array.from(document.querySelectorAll(selector)).some(isVisible));
}

function assertVisibleUserPage() {
  if (document.visibilityState !== "visible") throw new Error("页面当前不可见。OfferPilot 只操作用户正在查看的页面。");
  if (captchaPresent()) throw new Error("检测到验证码或安全验证，已停止自动化，请手动完成。");
}

function externalIdFromLink(link: HTMLAnchorElement, fallback: string) {
  const match = link.href.match(/job_detail\/([^.?/]+)/) ?? link.href.match(/\/job\/([^.?/]+)/);
  return match?.[1] ?? hashText(fallback);
}

async function scanBossJobs(): Promise<JobScanPage> {
  assertVisibleUserPage();
  if (!location.hostname.includes("zhipin.com")) throw new Error("当前页面不是 BOSS 直聘");
  const warnings: string[] = [];
  const cards = Array.from(document.querySelectorAll<HTMLElement>(bossSiteProfile.jobCard)).filter(isVisible);
  const seen = new Set<string>();
  const jobs: RawJob[] = [];
  for (const card of cards) {
    const link = card.querySelector<HTMLAnchorElement>(bossSiteProfile.link);
    const company = text(card, bossSiteProfile.company) || "未知公司";
    const title = text(card, bossSiteProfile.title);
    if (!link || !title) continue;
    const sourceUrl = new URL(link.getAttribute("href") ?? link.href, location.href).toString();
    const externalId = externalIdFromLink(link, `${company}:${title}`);
    if (seen.has(externalId)) continue;
    seen.add(externalId);
    const description = text(card, bossSiteProfile.description) || `${company} ${title}`;
    jobs.push({
      platform: "boss", externalId, company, title,
      city: text(card, bossSiteProfile.city) || "未知",
      description,
      requirements: description.split(/[。；;\n]/).map((line) => line.trim()).filter((line) => line.length >= 4).slice(0, 8),
      salary: text(card, bossSiteProfile.salary) || "面议",
      publishedAt: "", lastRefreshedAt: new Date().toISOString(), platformStatus: "open", sourceUrl,
      rawSignals: { listingExists: true },
      hr: { externalId: `visible-${hashText(company)}`, nameOrAlias: "页面未显示", lastActiveAt: "", lastReplyAt: "", replyRate: null, averageReplyMinutes: null, recentActivitySignals: [], accountType: "unknown", signalConfidence: 0.2 },
    });
    if (jobs.length >= 30) break;
  }
  if (!jobs.length) warnings.push("当前可见页面未识别到岗位卡片。请确认已登录、搜索页正常显示，并停留在岗位列表。");
  warnings.push("只读取当前可见列表；未跳页、未请求平台私有接口。");
  return { jobs, pagesScanned: 1, warnings };
}

async function greetVisibleJobs(jobs: Array<{ id: string; externalId: string; company: string; title: string }>): Promise<BrowserResult[]> {
  assertVisibleUserPage();
  if (!location.hostname.includes("zhipin.com")) throw new Error("批量打招呼仅支持当前可见的 BOSS 直聘页面");
  const results: BrowserResult[] = [];
  for (const job of jobs) {
    const cards = Array.from(document.querySelectorAll<HTMLElement>(bossSiteProfile.jobCard)).filter(isVisible);
    const card = cards.find((candidate) => candidate.innerText.includes(job.title) && candidate.innerText.includes(job.company));
    const button = card?.querySelector<HTMLButtonElement | HTMLAnchorElement>(bossSiteProfile.greetButton);
    if (!card || !button) {
      results.push({ jobId: job.id, success: false, reason: "当前可见页面未找到对应岗位或打招呼按钮" });
      continue;
    }
    const label = button.textContent?.trim() ?? "";
    if (/继续沟通|已打招呼|已沟通|查看进度/.test(label)) {
      results.push({ jobId: job.id, success: false, reason: "平台显示该岗位已联系，未重复操作", evidence: label });
      continue;
    }
    button.click();
    await wait(1000);
    const afterLabel = button.textContent?.trim() ?? "";
    const changed = afterLabel !== label || button.hasAttribute("disabled") || /继续沟通|已打招呼/.test(afterLabel);
    results.push({ jobId: job.id, success: changed, reason: changed ? "已点击用户预设话术对应的平台按钮" : "点击后未观察到明确状态变化，请人工复核", evidence: `${label} -> ${afterLabel}` });
  }
  return results;
}

async function scanVisibleReplies(): Promise<ReplyScanPage> {
  assertVisibleUserPage();
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(".message-item, .chat-message, [class*='message-item'], [class*='chat-message']")).filter(isVisible);
  const replies: RawReply[] = [];
  const warnings: string[] = [];
  for (const node of nodes.slice(0, 20)) {
    const content = node.innerText.trim();
    if (!content || content.length > 1000) continue;
    const conversation = node.closest<HTMLElement>("[data-conversation-id], [data-job-id]");
    const jobExternalId = conversation?.dataset.jobId ?? conversation?.dataset.conversationId ?? "";
    if (!jobExternalId) continue;
    replies.push({ externalId: `visible-${hashText(`${jobExternalId}:${content}`)}`, jobExternalId, content, repliedAt: new Date().toISOString() });
  }
  if (!replies.length) warnings.push("当前可见页面未识别到可安全关联的回复。请打开对应会话后重试，OfferPilot 不猜关联关系。");
  return { replies, warnings };
}

async function extractEnterpriseJd(): Promise<EnterpriseExtract> {
  assertVisibleUserPage();
  const profile = getEnterpriseProfile(new URL(location.href));
  const title = text(document, profile.title);
  const company = text(document, profile.company) || new URL(location.href).hostname;
  const description = text(document, profile.description);
  if (!title || description.length < 20) throw new Error("当前页面没有识别到完整 JD，已降级为人工复制");
  return { title, company, description, sourceUrl: location.href };
}

function labelFor(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) {
  const explicit = element.labels?.[0]?.innerText ?? "";
  const wrapping = element.closest("label")?.innerText ?? "";
  return (explicit || wrapping || element.getAttribute("aria-label") || element.getAttribute("placeholder") || element.name || "").trim().replace(/\s+/g, " ").slice(0, 120);
}

async function scanForm(): Promise<FormScanResult> {
  assertVisibleUserPage();
  const elements = Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input:not([type='hidden']):not([type='submit']):not([type='button']), textarea, select")).filter(isVisible);
  const fields: FormField[] = elements.slice(0, 80).map((element, index) => {
    const id = `op-field-${index}-${hashText(`${element.name}:${labelFor(element)}`)}`;
    element.dataset.offerpilotId = id;
    const type = element instanceof HTMLSelectElement ? "select" : element.type || element.tagName.toLowerCase();
    return {
      id,
      label: labelFor(element),
      name: element.name ?? "",
      placeholder: element.getAttribute("placeholder") ?? "",
      ariaLabel: element.getAttribute("aria-label") ?? "",
      type,
      required: element.required,
      options: element instanceof HTMLSelectElement ? Array.from(element.options).map((option) => option.text.trim()).filter(Boolean) : [],
    };
  }).filter((field) => field.label || field.name || field.placeholder);
  return { pageUrl: location.href, fields };
}

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (setter) setter.call(element, value); else element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

async function fillForm(mappings: FormMapping[]) {
  assertVisibleUserPage();
  const autoFilled: string[] = [];
  const highlighted: string[] = [];
  const skipped: string[] = [];
  for (const mapping of mappings) {
    const element = document.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[data-offerpilot-id="${mapping.fieldId}"]`);
    if (!element) { skipped.push(mapping.fieldId); continue; }
    if (mapping.confidence < 0.7 || mapping.requiresManualAction || ["file", "checkbox", "radio"].includes(element.type)) {
      element.style.outline = "3px solid #f59e0b";
      element.style.outlineOffset = "2px";
      element.title = "OfferPilot：该字段置信度低或需人工处理，请核对";
      highlighted.push(mapping.fieldId);
      continue;
    }
    if (element instanceof HTMLSelectElement) {
      const option = Array.from(element.options).find((candidate) => candidate.text.includes(mapping.value) || candidate.value === mapping.value);
      if (option) element.value = option.value; else { skipped.push(mapping.fieldId); continue; }
      element.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      setNativeValue(element, mapping.value);
    }
    element.style.outline = "2px solid #22c55e";
    autoFilled.push(mapping.fieldId);
  }
  return { autoFilled, highlighted, skipped, autoSubmit: false as const, message: "已完成高置信度填充。OfferPilot 不点击提交按钮，请人工检查并提交。" };
}

async function checkPlatform() {
  assertVisibleUserPage();
  const isBoss = location.hostname.includes("zhipin.com");
  return { loggedIn: isBoss && !captchaPresent(), page: location.href, warning: isBoss ? "" : "当前不是 BOSS 直聘页面" };
}

async function handleRequest(request: ExtensionRequest): Promise<unknown> {
  switch (request.type) {
    case "CHECK_PLATFORM": return checkPlatform();
    case "SCAN_ACTIVE_JOBS": return scanBossJobs();
    case "GREET_VISIBLE_JOBS": return greetVisibleJobs(request.jobs);
    case "SCAN_VISIBLE_REPLIES": return scanVisibleReplies();
    case "EXTRACT_ENTERPRISE_JD": return extractEnterpriseJd();
    case "SCAN_FORM": return scanForm();
    case "FILL_FORM": return fillForm(request.mappings);
    default: throw new Error("不支持的页面操作");
  }
}

