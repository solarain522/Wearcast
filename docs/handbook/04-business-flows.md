# 04 端到端业务流程与状态

## 1. 新用户使用流程

```mermaid
flowchart TD
    A[首次启动] --> B[设置城市和冷热偏好]
    B --> C[添加/编辑今日活动]
    C --> D[录入真实衣柜及状态]
    D --> E[刷新当前城市天气]
    E --> F{V2 是否能规划?}
    F -->|具备有效行程、天气、上中下/鞋等衣物| G[分层穿搭+携带+全天时间线]
    F -->|缺少衣物/不明确混合场景| H[上装局部参考或基础推荐]
    G --> I[实际穿着并明确确认]
    I --> J[冷热反馈/衣物对比]
    J --> K[本地保存+下次推荐校准]
```

> 注：上图中“上中下/鞋”指能够形成可用的上装、下装和鞋履组合，**不要求每类都有多件**；具体叠穿由规划器检查。

## 2. 天气刷新

1. `Index.ets` 读取 Profile 中的 `cityId`、当前实况/演示状态；可请求当天数据。
2. `WeatherClient.ets` 请求 `/v1/weather?cityId=...&date=...`；天气看板请求 `/v1/forecast` 和 `/v1/air-quality`。
3. 服务端根据城市取得经纬度、调用 Open-Meteo，校验单位/时间窗，再返回统一 JSON。
4. 客户端验证模式、城市、日期及新鲜度，缓存并更新页面；同时刷新 V2 场景输入。
5. 请求失败时保留合理缓存或显示缺失提示；**不将缺失气象值当作 0**。

## 3. V1 / V2 推荐路径

- UI 使用 `recommend(req)` 生成基本推荐，并由 `planLayeredHome(req, items, forecast, personalization)` 尝试更完整的分层计划。
- V2 首先检查七天预报来源、城市、时间与时段覆盖；有效才使用，否则使用请求内当前天气。
- `prepareWardrobeForV2()` 将本地单品变为 V2 衣物，校验 ID、状态、可选属性。
- `adaptV1ToLayered()` 只把明确的 `indoor`/`outdoor` 时段转成 V2 场景；未知的 `mixed` 室内外切换时间不进行猜测。
- 满足条件时 `planLayeredOutfit()` 输出逐场景衣物状态及变化动作；不满足时显示可解释的原因与基础方案/局部建议。
- “换一套”通过 `findV2Alternatives()` 排除真实单品重新完整规划，至多返回 3 套不同的可行备选，不是图形层面随意替换名称。

## 4. 反馈闭环

```mermaid
sequenceDiagram
    participant User as 用户
    participant UI as 首页反馈卡
    participant Store as PersonalizationStore
    participant Rule as V2 个性化算法
    User->>UI: 确认实际穿着、选择部位和五档冷热
    UI->>UI: 核对当前进行中的场景
    UI->>Store: 存储 V2ThermalRecord（含衣物ID和预测快照）
    Store-->>Rule: 重新载入/重播有效反馈
    Rule-->>UI: 下次推荐使用有界校准参数
    User->>UI: 可撤销最近一条反馈
    UI->>Store: 更新记录并重新计算
```

- V2 热感记录以 `cityId + date + sceneId + region` 避免同一场景同部位重复输入；历史最多保留一定条数。
- V1 历史反馈的语义不同，**不能被转换为 V2 实穿记录**。
- 当当前场景结束后，不应将新反馈自动绑定到已经结束的活动。若要补录，需要以后显式增加历史场景选择功能。

## 5. 实况模式与演示模式

`LocalStore`、`WardrobeStore`、`PersonalizationStore` 分别使用带 live/demo 后缀或前缀的 Preferences 桶。演示天气必须明确标记为模拟内容，切换模式不应把演示反馈混入实际反馈。

## 6. 时区与活动边界

- 当前主要业务面向中国地区，天气与活动使用 `Asia/Shanghai`、UTC+08:00 时间语义。
- 推荐仅考虑当前还未结束的活动；时间条件应以含偏移的 ISO 8601 瞬时值判断。
- 录入 `08:00–09:00` 这样的时段需要和日期、时区合成完整时间；避免手机系统时区不同导致错过活动。
- V2 对连续户外时段可按小时天气分段计算舒适度，但**不允许在没有更衣机会的同一户外段中凭空穿脱**。
