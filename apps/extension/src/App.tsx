import { useEffect, useMemo, useState, type ReactNode } from "react";
import type {
  ActionLog, Application, FormDetection, FormField, Job, Referral, Reply, ResumeRevisionDraft,
  ResumeVersion, UserIntent,
} from "@offerpilot/shared";
import { api, pageAction, type AppState, type BrowserResult, type EnterpriseExtract, type FormScanResult, type JobInboxItem, type JobScanPage, type ReplyScanPage } from "./lib/api";

type Tab = "init" | "inbox" | "replies" | "resume" | "forms" | "applications" | "settings";
const tabs: Array<{ id: Tab; label: string; icon: string }> = [
  { id: "init", label: "初始化", icon: "◎" },
  { id: "inbox", label: "岗位收件箱", icon: "▦" },
  { id: "replies", label: "回复中心", icon: "◌" },
  { id: "resume", label: "简历工作台", icon: "✎" },
  { id: "forms", label: "网申助手", icon: "⌁" },
  { id: "applications", label: "投递跟踪", icon: "↗" },
  { id: "settings", label: "设置与审计", icon: "⚙" },
];
const viewNames = { pending: "待确认", observe: "观察区", applied: "已投递", excluded: "已排除" } as const;
const statusNames: Record<string, string> = { active: "活跃", likely_active: "可能活跃", suspected_inactive: "疑似失活", closed: "已关闭", unknown: "信号不足" };
const replyNames: Record<string, string> = { positive: "积极", neutral: "中性", rejection: "拒绝", auto_reply: "自动回复", unknown: "不确定" };
const splitList = (value: string) => value.split(/[,，\n]/).map((item) => item.trim()).filter(Boolean);

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>;
}

function Empty({ title, detail }: { title: string; detail: string }) {
  return <div className="empty"><strong>{title}</strong><span>{detail}</span></div>;
}

function App() {
  const [tab, setTab] = useState<Tab>("init");
  const [state, setState] = useState<AppState | null>(null);
  const [metrics, setMetrics] = useState({ scannedJobs: 0, deduplicatedJobs: 0, activeJobs: 0, pendingConfirmation: 0, greetingsSent: 0, repliesNeedingAttention: 0, applications: 0 });
  const [inbox, setInbox] = useState<JobInboxItem[]>([]);
  const [replyView, setReplyView] = useState<{ notifications: Reply[]; rejectionSummary: { count: number }; all: Reply[] }>({ notifications: [], rejectionSummary: { count: 0 }, all: [] });
  const [draft, setDraft] = useState<ResumeRevisionDraft | null>(null);
  const [versions, setVersions] = useState<ResumeVersion[]>([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error" | "info"; text: string } | null>(null);

  const refresh = async () => {
    try {
      const [nextState, nextMetrics, nextInbox, nextReplies] = await Promise.all([api.state(), api.metrics(), api.jobs(), api.replies()]);
      setState(nextState);
      setMetrics(nextMetrics);
      setInbox(nextInbox);
      setReplyView(nextReplies);
      setVersions(nextState.resumeVersions);
      setMessage((current) => current?.kind === "error" ? null : current);
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : String(error) });
    }
  };

  useEffect(() => { void refresh(); }, []);

  const run = async (name: string, action: () => Promise<void>, success?: string) => {
    setBusy(name);
    setMessage({ kind: "info", text: "正在执行本地安全流程…" });
    try {
      await action();
      if (success) setMessage({ kind: "ok", text: success });
      else setMessage({ kind: "ok", text: "操作完成" });
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand"><div className="logo">OP</div><div><strong>OfferPilot</strong><span>求职决策与执行 Agent</span></div></div>
        <div className="server-status"><i className={state ? "online" : ""} />{state ? "本地服务已连接" : "等待本地服务"}</div>
      </header>
      <div className="app-body">
        <nav className="sidebar">
          {tabs.map((item) => <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}><span>{item.icon}</span>{item.label}</button>)}
          <div className="privacy-note"><b>本地优先</b><p>账号、简历、聊天和日志默认只保存在你的电脑上。</p></div>
        </nav>
        <main className="main">
          {message && <div className={`banner ${message.kind}`}><span>{message.text}</span><button onClick={() => setMessage(null)}>×</button></div>}
          {tab === "init" && <InitPage state={state} busy={busy} refresh={refresh} run={run} />}
          {tab === "inbox" && <InboxPage items={inbox} metrics={metrics} busy={busy} refresh={refresh} run={run} />}
          {tab === "replies" && <RepliesPage view={replyView} busy={busy} refresh={refresh} run={run} />}
          {tab === "resume" && <ResumePage state={state} jobs={state?.jobs ?? []} draft={draft} setDraft={setDraft} versions={versions} busy={busy} refresh={refresh} run={run} />}
          {tab === "forms" && <FormsPage state={state} metrics={metrics} busy={busy} refresh={refresh} run={run} setTab={setTab} />}
          {tab === "applications" && <ApplicationsPage applications={state?.applications ?? []} jobs={state?.jobs ?? []} referrals={state?.referrals ?? []} busy={busy} refresh={refresh} run={run} />}
          {tab === "settings" && <SettingsPage state={state} busy={busy} refresh={refresh} run={run} />}
        </main>
      </div>
    </div>
  );
}

