# Wearcast 工程文档中心

> 本目录只收录软件工程本身的技术文档、运维说明、验证记录和必要的历史资料。当前实现以 `handbook/` 与对应源码为准；阶段交接和早期规划统一放在 `archive/`，不作为现行功能承诺。

## 1. 工程手册（开发与维护）

| 顺序 | 文档 | 解决的问题 |
|---|---|---|
| 01 | [产品定位与功能范围](handbook/01-project-overview.md) | 项目目标、用户场景、功能边界 |
| 02 | [系统架构](handbook/02-architecture.md) | 客户端、推荐核心、服务端与数据依赖 |
| 03 | [源码模块索引](handbook/03-source-map.md) | 目录结构、模块职责、修改入口 |
| 04 | [业务流程与状态](handbook/04-business-flows.md) | 启动、天气、活动、推荐、反馈流程 |
| 05 | [数据模型与契约](handbook/05-data-contracts.md) | 类型、单位、时间、存储键和版本 |
| 06 | [分层推荐算法](handbook/06-planner-algorithm.md) | 候选生成、舒适度估算、束搜索与约束 |
| 07 | [天气适配](handbook/07-weather-adaptation.md) | 逐小时天气、风雨雪、UV、AQI 与缺值策略 |
| 08 | [电子衣柜与个性化](handbook/08-wardrobe-personalization.md) | 真实衣物、反馈、校准和 AI 识别 |
| 09 | [界面与交互规范](handbook/09-ui-ux.md) | 页面结构、视觉 Token、图表与交互约束 |
| 10 | [服务端 API](handbook/10-api-reference.md) | 路由、参数、响应、错误与限流 |
| 11 | [存储、隐私与安全](handbook/11-storage-privacy.md) | 本地数据、权限、图片上传和安全边界 |
| 12 | [构建与部署](handbook/12-build-and-deploy.md) | Node、DevEco、地区数据、环境变量和 SDK |
| 13 | [测试与验收](handbook/13-testing.md) | 自动化测试、手工矩阵与证据要求 |
| 14 | [故障排查](handbook/14-troubleshooting.md) | 编译、网络、推荐、AI 与设备兼容问题 |
| 15 | [限制与后续规划](handbook/15-limitations-roadmap.md) | 已知限制、风险、技术债和迭代顺序 |

## 2. 运维手册

- [全国地区目录、搜索与单次定位](operations/region-catalog.md)：地区数据生成、接口验证、部署和定位验收。
- [天气服务部署与链路维护](operations/weather-service-maintenance.md)：Open-Meteo 上游、天气字段、缓存、环境变量和服务检查。

## 3. 附录与当前验证

- [术语表](appendix/01-glossary.md)
- [源码依据与文档维护准则](appendix/02-evidence-and-review.md)
- [当前自动化测试摘要](verification/TEST_SUMMARY.md)

## 4. 历史资料

`archive/` 保存原始工程规划、阶段移植记录、UI 设计演进、旧测试报告、历史运维说明和 API 响应快照。它们用于追溯项目过程，不代表当前状态。目录结构与内容说明见 [历史资料归档说明](archive/README.md)。

## 文档维护规则

1. 修改算法时同步更新 `handbook/06`、`handbook/08`、`handbook/13` 中相关说明。
2. 修改天气字段或 API 时同步更新 `handbook/05`、`handbook/07`、`handbook/10` 和运维手册。
3. 修改权限、照片处理或存储时同步更新 `handbook/05`、`handbook/11`、`handbook/12`。
4. 新测试数字必须注明执行命令、Node/DevEco 版本、设备环境和未覆盖范围。
5. 不将 Node 测试通过等同于 ArkTS 编译、HAP 安装、真机 UI 或真实实穿效果通过。
6. 热舒适输出是经验相对分数，不是经人体试验标定的 clo、PMV、PPD 或准确率。
