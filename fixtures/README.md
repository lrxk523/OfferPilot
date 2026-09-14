# 测试 Fixture

- `resume.txt`：演示简历，导入后生成 8 条 `ResumeFact`。
- `boss-jobs.json`：24 条 Mock 招聘岗位，标准化去重后 22 条；包含重复、关闭和弱信号样本。
- `enterprise-jd.json`：企业官网 JD，用于解析硬要求、加分项和关键词。
- `application-form.json`：12 个网申字段，覆盖姓名、联系方式、教育、经历、技能、附件、开放题和验证码。

所有 Fixture 都是本地静态数据。测试和演示不会访问真实招聘平台。