interface RunFn { (name: string, action: () => Promise<void>, success?: string): Promise<void> }

function InitPage({ state, busy, refresh, run }: { state: AppState | null; busy: string; refresh: () => Promise<void>; run: RunFn }) {
  const intent = state?.intent;
  const [resumeText, setResumeText] = useState("");
  const [roles, setRoles] = useState("前端开发工程师, Web前端");
  const [cities, setCities] = useState("上海, 北京, 杭州");
  const [industries, setIndustries] = useState("互联网, 企业服务");
  const [excluded, setExcluded] = useState("");
  const [limit, setLimit] = useState(10);
  const [check, setCheck] = useState("");
  const [llmMode, setLlmMode] = useState<"mock" | "openai">("mock");
  const [llmBaseUrl, setLlmBaseUrl] = useState("https://api.openai.com/v1");
  const [llmModel, setLlmModel] = useState("gpt-4o-mini");
  const [llmApiKey, setLlmApiKey] = useState("");
  const [llmStatus, setLlmStatus] = useState("默认使用离线规则引擎");

  useEffect(() => {
    if (!intent) return;
    setRoles(intent.targetRoles.join(", ")); setCities(intent.targetCities.join(", ")); setIndustries(intent.targetIndustries.join(", "));
    setExcluded(intent.excludedCompanies.join(", ")); setLimit(intent.dailyGreetingLimit);
  }, [intent]);

  useEffect(() => {
    void api.config().then((config) => {
      setLlmMode(config.llmMode === "openai" ? "openai" : "mock");
      setLlmBaseUrl(config.baseUrl || "https://api.openai.com/v1");
      if (config.model !== "rule-based-mock") setLlmModel(config.model);
      setLlmStatus(`${config.llmMode === "openai" ? "OpenAI-compatible" : "Mock"} · ${config.model}`);
    }).catch(() => undefined);
  }, []);

  const sample = `张同学\n手机：13800138000\n邮箱：zhang@example.com\n求职意向：前端开发工程师\n- 教育：上海理工大学 计算机科学与技术 2022-2026 本科\n- 技能：熟悉 TypeScript、React、Vue、JavaScript、CSS 和 Git\n- 项目：校园岗位推荐平台，负责 React 前端、Fastify API 与 SQLite 数据模型\n- 实习：某互联网公司前端实习生，参与企业后台页面开发与性能优化\n- 证书：CET-6`;

  return <div className="page">
    <div className="page-title"><div><span>01 / SETUP</span><h1>初始化你的求职驾驶舱</h1><p>先建立真实事实库和明确意向，后续每次判断都能追溯。</p></div><div className="step-pill">{state?.profile ? "已建立事实库" : "待导入简历"}</div></div>
    <div className="grid two">
      <Card><div className="card-title"><div><h2>导入简历</h2><p>当前 MVP 支持文本与 Markdown，导入后每条内容保留原文证据。</p></div><span className="tag">事实约束</span></div>
        <textarea className="resume-input" value={resumeText} onChange={(event) => setResumeText(event.target.value)} placeholder="粘贴简历全文…" />
        <div className="actions"><button className="ghost" onClick={() => setResumeText(sample)}>填入演示简历</button><button disabled={busy === "resume" || resumeText.trim().length < 20} onClick={() => run("resume", async () => { await api.importResume(resumeText); await refresh(); }, "简历已导入，事实库和初始版本已生成。")}>{busy === "resume" ? "解析中…" : "导入并抽取事实"}</button></div>
        {state?.profile && <div className="fact-summary"><b>{state.profile.name}</b><span>{state.profile.headline || "未填写求职意向"}</span><em>{state.profile.facts.length} 条事实</em></div>}
      </Card>
      <Card><div className="card-title"><div><h2>求职意向</h2><p>评分、过滤与打招呼上限都基于这份配置。</p></div><span className="tag">可审计</span></div>
        <label>目标岗位<input value={roles} onChange={(e) => setRoles(e.target.value)} /></label>
        <label>目标城市<input value={cities} onChange={(e) => setCities(e.target.value)} /></label>
        <label>目标行业<input value={industries} onChange={(e) => setIndustries(e.target.value)} /></label>
        <label>排除公司<input value={excluded} onChange={(e) => setExcluded(e.target.value)} placeholder="多个公司用逗号分隔" /></label>
        <label>每日打招呼上限<input type="number" min="1" max="100" value={limit} onChange={(e) => setLimit(Number(e.target.value))} /></label>
        <button disabled={busy === "intent"} onClick={() => run("intent", async () => { await api.intent({ targetRoles: splitList(roles), targetCities: splitList(cities), targetIndustries: splitList(industries), jobTypes: ["校招", "实习"], salaryRange: { min: 10, max: 25 }, graduationYear: 2027, excludedCompanies: splitList(excluded), dailyGreetingLimit: limit }); await refresh(); }, "求职意向已保存。")}>{busy === "intent" ? "保存中…" : "保存意向"}</button>
      </Card>
    </div>
    <Card><div className="card-title"><div><h2>平台与模型检查</h2><p>真实页面操作只发生在你主动点击后，不会后台跳页或调用私有接口。</p></div></div>
      <div className="inline-checks"><div><b>当前标签页</b><span>{check || "尚未检查"}</span></div><div><b>LLM 模式</b><span>{llmStatus}</span></div><button className="ghost" onClick={() => run("check", async () => { const result = await pageAction<{ loggedIn: boolean; page: string; warning: string }>({ type: "CHECK_PLATFORM" }); setCheck(result.loggedIn ? `已登录：${new URL(result.page).hostname}` : result.warning || "请登录"); })}>检查平台登录</button></div>
      <div className="llm-grid">
        <label>模型模式<select value={llmMode} onChange={(event) => setLlmMode(event.target.value as "mock" | "openai")}><option value="mock">离线 Mock / 规则引擎</option><option value="openai">OpenAI-compatible</option></select></label>
        <label>Base URL<input value={llmBaseUrl} onChange={(event) => setLlmBaseUrl(event.target.value)} /></label>
        <label>模型<input value={llmModel} onChange={(event) => setLlmModel(event.target.value)} /></label>
        <label>API Key<input type="password" value={llmApiKey} onChange={(event) => setLlmApiKey(event.target.value)} placeholder="仅在当前本地服务进程内使用" /></label>
        <div className="actions"><button disabled={busy === "llm"} onClick={() => run("llm", async () => { const body: { mode: "mock" | "openai"; baseUrl: string; model: string; apiKey?: string } = { mode: llmMode, baseUrl: llmBaseUrl, model: llmModel }; if (llmApiKey) body.apiKey = llmApiKey; const result = await api.configureLlm(body); setLlmApiKey(""); setLlmStatus(`${result.mode === "openai" ? "OpenAI-compatible" : "Mock"} · ${result.model}`); })}>保存 LLM 配置</button><span className="privacy-inline">API Key 不写入 data 文件或 Git。</span></div>
      </div>
    </Card>
    {state?.profile && <Card><div className="card-title"><div><h2>个人事实库</h2><p>生成简历时只能引用这些 ID，未验证事实会明确标记。</p></div><span className="tag">{state.profile.facts.filter((fact) => fact.verified).length}/{state.profile.facts.length} 已验证</span></div><div className="fact-list">{state.profile.facts.map((fact) => <div className="fact" key={fact.id}><div><span className="fact-type">{fact.type}</span><b>{fact.title}</b><p>{fact.description}</p></div><button className={fact.verified ? "verified" : "ghost"} onClick={() => run(`fact-${fact.id}`, async () => { await api.updateFact(fact.id, { verified: !fact.verified }); await refresh(); })}>{fact.verified ? "已确认" : "确认事实"}</button></div>)}</div></Card>}
  </div>;
}

