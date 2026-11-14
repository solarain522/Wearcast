# Wearcast 工程文档导航

**基线**：2026-11-14 用户上传的 `Wearcast2.zip`。所有技术事实来自当前源码，未经设备/在线验证的内容另行标注。历史性阶段说明保留，但不优先作为最新版依据。

## 1. 正式工程手册

| 顺序 | 文档 | 主要解决的问题 |
|---|---|---|
| 01 | [产品定位与范围](handbook/01-project-overview.md) | 做什么、受众、完成程度、范围外内容 |
| 02 | [系统架构](handbook/02-architecture.md) | 客户端、核心算法、服务端与数据依赖 |
| 03 | [源码模块索引](handbook/03-source-map.md) | 文件路径、入口函数、修改时应到哪里 |
| 04 | [业务流程与状态](handbook/04-business-flows.md) | 首次启动、天气、计划、反馈、失败回退 |
| 05 | [数据模型与契约](handbook/05-data-contracts.md) | v1/v2 类型、时间、单位、存储键 |
| 06 | [分层推荐算法](handbook/06-planner-algorithm.md) | 候选生成、相对舒适度、束搜索与约束 |
| 07 | [天气及风险适配](handbook/07-weather-adaptation.md) | 逐小时数据、阵风/雨雪/UV、缺值处理 |
| 08 | [衣柜及个性化](handbook/08-wardrobe-personalization.md) | 55 子类、照片、反馈、校准、局部推荐 |
| 09 | [ArkUI 界面规范](handbook/09-ui-ux.md) | 页面组成、交互、视觉与可用性 |
| 10 | [后端 API](handbook/10-api-reference.md) | 接口、参数、返回形态、错误与限流 |
| 11 | [数据管理与隐私安全](handbook/11-storage-privacy.md) | 本地 Preferences、AI 图片、发布风险 |
| 12 | [构建与部署](handbook/12-build-and-deploy.md) | Node、服务端、DevEco、地区数据、SDK |
| 13 | [测试报告与验收](handbook/13-testing.md) | 180 项自动化测试与手工验收矩阵 |
| 14 | [故障排查](handbook/14-troubleshooting.md) | 编译、网络、推荐失败、演示模式 |
| 15 | [限制、风险和后续规划](handbook/15-limitations-roadmap.md) | 仍未完成及可证明的边界 |

## 2. 开题报告与答辩

| 文档 | 用途 |
|---|---|
| [开题报告素材](academic/01-proposal-material.md) | 背景、问题、目标、方法、进度与创新点边界 |
| [14 页答辩 PPT 逐页大纲](academic/02-defense-outline.md) | 每页结构、截图与演讲提示 |
| [常见问题与回答](academic/03-defense-qa.md) | 技术、算法、边界、隐私、评测 |
| [实验及评估设计](academic/04-evaluation-plan.md) | 对照实验、指标、样本与不确定性 |
| [项目演示脚本](academic/05-demo-script.md) | 无网络/有网络的演示路线与准备清单 |

## 3. 附录与验证

- [术语表](appendix/01-glossary.md)
- [源码依据与文档复核清单](appendix/02-evidence-and-review.md)
- [本轮自动化测试结果](verification/TEST_SUMMARY.md)
- `docs/reference/`：原有规划及需求参考，保留历史背景。
- `docs/integration/`：V2 分阶段移植过程，保留演进痕迹。

## 文档使用规则

1. 涉及实现状态、字段、路径和命令，以**当前源码 + 本手册**为先；旧 README 或阶段文档可能过时。
2. 声称“测试通过”必须写清测试类型和环境；Node 自动测试不等于 HarmonyOS 真机验收。
3. 所有 PPT 中的算法结果应标记“经验相对分数”；勿写“95% 舒适概率”之类未经测量的结论。
4. 未来升级接口、数据结构或算法后，同时更新手册 05/06/07/10/13 和此索引。
