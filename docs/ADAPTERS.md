# 平台 Adapter

Adapter 的职责是隔离不同平台和站点差异。业务层不认识具体 CSS 选择器，也不直接操作页面 DOM。

## 招聘平台契约

`packages/shared/src/adapters.ts` 定义统一契约：

```ts
interface PlatformAdapter {
  platform: string;
  collectJobs(): Promise<RawJob[]>;
  sendGreeting(job: Job): Promise<GreetingResult>;
  checkReplies(): Promise<RawReply[]>;
}
```

## Mock 招聘适配器

位置：`apps/server/src/adapters/mock-platform.ts`

- 使用 `fixtures/boss-jobs.json` 同源的 24 条原始 Fixture。
- 支持扫描、打招呼记录和回复 Fixture。
- 用于单元测试、集成测试和 `npm run demo`。
- 不发网络请求，不依赖登录状态，保证离线可运行。

## BOSS 真实页面适配器

位置：

- `apps/extension/src/content.ts`
- `apps/extension/src/lib/site-profiles.ts`
- `apps/extension/src/background.ts`

能力：

- 扫描当前可见搜索结果页的岗位卡片。
- 读取外部岗位 ID、公司、标题、城市、薪资、描述和来源 URL。
- 用户确认后查找当前可见岗位对应的打招呼按钮并触发。
- 读取当前可见且能安全关联到会话的回复。
- 识别验证码 / 安全验证，发现后停止。
- 页面不可见、未登录、按钮变化或 DOM 不完整时返回人工处理原因。

约束：

- 不调用平台私有接口。
- 不自动翻页或后台导航。
- 不替换平台话术。
- 不绕过登录、验证码、访问权限或风控。
- 不猜测岗位与回复的关联关系。
- 同一岗位已联系时跳过，不重复操作。

## 企业官网 Site Profile

通用和测试站点配置位于同一个 `site-profiles.ts`：

- 岗位标题、公司名、JD 容器可使用站点专属选择器。
- 未命中专属站点时使用通用语义选择器与 `main` / `article`。
- JD 读取仍只发生在用户主动点击“分析当前岗位”后。

## 网申表单适配器

`apps/extension/src/content.ts` 使用 `label`、`placeholder`、`name`、`aria-label`、`type` 和 `options` 扫描字段。映射在服务端 `apps/server/src/services/forms.ts` 完成，并要求返回：

- `semanticKey`
- `value`
- `confidence`
- `source`
- `requiresManualAction`
- `reason`

置信度不低于 70% 且非人工字段才自动填充。文件上传、开放题、验证码、低置信度字段只高亮，不猜测；任何情况下都不点击提交。