function InboxPage({ items, metrics, busy, refresh, run }: { items: JobInboxItem[]; metrics: AppState extends never ? never : { scannedJobs: number; deduplicatedJobs: number; activeJobs: number; pendingConfirmation: number; greetingsSent: number; repliesNeedingAttention: number; applications: number }; busy: string; refresh: () => Promise<void>; run: RunFn }) {
  const [view, setView] = useState<JobInboxItem["view"]>("pending");
  const [selected, setSelected] = useState<string[]>([]);
  const [scanWarning, setScanWarning] = useState("");
  const filtered = items.filter((item) => item.view === view);
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const selectedItems = items.filter((item) => selected.includes(item.job.id));

  return <div className="page">
    <div className="page-title"><div><span>02 / DISCOVER</span><h1>岗位收件箱</h1><p>先排除僵尸岗位与低活跃 HR，再把有限精力投给高匹配机会。</p></div><div className="metric-strip"><div><b>{metrics.scannedJobs}</b><span>扫描</span></div><div><b>{metrics.deduplicatedJobs}</b><span>去重后</span></div><div><b>{metrics.activeJobs}</b><span>活跃</span></div><div><b>{metrics.pendingConfirmation}</b><span>待确认</span></div></div></div>
    <Card className="toolbar-card"><div className="toolbar"><button disabled={busy === "scan"} onClick={() => run("scan", async () => { await api.scan(); await refresh(); }, "Mock Fixture 扫描完成：已完成标准化、去重、活性判断与匹配评分。")}>{busy === "scan" ? "扫描中…" : "扫描 20+ 岗位 Fixture"}</button><button className="ghost" disabled={busy === "scan-live"} onClick={() => run("scan-live", async () => { const result = await pageAction<JobScanPage>({ type: "SCAN_ACTIVE_JOBS" }); setScanWarning(result.warnings.join(" ")); if (result.jobs.length) { await api.scan(result.jobs, 1); await refresh(); } }, "当前可见页面扫描完成。")}>{busy === "scan-live" ? "读取中…" : "扫描当前可见 BOSS 页面"}</button><span className="selection-count">已选 {selected.length} 个</span></div>{scanWarning && <p className="inline-warning">{scanWarning}</p>}</Card>
    <div className="tabs">{(["pending", "observe", "applied", "excluded"] as const).map((item) => <button key={item} className={view === item ? "active" : ""} onClick={() => setView(item)}>{viewNames[item]} <span>{items.filter((entry) => entry.view === item).length}</span></button>)}</div>
    <div className="job-list">{filtered.map((item) => <article className={`job-card ${selected.includes(item.job.id) ? "selected" : ""}`} key={item.job.id}>
      {item.view === "pending" && <label className="check"><input type="checkbox" checked={selected.includes(item.job.id)} onChange={() => toggle(item.job.id)} /></label>}
      <div className="job-main"><div className="job-head"><div><h3>{item.job.title}</h3><p>{item.job.company} · {item.job.city} · {item.job.salary}</p></div><div className="scores"><div><b>{item.match.score}</b><span>匹配</span></div><div className={`score-${item.liveness.status}`}><b>{item.liveness.livenessScore}</b><span>{statusNames[item.liveness.status]}</span></div></div></div>
        <p className="reason">{item.match.explanation}</p><div className="chips">{item.match.matchedFactIds.length > 0 && <span>引用 {item.match.matchedFactIds.length} 条事实</span>}{item.match.missingRequirements.slice(0, 2).map((value) => <span className="warn" key={value}>缺口：{value}</span>)}{item.liveness.reasons.slice(0, 3).map((value) => <span key={value}>{value}</span>)}</div>
        <div className="job-foot"><a href={item.job.sourceUrl} target="_blank" rel="noreferrer">查看来源</a><span>{item.recommendedAction}</span></div>
      </div>
    </article>)}</div>
    {!filtered.length && <Empty title={`${viewNames[view]}暂无岗位`} detail="先运行 Mock 扫描，或切换到其他视图。" />}
    {selected.length > 0 && <div className="confirm-bar"><div><b>最终确认后才能操作</b><span>已选择 {selected.length} 个岗位，系统会跳过关闭、排除和已投递岗位。</span></div><button className="ghost" onClick={() => run("greet-mock", async () => { if (!window.confirm(`确认对 ${selected.length} 个岗位触发预设话术吗？`)) return; await api.greet(selected); setSelected([]); await refresh(); }, "批量打招呼已完成并写入审计日志。")}>Mock 确认打招呼</button><button onClick={() => run("greet-live", async () => { if (!window.confirm(`确认在当前可见 BOSS 页面操作 ${selected.length} 个岗位吗？`)) return; const jobs = selectedItems.map((item) => ({ id: item.job.id, externalId: item.job.externalId, company: item.job.company, title: item.job.title })); const results = await pageAction<BrowserResult[]>({ type: "GREET_VISIBLE_JOBS", jobs }); await api.greet(selected, results); setSelected([]); await refresh(); }, "当前页面操作完成，结果已记录。")}>当前 BOSS 页面执行</button></div>}
  </div>;
}

