# Wearcast — 基于天气、行程与真实衣柜的智能穿搭规划

> **项目定位**：课程/原型工程。应用结合逐小时天气、活动安排、个人冷热偏好与本地电子衣柜，生成出门穿着、随身携带和全天穿脱建议。
>
> **当前状态**：已实现 ArkUI 客户端、纯 TypeScript 分层推荐核心、Node 天气/地区/空气质量服务及可选 AI 衣物照片识别。当前工程配置的最低兼容版本为 HarmonyOS API 12；尚未验证 HarmonyOS 4.2 安装兼容性，也没有经过独立实穿实验验证的舒适度准确率。

## 项目功能

- **天气服务**：地区搜索与选择、单次定位、逐小时天气、七日预报、空气质量和天气趋势看板。
- **活动安排**：室内/室外/混合活动、活动强度、时间段编辑与每日快速添加。
- **电子衣柜**：本地衣物照片、55 种衣物子类、厚度/内衬/保暖/体积/覆盖率等属性及可用状态。
- **穿搭规划**：分层全天推荐、真实衣物匹配、携带清单、穿脱时间线、可行备选与局部参考。
- **个性化反馈**：五档冷热反馈、身体区域反馈、衣物相对保暖比较和可撤销的本地校准。
- **可选 AI 识别**：用户主动选择衣物照片，服务端返回待确认识别结果；未配置视觉模型时不影响手动录入和其他功能。

## 技术架构

```mermaid
flowchart TD
    UI[HarmonyOS ArkUI 客户端] --> CORE[本地 TypeScript / ArkTS 推荐核心]
    UI --> STORE[Preferences 与本地衣物照片]
    UI --> API[Node.js API 服务]
    API --> WEATHER[Open-Meteo 天气与空气质量]
    API --> VISION[可选视觉模型服务]
```

| 层级 | 主要路径 | 职责 |
|---|---|---|
| 推荐算法单一维护源 | `core/` | 纯 TypeScript 穿搭规划、舒适度估算、天气适配和个性化逻辑 |
| ArkTS 算法镜像 | `entry/src/main/ets/domain/` | 与 `core/` 同步，供鸿蒙客户端调用 |
| UI 与页面 | `entry/src/main/ets/pages/`、`components/` | 首页、安排、衣柜、个人设置和天气看板 |
| 客户端数据层 | `entry/src/main/ets/data/` | 天气/地区/定位、Preferences、衣物照片与 AI 请求 |
| 服务端 | `server/` | 天气与空气质量代理、地区目录、可选衣物图像识别 |
| 测试 | `tests/` | Node 单元、服务端契约和部分客户端源码结构测试 |

## 快速开始

### 环境要求

- Node.js 20 或更高版本、npm。
- 客户端开发需要 DevEco Studio、与工程匹配的 HarmonyOS SDK、签名配置和受支持的目标设备。

### 安装依赖与运行测试

```bash
npm install
npm run check:sync
npm test
```

### 启动本地服务端

```bash
npm run server
```

服务默认监听 `http://localhost:8787`。可检查：

```bash
curl http://localhost:8787/health
curl 'http://localhost:8787/v1/regions/search?q=%E8%A5%BF%E5%AE%89'
```

手机端不能把 `localhost` 当作电脑服务地址；联网验收应使用设备可访问的 HTTPS 服务地址。当前客户端默认 API 地址位于 `entry/src/main/ets/data/WeatherClient.ets`，部署前应确认其指向团队维护且部署了当前版本服务端的环境。

### 可选 AI 识别配置

视觉模型密钥只配置在服务端环境变量中：

```bash
ARK_API_KEY=你的服务端密钥
ARK_VISION_MODEL=已开通的视觉模型标识
```

不得将密钥写入客户端、提交到仓库或放入截图。公开部署前还需补齐正式用户鉴权、跨实例配额与隐私告知。

## 测试与验证边界

文档重建时，在 Node v22.16.0 环境执行 `npm test` 得到 **180/180 项通过**，`npm run check:sync` 通过。测试详情和手工验收矩阵见 [`docs/verification/TEST_SUMMARY.md`](docs/verification/TEST_SUMMARY.md) 与 [`docs/handbook/13-testing.md`](docs/handbook/13-testing.md)。

上述结果不等于 DevEco ArkTS 编译、HAP 签名/安装、真实设备 UI、线上服务可用、AI 模型调用或真实实穿效果已经验证。本工程 `build-profile.json5` 当前最低兼容配置为 `5.0.0(12)`，不得据此宣称支持 HarmonyOS 4.2。

## 算法表述边界

推荐核心采用启发式候选筛选与有限宽度束搜索，输出的是给定输入和约束下的可行方案，不构成全局最优证明。衣物保暖与身体区域舒适度为项目内部经验相对分数，不等同于 clo、PMV、PPD 或经过人体实验标定的舒适概率。

## 文档入口

- **全部工程文档导航**：[`docs/README.md`](docs/README.md)
- **系统架构**：[`docs/handbook/02-architecture.md`](docs/handbook/02-architecture.md)
- **源码维护入口**：[`docs/handbook/03-source-map.md`](docs/handbook/03-source-map.md)
- **推荐算法说明**：[`docs/handbook/06-planner-algorithm.md`](docs/handbook/06-planner-algorithm.md)
- **天气适配**：[`docs/handbook/07-weather-adaptation.md`](docs/handbook/07-weather-adaptation.md)
- **部署与兼容性**：[`docs/handbook/12-build-and-deploy.md`](docs/handbook/12-build-and-deploy.md)

## 文档与项目目录约定

项目根目录只保留本 `README.md` 作为项目总入口。工程手册、运维手册、附录、测试摘要和历史记录统一放在 `docs/`；历史规划与阶段记录位于 `docs/archive/`，不作为当前实现状态的唯一依据。
