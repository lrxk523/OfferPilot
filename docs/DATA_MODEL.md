# 数据模型

所有实体由 `packages/shared/src/models.ts` 中的 Zod Schema 定义，并在写入 Repository 时校验。当前本地存储文件为 `data/offerpilot.json`。

## 核心实体

| 实体 | 关键字段 | 用途 |
| --- | --- | --- |
| `UserIntent` | 目标岗位 / 城市 / 行业、薪资、毕业年份、排除公司、每日上限 | 扫描、筛选、评分与频率限制 |
| `ResumeFact` | 类型、标题、组织、时间、描述、证据、是否验证 | 唯一允许被简历修改引用的事实来源 |
| `ResumeProfile` | 基本信息、事实数组、原始文本 | 用户本地简历事实库 |
| `ResumeVersion` | 基础版本、目标岗位、内容、摘要、事实 ID、用户批准 | 简历版本与来源追踪 |
| `Job` | 平台、外部 ID、公司、标题、城市、JD、要求、状态、来源、信号、Hash | 标准化岗位 |
| `HR` | 活跃时间、回复时间、回复率、平均回复时间、活动信号 | HR 活性实体 |
| `LivenessResult` | 岗位分、HR 分、总分、状态、理由、证据、置信度 | 活性判断可解释结果 |
| `MatchResult` | 分数、命中 / 缺失要求、事实 ID、风险、解释 | 岗位匹配评分 |
| `Reply` | 内容、类别、置信度、原因、是否通知 | 回复分类与通知中心 |
| `Application` | 岗位、渠道、简历版本、内推码、状态、时间线 | 统一投递记录 |
| `Referral` | 公司、岗位、内推码、来源、发布者、置信度、有效期 | 内推码溯源 |
| `ActionLog` | 动作、目标、输入、输出、结果、原因、时间 | 全链路审计 |
| `ResumeRevisionDraft` | JD 分析、逐条修改、来源事实、接受状态 | 用户确认前的简历修改草稿 |
| `FormDetection` | 字段、映射、置信度、低置信度 ID、自动填充、`autoSubmit: false` | 网申识别与安全填充 |

## 状态

- 活性：`active`、`likely_active`、`suspected_inactive`、`closed`、`unknown`
- 回复：`positive`、`neutral`、`rejection`、`auto_reply`、`unknown`
- 投递：`queued`、`greeted`、`replied`、`form_ready`、`form_filled`、`submitted`、`rejected`、`manual_action`

## 评分配置

评分权重和阈值集中在 `apps/server/src/config.ts`：

- 岗位活性：刷新时间 30%、平台状态 20%、列表可见性 20%、岗位变化 15%、投递反馈 15%。
- HR 活性：最近活跃 30%、最近回复 25%、回复率 20%、平均回复速度 15%、近期信号 10%。
- 综合活性：岗位 60% + HR 40%。
- 状态阈值：80 / 60 / 40。
- 有效信号少于 2 个时为 `unknown`。
- 优先和待确认匹配阈值均为 75。
- 表单自动填充阈值为 70%。

## 数据可靠性

- 所有实体先经 Zod 校验再写入。
- 简历修改必须引用至少一个存在的 `ResumeFact.id`。
- 同一平台岗位使用稳定 `normalizedHash` 去重。
- 同一岗位不会重复写入打招呼记录。
- 拒绝回复只汇总，自动回复不通知。
- 删除操作只删除本地数据，并留下删除动作日志。