function RepliesPage({ view, busy, refresh, run }: { view: { notifications: Reply[]; rejectionSummary: { count: number }; all: Reply[] }; busy: string; refresh: () => Promise<void>; run: RunFn }) {
  return <div className="page"><div className="page-title"><div><span>03 / RESPOND</span><h1>回复中心</h1><p>只提醒积极、中性和不确定回复；拒绝合并统计，自动回复不打扰。</p></div><div className="metric-strip"><div><b>{view.notifications.length}</b><span>需关注</span></div><div><b>{view.rejectionSummary.count}</b><span>拒绝汇总</span></div></div></div>
    <Card className="toolbar-card"><div className="toolbar"><button disabled={busy === "replies"} onClick={() => run("replies", async () => { await api.checkReplies(); await refresh(); }, "Mock 回复检查与分类完成。")}>检查 Mock 回复</button><button className="ghost" disabled={busy === "replies-live"} onClick={() => run("replies-live", async () => { const scan = await pageAction<ReplyScanPage>({ type: "SCAN_VISIBLE_REPLIES" }); if (scan.replies.length) await api.checkReplies(scan.replies); await refresh(); }, "当前可见回复检查完成。")}>检查当前可见回复</button></div></Card>
    <div className="reply-grid">{view.notifications.map((reply) => <Card key={reply.id} className={`reply ${reply.category}`}><div className="reply-head"><span className={`pill ${reply.category}`}>{replyNames[reply.category]}</span><span>{Math.round(reply.confidence * 100)}% 置信度</span></div><p>{reply.content}</p><div className="reply-reason">{reply.reason}</div></Card>)}</div>
    {!view.notifications.length && <Empty title="暂无需要关注的回复" detail="先完成打招呼，再运行 Mock 回复检查。" />}
    {view.rejectionSummary.count > 0 && <Card><div className="summary-row"><div><b>拒绝汇总</b><p>本批次共有 {view.rejectionSummary.count} 条拒绝回复，不逐条打扰。</p></div></div></Card>}
  </div>;
}

