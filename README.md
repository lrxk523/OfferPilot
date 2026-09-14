# OfferPilot

OfferPilot 是一个本地优先的应届生求职决策与执行 Agent。它把岗位扫描、活性判断、匹配评分、用户确认后的打招呼、回复分类、JD 简历适配、网申填充、内推码溯源和投递跟踪串成一个可审计闭环。

核心原则：不是无脑海投，而是高质量、有依据、可追溯的批量投递；所有高风险动作都由用户最终确认。

## 已实现范围

- 求职意向配置、每日打招呼上限。
- 文本 / Markdown 简历导入和 `ResumeFact` 事实库。
- Mock 招聘平台 Fixture：24 条原始岗位、22 条去重后岗位。
- 岗位标准化、稳定 Hash 去重、岗位 / HR 活性评分、匹配评分和候选队列。
- 用户多选、再次确认后批量打招呼；Mock 适配器记录每次操作。
- 五类回复：`positive`、`neutral`、`rejection`、`auto_reply`、`unknown`。
- 只通知积极、中性、不确定；拒绝回复只做汇总；自动回复不打扰。
- JD 结构化、事实约束的简历重排 / 强调建议、逐条接受或拒绝、新版本生成。
- 企业官网 JD 读取、通用网申字段识别、置信度映射、高置信度自动填充、低置信度高亮。
- 内推码手动录入、来源 / 发布者 / 置信度保存和搜索入口生成。
- 投递状态、完整时间线和 `ActionLog` 审计。
- Chrome Manifest V3 Side Panel 七个业务页面。
- Workflow A / B 集成测试、核心单元测试和真实启动检查。

## 明确未实现

- 多招聘平台全覆盖、云端账号、无人值守自动投递。
- 自动提交企业网申、自动追问 HR、绕过验证码或风控。
- 编造简历事实、调用招聘平台私有接口、大规模爬取内推码。
- 微服务、Kubernetes、复杂向量数据库、多 Agent 协作。
- PDF / DOCX 高保真解析和自动排版；当前导入格式为文本或 Markdown。

## 技术栈与结构

- Node.js 22、TypeScript strict mode、npm workspaces。
- `apps/server`：Fastify 本地 Agent 服务、确定性工具、JSON Repository。
- `apps/extension`：React + Vite + Chrome Manifest V3 Side Panel。
- `packages/shared`：Zod 数据模型、类型、Adapter 契约。
- `fixtures`：岗位、企业 JD、网申表单和简历 Fixture。
- `docs`：数据模型、Agent 工具、Adapter 与演示脚本。

```text
OfferPilot/
├─ apps/
│  ├─ extension/          # Chrome Side Panel + 当前可见页面 Adapter
│  └─ server/             # Fastify API + Orchestrator + Mock 平台
├─ packages/shared/       # Zod Schema 与跨端类型
├─ fixtures/              # 离线测试数据
├─ docs/                  # 交付文档
└─ data/                  # 运行数据，已加入 .gitignore
```

## 环境要求

- Node.js `>= 22`
- npm `>= 10`
- Chrome / Edge 等 Chromium 浏览器
- 可选：OpenAI-compatible API。未配置或调用失败时自动使用离线规则引擎。

## 安装与启动

```powershell
npm install
npm run build
npm start
```

本地服务默认监听 `http://127.0.0.1:4310`。

另开终端加载插件：

1. 打开 `chrome://extensions`。
2. 开启“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择 `apps/extension/dist`。
5. 点击工具栏中的 OfferPilot 打开 Side Panel。

开发时可运行：

```powershell
npm run dev:server
npm run dev:extension
```

`dev:extension` 适合 UI 预览；要让 Chrome 加载扩展，使用 `npm run build` 后加载 `apps/extension/dist`。

## 常用命令

```powershell
npm run typecheck   # 全项目严格类型检查
npm test            # 单元测试 + Workflow A/B 集成测试
npm run build       # 插件生产构建 + 服务端类型构建
npm run demo        # 无需真实平台的三分钟闭环演示
```

## LLM 配置

复制 `.env.example` 中的变量到本地环境。默认 `LLM_MODE=mock`，离线可用。

