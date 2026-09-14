import type { ExtensionRequest, ExtensionResponse } from "./lib/messages";

const SERVER_URL = "http://127.0.0.1:4310";

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("未找到当前标签页");
  return tab;
}

async function ensureContentScript(tabId: number) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "CHECK_PLATFORM" });
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
  }
}

async function sendToActiveTab<T>(request: ExtensionRequest): Promise<T> {
  const tab = await activeTab();
  if (!tab.id) throw new Error("未找到当前标签页");
  await ensureContentScript(tab.id);
  const response = await chrome.tabs.sendMessage(tab.id, request) as ExtensionResponse<T>;
  if (!response?.ok) throw new Error(response?.error ?? "页面操作失败");
  return response.data as T;
}

async function configureReplyAlarm(enabled: boolean, minutes: number) {
  await chrome.storage.local.set({ replyAutomationEnabled: enabled, replyCheckMinutes: Math.max(1, minutes) });
  await chrome.alarms.clear("offerpilot-reply-check");
  if (enabled) await chrome.alarms.create("offerpilot-reply-check", { periodInMinutes: Math.max(1, minutes) });
  return { enabled, minutes: Math.max(1, minutes) };
}

chrome.runtime.onMessage.addListener((request: ExtensionRequest, _sender, sendResponse: (response: ExtensionResponse) => void) => {
  void (async () => {
    switch (request.type) {
      case "CHECK_PLATFORM": return sendToActiveTab(request);
      case "SCAN_ACTIVE_JOBS": return sendToActiveTab(request);
      case "GREET_VISIBLE_JOBS": return sendToActiveTab(request);
      case "SCAN_VISIBLE_REPLIES": return sendToActiveTab(request);
      case "EXTRACT_ENTERPRISE_JD": return sendToActiveTab(request);
      case "SCAN_FORM": return sendToActiveTab(request);
      case "FILL_FORM": return sendToActiveTab(request);
      case "CONFIGURE_REPLY_ALARM": return configureReplyAlarm(request.enabled, request.minutes);
      default: throw new Error("不支持的操作");
    }
  })().then((data) => sendResponse({ ok: true, data })).catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});
void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== "offerpilot-reply-check") return;
  void (async () => {
    const state = await chrome.storage.local.get({ replyAutomationEnabled: false });
    if (!state.replyAutomationEnabled) return;
    const tab = await activeTab();
    if (!tab.id || !tab.url?.includes("zhipin.com")) return;
    await ensureContentScript(tab.id);
    const scan = await sendToActiveTab<{ replies: unknown[]; warnings: string[] }>({ type: "SCAN_VISIBLE_REPLIES" });
    if (!scan.replies.length) return;
    await fetch(`${SERVER_URL}/api/replies/check`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rawReplies: scan.replies }) });
  })().catch(() => undefined);
});