function ResumePage({ state, jobs, draft, setDraft, versions, busy, refresh, run }: { state: AppState | null; jobs: Job[]; draft: ResumeRevisionDraft | null; setDraft: (value: ResumeRevisionDraft | null) => void; versions: ResumeVersion[]; busy: string; refresh: () => Promise<void>; run: RunFn }) {
  const [jobId, setJobId] = useState("");
  const [accepted, setAccepted] = useState<string[]>([]);
  useEffect(() => { setAccepted(draft?.changes.map((change) => change.id) ?? []); }, [draft]);
  return <div className="page"><div className="page-title"><div><span>04 / TAILOR</span><h1>简历工作台</h1><p>只重写、重排和强调事实库中的真实内容；找不到证据就不生成。</p></div><div className="step-pill">{versions.length} 个版本</div></div>
    <Card><div className="card-title"><div><h2>选择目标岗位</h2><p>先解析 JD，再生成逐条可接受或拒绝的修改建议。</p></div></div><div className="actions"><select value={jobId} onChange={(event) => setJobId(event.target.value)}><option value="">选择已扫描岗位</option>{jobs.map((job) => <option value={job.id} key={job.id}>{job.company} · {job.title}</option>)}</select><button disabled={!jobId || busy === "revision"} onClick={() => run("revision", async () => { const result = await api.revise(jobId); setDraft(result); await refresh(); }, "已生成事实约束下的修改草稿。")}>{busy === "revision" ? "分析中…" : "生成修改建议"}</button></div></Card>
    {draft && <div className="grid two wide-right"><Card><div className="card-title"><div><h2>JD 要求</h2><p>{draft.jdAnalysis.summary}</p></div></div><h4>硬性要求</h4><ul className="clean-list">{draft.jdAnalysis.hardRequirements.map((item) => <li key={item}>{item}</li>)}</ul><h4>加分项</h4><div className="chips">{draft.jdAnalysis.niceToHaves.map((item) => <span key={item}>{item}</span>)}</div></Card><Card><div className="card-title"><div><h2>修改差异</h2><p>每条修改都标注所使用的 ResumeFact。</p></div><span className="tag">{accepted.length}/{draft.changes.length} 已接受</span></div><div className="diff-list">{draft.changes.map((change) => <div className={`diff ${accepted.includes(change.id) ? "accepted" : ""}`} key={change.id}><label><input type="checkbox" checked={accepted.includes(change.id)} onChange={() => setAccepted((current) => current.includes(change.id) ? current.filter((id) => id !== change.id) : [...current, change.id])} /><b>{change.section}</b></label><div className="diff-body"><div><span>原始事实</span><p>{change.before}</p></div><div><span>修改后</span><p>{change.after}</p></div></div><div className="diff-meta">{change.reason}<br /><code>{change.sourceFactIds.join(", ")}</code></div></div>)}</div><button disabled={!accepted.length || busy === "decide"} onClick={() => run("decide", async () => { await api.decideRevision(draft.id, accepted); setDraft(null); await refresh(); }, "用户确认修改已生效，新简历版本已生成。")}>确认并生成新版本</button></Card></div>}
    <Card><div className="card-title"><div><h2>版本记录</h2><p>每个版本记录目标岗位、来源事实和修改摘要。</p></div></div>{versions.length ? <div className="version-list">{[...versions].reverse().map((version) => <div key={version.id}><b>{new Date(version.createdAt).toLocaleString()}</b><span>{version.changeSummary.join("；")}</span><code>{version.sourceFactIds.length} 条事实</code></div>)}</div> : <Empty title="暂无版本" detail={state?.profile ? "从岗位生成修改建议后即可创建新版本。" : "请先在初始化页面导入简历。"} />}</Card>
  </div>;
}