```dotenv
LLM_MODE=openai
OPENAI_API_KEY=your-key
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

所有 LLM 输出必须通过 Zod 校验；调用失败会降级到规则引擎。Prompt 集中在 `apps/server/src/prompts.ts`，并记录 Prompt 版本。初始化页面也支持运行时切换 Mock / OpenAI-compatible；API Key 只在当前本地服务进程内使用，不写入仓库或数据文件。

## 数据与隐私

默认数据文件为 `./data/offerpilot.json`，包含求职意向、简历事实、岗位、回复、投递和操作日志。`data/` 已加入 `.gitignore`。Side Panel 的“设置与审计”页面支持数据导出与完整删除。

Repository 接口位于 `apps/server/src/repository.ts`。当前 MVP 使用 JSON 实现以降低本机依赖；后续可替换为 SQLite，不影响业务层。

## 安全边界

- 只读取用户已登录、当前正常可见的页面。
- 不调用招聘平台私有接口、不破解登录态、不绕过验证码。
- 批量打招呼必须由用户多选并最终确认。
- 打招呼只触发平台已有按钮，不生成或替换用户预设话术。
- 网申只填充高置信度字段，不点击最终提交。
- 低置信度字段、文件上传、开放题和验证码交给用户。
- LLM 不操作 DOM；浏览器插件负责页面读取、点击和填充。
- 所有关键动作记录输入、输出、结果、原因和时间。

## 快速验收

```powershell
npm test
npm run demo
```

当前测试结果：`4` 个测试文件、`5` 个测试全部通过，覆盖核心评分、分类、字段映射以及 Workflow A / B。最近一次演示输出：

```text
扫描 24 个岗位，去重后 22 个
8 个进入待确认，最高匹配分 89
用户确认后成功打招呼 3 个
回复分类 positive / auto_reply / unknown，通知 2 条
简历修改全部引用 ResumeFact，用户接受后生成新版本
表单映射 11 个字段，自动填充 9 个，自动提交 false
投递进入 submitted，ActionLog 16 条
```

## 真实平台 Adapter

Mock 适配器位于 `apps/server/src/adapters/mock-platform.ts`，用于稳定测试。BOSS 页面适配器位于 `apps/extension/src/content.ts`，站点选择器集中在 `apps/extension/src/lib/site-profiles.ts`。真实网页结构和登录状态可能变化，无法识别时会降级为人工操作，不猜测、不绕过安全验证。

更多细节见：

- [数据模型](docs/DATA_MODEL.md)
- [Agent 工具](docs/AGENT_TOOLS.md)
- [平台 Adapter](docs/ADAPTERS.md)
- [三分钟演示脚本](docs/DEMO_SCRIPT.md)


## 怎么使用

### 方式一：预览界面（适合先体验）

本地服务启动后，再运行：

```powershell
npm run preview
```

打开 `http://127.0.0.1:5173/sidepanel.html`。

推荐体验顺序：

1. 初始化：导入演示简历、确认事实库、保存求职意向。
2. 岗位收件箱：扫描 20+ 岗位 Fixture，多选岗位并确认 Mock 打招呼。
3. 回复中心：检查 Mock 回复，查看分类和通知。
4. 简历工作台：选择岗位，生成修改建议，逐条接受并创建新版本。
5. 投递跟踪：查看状态和完整时间线。
6. 设置与审计：导出或删除本地数据，查看 ActionLog。

预览界面不能直接控制 BOSS 或企业官网页面；这些功能需要 Chrome 扩展版本。

### 方式二：Chrome 扩展（真实页面操作）

1. 启动本地服务：`npm start`
2. 构建扩展：`npm run build`
3. 打开 `chrome://extensions`
4. 开启开发者模式，加载 `apps/extension/dist`
5. 打开已登录的 BOSS 搜索结果页
6. 在 OfferPilot 侧边栏点击“扫描当前可见 BOSS 页面”
7. 多选岗位并点击最终确认，才会执行打招呼
8. 打开企业招聘页面后，可在“网申助手”分析当前 JD 和表单

扩展只处理当前可见页面，不后台跳页，不绕过验证码，不自动提交网申。
