# 03 源码文件与维护入口索引

本索引按本次上传工程的真实路径编写。`core/` 与 `entry/src/main/ets/domain/` 当前通过同步校验，**算法修改以 `core/` 为准**，不要只改 ArkTS 副本。

## 1. 核心推荐模块

| 文件 | 公开入口/职责 | 维护提示 |
|---|---|---|
| `core/models.ts` | V1 请求、天气、活动、建议、反馈及本地状态模型 | 数据字段修改须与 UI/API 同步 |
| `core/recommend.ts` | `recommend()`：类别级基础推荐 | V2 失败时兜底，不得误标为 V2 |
| `core/layered-types.ts` | V2 衣物、场景、偏好、计划及验证报告 | 明确相对单位与 schema 2 |
| `core/garment-catalog.ts` | `GARMENT_SUBTYPES`、`GARMENT_LININGS`、子类默认估计 | 55 子类（12/11/20/7/5） |
| `core/wardrobe-v2.ts` | `prepareWardrobeForV2()` | 旧衣柜兼容、属性校验、可用状态 |
| `core/layering.ts` | 分层顺序与叠穿兼容 | 关注层级与内层容纳能力 |
| `core/comfort.ts` | `assessComfort()` | 非标准化经验热舒适相对损失 |
| `core/weather-exposure.ts` | `weatherExposure()`、`protectionForZone()` | 风、阵风、雨雪、UV 风险 |
| `core/layered-adapter.ts` | `adaptV1ToLayered()` | V1 行程和天气到 V2 场景，混合时段拒绝臆造 |
| `core/outfit-planner.ts` | `chooseCatalog()`、`planLayeredOutfit()` | 候选池、束搜索、携带及穿脱约束 |
| `core/plan-validation.ts` | `validatePlannedOutfit()` | 既定方案的冷/热/风敏感性 |
| `core/layered-service.ts` | `planFromLocalWardrobe()` | 真实衣柜规划入口 |
| `core/layered-home.ts` | `planLayeredHome()` | 校验预报新鲜度、V2/局部/基础路径选择 |
| `core/layered-alternatives.ts` | `findV2Alternatives()` | 排除单品重新规划至多 3 套可行备选 |
| `core/partial-upper.ts` | `planPartialUpper()` | 衣柜不完整时的上装局部参考 |
| `core/calibrate-comfort.ts` | `applyThermalFeedback()` | 有界的整体/区域冷热调整 |
| `core/garment-calibration.ts` | `recordGarmentComparison()` 等 | 两件真实衣物相对保暖比较 |
| `core/personalization-v2.ts` | 反馈记录/撤销、历史重播、快速日程 | 模式独立与校准边界 |
| `core/field-benchmark.ts` | `auditSavedThermalFeedback()` | 真实反馈分歧审计，不能代替科学准确率 |
| `core/calibration.ts` | V1 场景级反馈校准 | 不与 V2 历史混用 |
| `core/wardrobe-match.ts` | V1 衣柜匹配 | V1 兜底使用 |
| `core/validation.ts` | 时间/请求及约束校验 | 中国时间和跨日规则 |
| `core/config.ts` | 规则与类别配置 | 调参后更新测试及文档 |

## 2. 鸿蒙客户端