function FormsPage({ state, metrics, busy, refresh, run, setTab }: { state: AppState | null; metrics: { applications: number; greetingsSent: number; repliesNeedingAttention: number; pendingConfirmation: number; scannedJobs: number; deduplicatedJobs: number; activeJobs: number }; busy: string; refresh: () => Promise<void>; run: RunFn; setTab: (tab: Tab) => void }) {
  const [jd, setJd] = useState<EnterpriseExtract | null>(null);
  const [analysis, setAnalysis] = useState<unknown>(null);
  const [detection, setDetection] = useState<FormDetection | null>(null);
  const [fillResult, setFillResult] = useState<{ autoFilled: string[]; highlighted: string[]; skipped: string[]; autoSubmit: false; message: string } | null>(null);
  const [referral, setReferral] = useState({ company: "", code: "", sourceUrl: "", sourceName: "牛客", publisher: "", confidence: 0.8 });
  const [candidates, setCandidates] = useState<Array<{ title: string; url: string; summary: string }>>([]);

  const runForm = () => run("form", async () => {
    const scan = await pageAction<FormScanResult>({ type: "SCAN_FORM" });
    const result = await api.fillForm(scan.pageUrl, scan.fields);
    setDetection(result.detection);
    const browser = await pageAction<{ autoFilled: string[]; highlighted: string[]; skipped: string[]; autoSubmit: false; message: string }>({ type: "FILL_FORM", mappings: result.detection.mappings });
    setFillResult(browser);
    await refresh();
  }, "表单识别与填充完成，未点击提交。");

  return <div className="page"><div className="page-title"><div><span>05 / APPLY</span><h1>网申助手</h1><p>从当前可见官网读取 JD 与表单，字段映射必须显示置信度。</p></div><div className="metric-strip"><div><b>{metrics.applications}</b><span>投递记录</span></div><div><b>0</b><span>自动提交</span></div></div></div>
    <div className="grid two"><Card><div className="card-title"><div><h2>企业官网 JD</h2><p>只在用户点击后读取当前标签页，不后台跳转。</p></div></div><div className="actions"><button className="ghost" disabled={busy === "jd"} onClick={() => run("jd", async () => { const extracted = await pageAction<EnterpriseExtract>({ type: "EXTRACT_ENTERPRISE_JD" }); setJd(extracted); setAnalysis(await api.analyzeJd(extracted)); }, "当前页面 JD 已结构化。")}>分析当前岗位</button>{jd && <a href={jd.sourceUrl} target="_blank" rel="noreferrer">打开来源</a>}</div>{jd && <div className="jd-preview"><b>{jd.company} · {jd.title}</b><p>{jd.description.slice(0, 500)}</p></div>}</Card>
      <Card><div className="card-title"><div><h2>表单识别</h2><p>高置信度字段自动填充；低置信度、文件、开放题和验证码交给用户。</p></div></div><button disabled={busy === "form"} onClick={runForm}>{busy === "form" ? "处理中…" : "识别、映射并填充当前表单"}</button>{fillResult && <div className="fill-summary"><p>{fillResult.message}</p><span className="ok">自动填充 {fillResult.autoFilled.length}</span><span className="warn">需人工 {fillResult.highlighted.length}</span><span>跳过 {fillResult.skipped.length}</span></div>}</Card></div>
    {detection && <Card><div className="card-title"><div><h2>字段映射结果</h2><p>共 {detection.fields.length} 个字段，自动填充阈值 70%。</p></div><span className="tag">不会提交</span></div><div className="mapping-table">{detection.mappings.map((mapping) => { const field = detection.fields.find((item) => item.id === mapping.fieldId); return <div className="mapping-row" key={mapping.fieldId}><div><b>{field?.label || field?.name || mapping.fieldId}</b><span>{mapping.semanticKey}</span></div><div><span className={mapping.confidence >= .7 && !mapping.requiresManualAction ? "ok" : "warn"}>{Math.round(mapping.confidence * 100)}%</span><small>{mapping.reason}</small></div></div>; })}</div></Card>}
    <Card><div className="card-title"><div><h2>内推码溯源</h2><p>只生成搜索入口，不自动抓取；用户粘贴后必须填写来源、发布者和置信度。</p></div></div><div className="referral-grid"><label>公司<input value={referral.company} onChange={(e) => setReferral({ ...referral, company: e.target.value })} /></label><label>内推码<input value={referral.code} onChange={(e) => setReferral({ ...referral, code: e.target.value })} /></label><label>来源链接<input value={referral.sourceUrl} onChange={(e) => setReferral({ ...referral, sourceUrl: e.target.value })} /></label><label>来源名称<input value={referral.sourceName} onChange={(e) => setReferral({ ...referral, sourceName: e.target.value })} /></label><label>发布者<input value={referral.publisher} onChange={(e) => setReferral({ ...referral, publisher: e.target.value })} /></label><label>置信度<input type="number" min="0" max="1" step="0.1" value={referral.confidence} onChange={(e) => setReferral({ ...referral, confidence: Number(e.target.value) })} /></label></div><div className="actions"><button className="ghost" disabled={!referral.company} onClick={() => run("referral-search", async () => setCandidates(await api.searchReferral(referral.company)), "已生成搜索入口，请人工核对候选来源。")}>生成搜索入口</button><button disabled={!referral.company || !referral.code || !referral.sourceUrl} onClick={() => run("referral-save", async () => { await api.saveReferral({ ...referral, jobId: null, publishedAt: "", verificationMethod: "用户人工核对", expiresAt: null, selectedByUser: false }); await refresh(); }, "内推码及来源已保存。")}>保存内推码</button></div>{candidates.length > 0 && <div className="candidate-list">{candidates.map((candidate) => <a key={candidate.url} href={candidate.url} target="_blank" rel="noreferrer"><b>{candidate.title}</b><span>{candidate.summary}</span></a>)}</div>}</Card>
    <Card><div className="summary-row"><div><b>下一步</b><p>请人工检查页面高亮字段并提交。提交后到投递跟踪中记录状态。</p></div><button className="ghost" onClick={() => setTab("applications")}>查看投递</button></div></Card>
  </div>;
}

