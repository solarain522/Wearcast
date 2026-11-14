# 运维与部署文档

本目录只放置需要在开发、部署和故障处理时查阅的操作手册。

| 文档 | 适用场景 |
|---|---|
| [全国地区目录、搜索与单次定位](region-catalog.md) | 生成 `server/regions.json`、地区接口验证、Render 部署与定位验收 |
| [天气服务部署与链路维护](weather-service-maintenance.md) | Open-Meteo 上游、天气/预报/空气质量接口、缓存、环境变量与线上排查 |

**阅读原则**：操作文档中的历史测试数字和阶段称呼只用于追溯。当前接口契约、构建配置和测试状态分别以 [`../handbook/10-api-reference.md`](../handbook/10-api-reference.md)、[`../handbook/12-build-and-deploy.md`](../handbook/12-build-and-deploy.md) 和 [`../verification/TEST_SUMMARY.md`](../verification/TEST_SUMMARY.md) 为准。
