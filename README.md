# Wearcast — 基于天气、行程与真实衣柜的智能穿搭规划

> **项目状态**：课程/原型工程，已实现客户端、纯 TypeScript 分层推荐引擎、天气/地区/空气质量代理与可选衣物图像识别；**尚未提供经过验证的实际舒适度准确率或鸿蒙 4.2 安装兼容性承诺**。
>
> **本文档版本**：2026-11-14；依据本次 `Wearcast2.zip` 实际源码重新编写。旧版说明已保存在 `docs/archive/README_before_handbook.md`。

Wearcast 根据用户所在地区逐小时天气、当天活动安排、冷热偏好及本地电子衣柜，生成**出门穿着、携带衣物、全天穿脱计划**。当数据不足或约束不满足时，应用提供基础推荐或明确标记的上装局部参考，不虚构衣柜中不存在的衣物。

## 主要能力

- **天气**：地区搜索/选择、单次定位、当日逐小时与七日预报、气温/体感/湿度/风/阵风/降水/降雪/UV、空气质量、Canvas 趋势图。
- **行程**：逐时段安排、室内/室外/混合活动、活动强度、着装要求、每日快速添加、时间与中国时区处理。
- **衣柜**：衣物照片、55 种子类、厚度和内衬、分层角色、保暖/体积/覆盖率/透气性可选属性与可用状态。
- **推荐**：V2.3 启发式全天分层规划（束搜索）；不具备可执行完整方案时使用基础推荐/局部参考；已有真实衣物可搜索可行备选。
- **个性化**：实际穿着确认后记录五档冷热感受，身体区域反馈和相近条件下衣物保暖比较，可撤销；数据按实况/演示模式隔离。
- **辅助**：可选的服务端 AI 衣物照片识别，识别结果必须由用户确认后才能填入表单。

## 技术架构

```mermaid
flowchart TD
    U[鸿蒙 ArkUI 客户端] -->|经网络请求| S[Node.js API 服务]
    S --> W[Open-Meteo 天气与空气质量]
    S --> V[可选视觉模型服务]
    U --> L[ArkData Preferences 与本地衣物照片]
    U --> A[本地 V2.3 推荐/舒适度算法]
    A --> L
```

| 层级 | 核心路径 | 说明 |
|---|---|---|
| 推荐核心 | `core/` | 单一维护源，纯 TypeScript，可在 Node 测试 |
| 客户端算法镜像 | `entry/src/main/ets/domain/` | 与 `core/` 内容同步，供 ArkTS 调用 |
| 客户端 UI | `entry/src/main/ets/pages/`、`components/` | ArkUI 首页、安排、衣柜、天气看板 |
| 客户端数据 | `entry/src/main/ets/data/` | 天气请求、地区、定位、Preferences、照片 |
| 服务端 | `server/` | Node 20+ HTTP API、上游规范化、图像识别 |
| 测试 | `tests/` | Node 单元与契约测试；不替代 DevEco 真机测试 |
| 详细文档 | [`docs/README.md`](docs/README.md) | 工程、算法、API、部署、开题及答辩导航 |

## 快速运行

要求：**Node.js 20+**、npm；客户端还需要独立安装并配置 **DevEco Studio、目标 HarmonyOS SDK、签名**。

```bash
npm install
npm run check:sync
npm test
npm run server
```

服务端默认监听 `http://localhost:8787`，本机验证：

```bash
curl http://localhost:8787/health
curl 'http://localhost:8787/v1/regions/search?q=%E8%A5%BF%E5%AE%89'
```

客户端 `entry/src/main/ets/data/WeatherClient.ets` 当前配置 `API_BASE_URL = 'https://wearcast-weather.onrender.com'`。联网验收前，应确认该域名属于团队可控制且部署了**当前版本**的 API 服务，不要将本机 `localhost` 直接用于手机请求。服务端 AI 功能需额外设置 `ARK_API_KEY`、`ARK_VISION_MODEL`，仅存放在服务端；没有设置时其余能力仍可工作。

## 测试记录与边界

在本文档生成环境（Node v22.16.0）运行 `npm test`，**180/180 项测试通过**；`npm run check:sync` 通过。初次运行时两组测试因压缩包未安装本地 TypeScript 包而无法启动；补齐可解析的 TypeScript 依赖后成功重跑，完整命令与证据见 [`docs/handbook/13-testing.md`](docs/handbook/13-testing.md)。

**尚未在本环境验证：** DevEco Studio 实际 ArkTS 编译、HAP 签名与安装、真机布局、联网服务可用性、真实人体穿着数据效果、服务端正式生产鉴权。当前 `build-profile.json5` 的最低兼容配置为 `5.0.0(12)`，不能据此宣称支持 HarmonyOS 4.2。

> **科学表述边界**：算法保暖量和热舒适输出是**经验相对分数**，不是 clo、PMV、PPD 或实测人体热舒适概率；束搜索得到的是有限候选下的启发式可行方案，不能证明全局最优。

## 从这里开始读

- 开发接手：[架构](docs/handbook/02-architecture.md) → [模块索引](docs/handbook/03-source-map.md) → [本地部署](docs/handbook/12-build-and-deploy.md)
- 推荐算法：[算法设计](docs/handbook/06-planner-algorithm.md) → [天气增强](docs/handbook/07-weather-adaptation.md) → [反馈校准](docs/handbook/08-wardrobe-personalization.md)
- 开题与答辩：[开题材料](docs/academic/01-proposal-material.md) → [答辩 PPT 大纲](docs/academic/02-defense-outline.md) → [实验设计](docs/academic/04-evaluation-plan.md)

## 工程历史

`docs/integration/` 与 `docs/UI_*`、`docs/STAGE5_*` 包含历次迭代记录；它们是**历史记录**而非当前状态唯一依据。本文档和 `docs/handbook/` 以本次实际源码为准。