function ApplicationsPage({ applications, jobs, referrals, busy, refresh, run }: { applications: Application[]; jobs: Job[]; referrals: Referral[]; busy: string; refresh: () => Promise<void>; run: RunFn }) {
  const [expanded, setExpanded] = useState("");
  return <div className="page"><div className="page-title"><div><span>06 / TRACK</span><h1>投递跟踪</h1><p>统一记录渠道、岗位、简历版本、内推码、状态和完整时间线。</p></div><div className="step-pill">{applications.length} 条记录</div></div>
    {applications.map((application) => { const job = jobs.find((item) => item.id === application.jobId); return <Card key={application.id} className="application-card"><div className="application-head"><div><span className={`pill ${application.status}`}>{application.status}</span><h3>{job ? `${job.company} · ${job.title}` : application.channel === "company_site" ? "企业官网网申" : application.jobId}</h3><p>渠道：{application.channel} · 打招呼：{application.greetingsSent} 次 · 内推码：{referrals.find((item) => item.id === application.referralId)?.code ?? "未选择"}</p></div><div className="actions"><button className="ghost" onClick={() => setExpanded(expanded === application.id ? "" : application.id)}>{expanded === application.id ? "收起时间线" : "查看时间线"}</button>{application.status !== "submitted" && <button disabled={busy === application.id} onClick={() => run(application.id, async () => { if (!window.confirm("确认你已在平台上手动提交吗？")) return; await api.markSubmitted(application.id); await refresh(); }, "已记录你手动提交的状态。")}>记录手动提交</button>}</div></div>{expanded === application.id && <div className="timeline">{application.timeline.map((item, index) => <div key={`${item.at}-${index}`}><i /><div><b>{item.event}</b><span>{new Date(item.at).toLocaleString()}</span><p>{item.detail}</p></div></div>)}</div>}</Card>; })}
    {!applications.length && <Empty title="暂无投递记录" detail="确认打招呼或完成网申填充后，这里会自动建立记录。" />}
  </div>;
}

