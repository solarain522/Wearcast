# 05 核心数据结构、单位、时间与版本契约

**权威源码**：`core/models.ts`（v1 业务/天气模型）、`core/layered-types.ts`（v2 算法模型）、`entry/src/main/ets/data/*Store.ets`（持久化）。

## 1. 主要模型

| 模型 | 关键字段 | 作用 |
|---|---|---|
| `Profile` | `cityId`, `thermalPreference`, `carryPreference`, `excludedCategories` | 城市与个人偏好 |
| `Segment` | `start`, `end`, `environment`, `outdoorMinutes`, `activity`, `indoorClimate`, `dressCode` | 某一段真实行程 |
| `Itinerary` | `mode`, `segments` | 个性化/通用安排 |
| `RecommendRequest` | `context`, `profile`, `itinerary`, `today`, `weather`, `sceneAdjustments` | V1 与 V2 桥接入口 |
| `HourlyWeather` | 逐小时气温、风、概率、降水等 | 气象规范化数据 |
| `WeatherEnvelope` | `cityId`, `sourceMode`, `fetchedAt`, `coverageStart/End`, `hourly`, `daily`, `missingFields` | 缓存/来源与可用性 |
| `WardrobeItem` | `id`, `name`, `category`, `warmth`, `photoPath` 与可选 V2 属性 | 用户本地衣柜 |
| `LayerGarment` | `zone`, `role`, `warmth`, `bulk`, `carryUnits`, `changePrivacy`, 防护标签 | V2 规划中的真实候选衣物 |
| `PlanScene` | `start/end`, `environment`, `temperatureC`, `windSpeedMs`, `activity`, `changeOpportunity` | V2 某一活动/小时段 |
| `LayeredOutfitPlan` | `status`, `initialWornIds`, `initialCarriedIds`, `timeline`, `warnings`, `validation` | 全天结果 |
| `V2PersonalizationState` | `thermal[]`, `garments[]` | 反馈与衣物比较历史 |

## 2. 气象单位与缺值

| 字段 | 约定 | 注意 |
|---|---|---|
| `temperatureC`, `apparentTemperatureC` | 摄氏度 °C | 数字或 `null`；体感只作受控回退/上下文 |
| `windSpeedMs`, `windGustMs` | m/s | 阵风不同于持续风速，不直接当冷却风速 |
| `precipitationProbability` | 0–1 | **0.8 表示 80%**；不是 mm |
| `precipitationMm`,`rainMm`,`showersMm` | mm / 每小时窗口 | 数量而非概率；不代替天气确定性 |
| `snowfallCm` | cm / 每小时窗口 | 不和 mm 数字直接累加 |
| `relativeHumidityPct`,`cloudCoverPct` | 0–100 | 百分数数字；未获取到为 null/undefined |
| `uvIndex` | UV 指数 | 防晒提示，不等于衣物 UPF |
| `visibilityM` | 米 | 天气看板展示/上下文 |
| `weatherCode` | 代码 | 可提示雪风险，不能推断非零降雪量 |
| `isDay` | true/false/未知 | 不以设备时钟直接替代源数据 |

**最重要的工程规则**：`0` 表示真实零值；`null`/缺字段表示未知。不能统一转成 0。V2 内部的暖度、体积和舒适代价是**经验相对单位**，不是国际标准 clo、PPD 或实际背包体积测量。

## 3. 时间标准

- 网络天气固定 `timeZone: 'Asia/Shanghai'`；服务端上游使用 `timezone=Asia/Shanghai`。
- ISO 字符串应带 `+08:00` 或转换为 `Z`，用 `Date.parse()` 比较真实瞬时值。
- 服务器 `chinaDate()` 根据 UTC+8 计算请求日期；`/v1/weather` 接受今天至未来第六天。
- 天气适配器把 Open-Meteo 的**前一小时**降水/概率/阵风区间值通过索引偏移对齐到 `[t,t+1h)`，序列不连续时结果设为 `null`，详见 `server/adapter.mjs`。
- V2 首页只使用同城同模式、时间合理且覆盖必要户外时段的七天小时数据；缓存过期不应冒充实时观测。

## 4. V1 与 V2 的区别

| 项目 | V1 | V2 |
|---|---|---|
| Schema | `RecommendRequest.schemaVersion` / `Recommendation` | `PlanRequest.schemaVersion:2` |
| 输出 | 类别模板、环境提示、规则理由 | 真实单品 ID、逐场景穿脱、携带 |
| 单位 | 类别/经验阈值 | 经验相对保暖单位及损失 |
| 输入适配 | 本地请求直接调用 | `adaptV1ToLayered()` 转换 |
| 反馈 | `Feedback` + `SceneAdjustment` | `V2ThermalRecord`、衣物比较 |
| 持久化 | `LocalStore` | `PersonalizationStore` + `WardrobeStore` |

## 5. 本地存储键（真实源码）

- `LocalStore`：`wearcast_live_v1` / `wearcast_demo_v1`，键 `state`。
- `WardrobeStore`：`wearcast_wardrobe_live_v1` / `wearcast_wardrobe_demo_v1`，键 `items`；照片保存于 `filesDir`。
- `PersonalizationStore`：独立模式 Preferences 桶，键 `history`；具体桶名见当前源文件。
- 不建议手工直接编辑这些 Preferences JSON；旧记录的可选字段须在读取时用默认值安全兼容。

## 6. JSON 示例

用于开发测试的示例见 `examples/recommend-request.json`、`examples/recommend-response.json`、`examples/stage5-forecast-response.json` 等。它们是**示例/测试数据**，不是用户真实资料或最新在线观测。
