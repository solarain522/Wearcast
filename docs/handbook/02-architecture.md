# 02 系统架构与技术路线

## 1. 运行架构

```mermaid
flowchart LR
  subgraph Device[HarmonyOS 客户端]
    UI[ArkUI 页面与组件]
    DATA[WeatherClient / RegionClient / GarmentVisionClient]
    STORE[ArkData Preferences 与 filesDir 照片]
    DOMAIN[domain/ V1 + V2.3 规划器]
    UI --> DATA
    UI --> STORE
    UI --> DOMAIN
    STORE --> DOMAIN
  end
  DATA -->|HTTPS JSON| API[Node.js server/index.mjs]
  API --> METEO[Open-Meteo 预报和空气质量]
  API --> REGIONS[regions.json 地区目录]
  API -->|可选、用户主动上传| VISION[火山方舟视觉模型]
  SRC[core/ 唯一维护源] -.->|sync-core| DOMAIN
  TEST[tests/ Node 测试] --> SRC
```

**边界**：天气和地区在网络服务端规范化；行程、衣物、个性化历史由客户端存储；推荐在设备上调用核心算法，服务端不需要用户的行程或反馈。照片识别会额外把**用户主动选定的照片**发送到服务端及第三方模型。

## 2. 项目目录

```text
Wearcast2/
├── AppScope/                应用级配置与资源
├── entry/                   鸿蒙 Stage 模型模块
│   └── src/main/ets/
│       ├── pages/Index.ets  页面入口与总体状态
│       ├── components/     UI 组件（today/schedule/weather/profile...）
│       ├── data/           网络、Preferences、照片、定位
│       ├── domain/         由 core 同步的纯 TS 业务核心
│       └── entryability/   UIAbility 入口
├── core/                    推荐与校准算法的唯一维护源
├── server/                  Node 原生 HTTP API 与适配器
├── scripts/                 同步、地区目录、评测脚本
├── tests/                   Node 自动化回归
├── examples/                请求/响应样例（可能为演示数据）
├── docs/                    文档与历史演进
├── build-profile.json5      构建兼容版本配置
└── package.json             Node 脚本
```

## 3. 主要设计决策

| 决策 | 好处 | 代价/限制 |
|---|---|---|
| V1 与 V2 分离，V2 先尝试 | 不完整数据仍能展示基础建议 | 两条路径须分别做测试和清晰标签 |
| 纯 TS 规则单源 | 算法测试无需设备 | 每次修改必须同步到 `domain/` |
| 云端气象代理 | 集中管理单位、缓存、地区 | 网络和服务端部署成为依赖 |
| 本地 Preferences 和照片 | 无需登录、减少行程上传 | 缺少完整跨设备备份/迁移机制 |
| V2 衣物使用真实 ID | 避免“只推荐类别” | 必须先有充分且正确的衣柜记录 |
| 束搜索替代穷举 | 有界计算量、处理全天切换 | 不保证全局最优，候选裁剪有偏差风险 |
| AI 识别可选 | 降低手工录入成本 | 第三方模型、隐私和调用成本 |

## 4. 两类 API / 数据版本

- 天气、地区与 AI 服务响应沿用 `schemaVersion:1` 的网络契约。
- 推荐主输入 `RecommendRequest` 使用 v1 数据形态，桥接到 `PlanRequest` 的 `schemaVersion:2`；输出 `LayeredOutfitPlan` 的版本字段仍保留内部标识。
- V1、V2 的用户反馈存储相互独立，不能把 V1 反馈当成 V2 实穿样本。

## 5. 模块变化如何影响系统

- 修改天气字段：同步检查 `server/adapter.mjs`、`core/models.ts`、`core/layered-adapter.ts`、`WeatherClient.ets`、天气看板和相关测试。
- 修改 V2 规则：先改 `core/`，执行 `node scripts/sync-core.mjs`，运行 `npm run check:sync` 与 `npm test`，再在 DevEco 编译。
- 修改衣柜属性：需兼容旧 Preferences JSON、`WardrobePage.ets`、`WardrobeStore.ets`、`wardrobe-v2.ts` 和已有照片路径。
- 修改网页/后端：应注意手机客户端真实连接的服务版本，服务端更新不等于客户端 APK/HAP 更新。