function SettingsPage({ state, busy, refresh, run }: { state: AppState | null; busy: string; refresh: () => Promise<void>; run: RunFn }) {
  const [logs, setLogs] = useState<ActionLog[]>(state?.actionLogs ?? []);
  const [alarm, setAlarm] = useState(false);
  const extensionMode = typeof chrome !== "undefined" && Boolean(chrome.storage?.local);

  useEffect(() => {
    void (async () => {
      if (extensionMode) {
        const value = await chrome.storage.local.get({ replyAutomationEnabled: false });
        setAlarm(Boolean(value.replyAutomationEnabled));
      } else {
        setAlarm(window.localStorage.getItem("offerpilot.previewReplyAlarm") === "true");
      }
    })().catch(() => setAlarm(false));
  }, [extensionMode]);

  const actions = state?.actionLogs ?? logs;
  return <div className="page">
    <div className="page-title"><div><span>07 / CONTROL</span><h1>设置与审计</h1><p>频率限制、自动化开关、数据导出与删除都由你控制。</p></div><div className="step-pill">ActionLog {actions.length}</div></div>
    <div className="grid two">
      <Card><div className="card-title"><div><h2>自动化边界</h2><p>回复检查固定低频；批量打招呼和最终提交永远需要确认。</p></div></div>
        <label className="switch-row"><span><b>低频回复检查</b><small>{extensionMode ? "仅在当前可见 BOSS 页面运行，默认 15 分钟" : "普通预览模式只展示开关；请在 Chrome 扩展侧边栏中启用"}</small></span><input type="checkbox" disabled={!extensionMode} checked={alarm} onChange={(event) => { const enabled = event.target.checked; setAlarm(enabled); if (extensionMode) { void pageAction({ type: "CONFIGURE_REPLY_ALARM", enabled, minutes: 15 }).catch(() => undefined); } else { window.localStorage.setItem("offerpilot.previewReplyAlarm", String(enabled)); } }} /></label>
        <div className="safety-list"><span>✓ 不绕过验证码与平台风控</span><span>✓ 不调用私有接口</span><span>✓ 不自动提交申请表</span><span>✓ 不编造简历事实</span></div>
      </Card>
      <Card><div className="card-title"><div><h2>本地数据</h2><p>导出或删除当前设备上的全部 OfferPilot 数据。</p></div></div>
        <div className="actions"><button className="ghost" disabled={busy === "export"} onClick={() => run("export", async () => { const data = await api.exportData(); const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `offerpilot-export-${Date.now()}.json`; anchor.click(); URL.revokeObjectURL(url); }, "本地数据已导出。")}>导出 JSON</button><button className="danger" disabled={busy === "delete"} onClick={() => run("delete", async () => { if (!window.confirm("确认删除本机全部简历、岗位、回复和日志吗？此操作不可撤销。")) return; await api.deleteData(); await refresh(); }, "本地数据已删除。")}>删除全部数据</button></div>
      </Card>
    </div>
    <Card><div className="card-title"><div><h2>操作日志</h2><p>每个关键动作记录输入、输出、结果和原因。</p></div><button className="ghost" onClick={() => run("logs", async () => setLogs(await api.logs()))}>刷新日志</button></div><div className="audit-list">{actions.slice(0, 80).map((log) => <div key={log.id}><span className={`result ${log.result}`}>{log.result}</span><div><b>{log.action}</b><p>{log.reason}</p><small>{new Date(log.timestamp).toLocaleString()} · {log.targetType}/{log.targetId}</small></div></div>)}</div>{!actions.length && <Empty title="暂无日志" detail="执行扫描、评分、打招呼或导入后会在这里留痕。" />}</Card>
  </div>;
}
export { App };