| 文件 | 责任 | 相关风险 |
|---|---|---|
| `entry/src/main/ets/pages/Index.ets` | 顶层状态机、页面导航、切城、刷新、V1/V2 计划、反馈处理 | 文件较大（约 1462 行），修改需回归全页 |
| `components/today/TodayOverview.ets` | 首页信息构成与基础推荐展示 | 注意降级文案 |
| `components/today/LayeredPlanCard.ets` | V2 出门穿着、携带与穿脱时间线 | 真实衣物名称/照片、下一步行动 |
| `components/today/PartialUpperCard.ets` | 上装局部参考展示 | 不展示虚构鞋裤 |
| `components/today/V2FeedbackCard.ets` | 五档、分身体部位冷热反馈 | 仅当前进行中的场景可绑定 |
| `components/today/WeatherHero.ets` | 首页天气摘要 | 缺测值显示与状态刷新 |
| `components/schedule/ScheduleOverview.ets` | 活动日程总览 | 时段与全天计划一致 |
| `components/schedule/QuickActivityCard.ets` | 每日快速活动录入 | 避免与已有活动重叠 |
| `components/SegmentEditor.ets` | 活动时间滚轮及编辑 | 本地草稿与保存同步 |
| `components/WardrobePage.ets` | 衣柜/照片/细分类/AI 识别 | 不能自动写入未确认的属性 |
| `components/GarmentCompareCard.ets` | 衣物保暖比较 | 相近条件、同角色比较 |
| `components/weather/WeatherDashboard.ets` | 未来七天、逐小时天气、空气质量 | 顶部导航固定、交互与加载态 |
| `components/weather/WeatherTrendChart.ets` | Canvas 温度曲线、极值参考线、降水柱 | 字号使用 `vp`、避免标签过多 |
| `components/profile/ProfileOverview.ets` | 个人偏好、模式、隐私说明 | 隐私声明需反映 AI 上传和定位 |
| `data/WeatherClient.ets` | 远程天气、预报、空气质量与解析 | `API_BASE_URL`、同城/同模式校验 |
| `data/RegionClient.ets` | 地区树与搜索请求 | 兼容缺少全国目录的后端 |
| `data/LocationService.ets` | 单次定位 | 权限与设备系统能力 |
| `data/LocalStore.ets` | 个人资料、日程、V1 推荐、缓存 | live/demo 独立存储 |
| `data/WardrobeStore.ets` | 衣柜元数据和本地照片拷贝 | 文件/JSON 一致性、照片路径 |
| `data/PersonalizationStore.ets` | V2 冷热反馈和衣物比较历史 | 每模式隔离和撤销 |
| `data/GarmentVisionClient.ets` | 选择图片编码与服务端请求 | 4 MiB、JWT/鉴权尚未完善 |
| `ui/UiTokens.ets` | 颜色、字号、圆角、间距 | UI 变更尽量统一 Token |
| `entryability/EntryAbility.ets` | ArkUI UIAbility 生命周期入口 | Context、异常处理 |

## 3. Node 服务端与脚本

- `server/index.mjs`：HTTP 路由、缓存、Open-Meteo 上游获取、错误响应、限流。
- `server/adapter.mjs`：天气/空气质量上游格式、单位、小时窗规范化。
- `server/catalog.mjs` + `server/regions.json`：全国地区数据或六城市回退。
- `server/garment-vision.mjs`：图像文件验证、限额、第三方视觉请求、结果整理。
- `scripts/sync-core.mjs`、`scripts/check-sync.mjs`：TS 到 ArkTS 镜像的一致性。
- `scripts/build-regions.mjs`：生成地区目录；部署前检查文件存在与完整性。
- `scripts/field-benchmark.mjs`：对明确提供的本地实穿数据做离线分析。
- `tests/*.test.mjs`：Node 算法、服务端、UI 源码契约的自动测试。

## 4. 常见改动路线

| 目标 | 优先修改 | 同步核对 |
|---|---|---|
| 调整推荐规则 | `core/outfit-planner.ts`、`comfort.ts` | `domain/`、测试、方案说明 |
| 新增气象参数 | `server/adapter.mjs`、`core/models.ts` | `WeatherClient.ets`、桥接、图表 |
| 变更衣柜录入 | `WardrobePage.ets`、`WardrobeStore.ets` | `wardrobe-v2.ts`、旧数据兼容 |
| 修改首页结构 | `TodayOverview.ets`、`LayeredPlanCard.ets` | `Index.ets` 中的状态/回调 |
| 更新接口 | `server/index.mjs`、`examples/` | 客户端数据解析与测试 |
| 改进隐私 | `GarmentVisionClient.ets`、`server/garment-vision.mjs` | `ProfileOverview.ets`、同意流程 |
