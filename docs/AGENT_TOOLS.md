# Agent 工具

OfferPilot 使用单一 Orchestrator 和确定性工具，不实现多 Agent 协作。核心编排在 `apps/server/src/services/offer-pilot.ts`。

| 提示词工具 | 实现位置 | 高风险确认 | 说明 |
| --- | --- | --- | --- |
| `collect_jobs` | `MockPlatformAdapter.collectJobs` / 扩展页面扫描 | 用户点击扫描 | 只扫描 Fixture 或当前可见页面，单次最多 3 页 |
| `normalize_job` | `normalizeRawJob` | 无 | 统一字段并生成稳定 Hash |
| `deduplicate_job` | `scanJobs` | 无 | 按标准化 Hash 去重 |
| `score_job_liveness` | `computeLiveness` | 无 | 可解释的岗位活性分 |
| `score_hr_liveness` | `computeLiveness` | 无 | 可解释的 HR 活性分 |
| `score_job_match` | `scoreJobMatch` | 无 | 必须引用 `ResumeFact.id` |
| `recommend_job_action` | `listJobs` | 无 | 生成待确认、观察、已投递、排除视图 |
| `send_platform_greeting` | `sendGreetings` | 必须 `confirmed: true` | 跳过关闭、排除、已投递岗位，并检查每日上限 |
| `check_platform_replies` | `checkReplies` | 用户主动或低频 Alarm | 只读取当前可见页面，不后台跳页 |
| `classify_reply` | `LlmGateway` + `RuleBasedLlm` | 无 | 五类分类并返回置信度和原因 |
| `parse_job_description` | `parseJd` | 用户点击分析 | 返回硬要求、加分项、关键词 |
| `create_resume_revision` | `createResumeRevision` | 后续逐条确认 | 仅重排 / 强调已存在事实 |
| `detect_application_form` | `detectForm` | 无 | 语义映射并返回置信度 |
| `fill_application_form` | 扩展 `fillForm` / `recordFormFill` | 最终提交由用户 | 只填高置信度字段，永不点击提交 |
| `search_referral_candidates` | `searchReferralCandidates` | 无 | 只生成搜索 URL，不自动解析 |
| `save_referral_code` | `saveReferral` | 用户手动粘贴 | 强制保存来源、发布者、置信度 |
| `create_application_record` | 打招呼 / 网申填充 | 由触发动作隐式创建 | 维护状态和完整时间线 |
| `write_action_log` | `writeLog` | 无 | 所有关键动作写入输入、输出、结果、原因 |

## LLM 边界

- LLM 只负责简历事实抽取、JD 语义解析、回复分类和语义生成。
- LLM 不接触 DOM、不点击按钮、不调用浏览器 API。
- 所有输出使用结构化 JSON 和 Zod 校验。
- Prompt 集中在 `apps/server/src/prompts.ts`。
- OpenAI-compatible 调用失败时自动降级到规则引擎。
- 测试默认使用 Mock / 规则引擎，可完全离线运行。

## API 路由

主要路由位于 `apps/server/src/server.ts`：

```text
GET    /api/health
POST   /api/config/llm
GET    /api/state
PUT    /api/intent
POST   /api/resume/import
PATCH  /api/resume/facts/:factId
POST   /api/jobs/scan
GET    /api/jobs
POST   /api/jobs/greet
POST   /api/replies/check
GET    /api/replies
POST   /api/jd/analyze
POST   /api/resume/revisions
POST   /api/resume/revisions/:revisionId/decide
POST   /api/forms/detect
POST   /api/forms/fill
GET    /api/referrals/search
POST   /api/referrals
POST   /api/applications/:applicationId/submit
GET    /api/metrics
GET    /api/logs
GET    /api/export
DELETE /api/data
```
