# Wearcast V2 · Layered Outfit Planner（独立算法内核，v2.1 原型）

## 状态与适用范围

- 本次只新增算法与接口文件，不修改 ArkUI 页面、不更改旧推荐 API 或天气服务。
- `core/` 为 TypeScript 主源码；`entry/src/main/ets/domain/` 为按现有 `scripts/sync-core.mjs` 同步的镜像。
- Node 测试目前 50 项通过（包括原有 32 项 + 本次新增 18 项）。**未经 DevEco Studio / 真机编译验证**。
- 新算法目前**未取代** `core/recommend.ts`，也未接入「今天」页面。
- 热舒适为经验打分原型，**不是**实测 clo、PMV、PPD 或 ISO 9920 / ASHRAE 55 的合规实现；不得称为能确保用户全天“十分舒适”。

## 新增文件

| 文件 | 用途 |
|---|---|
| `core/layered-types.ts` | V2 结构化输入/输出接口（给 UI 同学约定的合同） |
| `core/layering.ts` | 旧衣柜字段升级为分层角色；版型和叠穿规则 |
| `core/comfort.ts` | 各场景上/下半身保暖需求、防护缺口的经验评估 |
| `core/outfit-planner.ts` | 场景状态搜索、穿脱转换、全日携带容量与动作优化 |
| `core/layered-adapter.ts` | 将旧 V1 个人行程/逐小时天气转换为 V2 输入 |
| `tests/layered-planner.test.mjs` | 冬季多层、公共场所限制、天气和行程转换测试 |
| `entry/src/main/ets/domain/...` | 同名算法文件的 ArkTS 域内镜像，供未来调用 |

## UI 同学需要提前固定的输出契约

入口：

```ts
import {planLayeredOutfit} from '../domain/outfit-planner';
import {LayeredOutfitPlan, PlanRequest} from '../domain/layered-types';

const output:LayeredOutfitPlan = planLayeredOutfit(input as PlanRequest);
```

输出的关键字段：

```ts
interface LayeredOutfitPlan {
  schemaVersion: 2;
  engineVersion: 'layered-v2.1-prototype';
  status: 'ok' | 'limited' | 'unavailable';
  wardrobeItemIds: string[];   // 全天需要的具体衣物 ID
  initialWornIds: string[];    // 出门时已经穿在身上的衣物
  initialCarriedIds: string[]; // 出门时携带的衣物
  timeline: Array<{
    sceneId: string;
    scene: string;
    startTime: string;         // ISO8601
    endTime: string;
    wornIds: string[];
    carriedIds: string[];
    putOnIds: string[];        // 到达该场景时按顺序穿上（从内到外）
    takeOffIds: string[];      // 到达该场景时按顺序脱下（从外到内）
    reason: string;
    comfort: {
      upperNeed: number;
      upperProvided: number;
      lowerNeed: number;
      lowerProvided: number;
      discomfort: number;      // 仅经验相对分数，非舒适概率
      protectionPenalty: number;
    };
  }>;
  peakDiscomfort: number;
  totalActions: number;
  warnings: string[];
}
```

### UI 设计必须避免的旧假设

- **不能**假设上装/外套/下装分别只能显示一件。请按 `wornIds` 显示任意合理数量的分层衣物。
- **不能**简单把 `putOnIds`/`takeOffIds` 当作某一件外套的开关。每个场景的动作可包含多个衣物 ID。
- **不能**把 `comfort.discomfort` 展示为 0–100% 的科学舒适度概率。
- `status='limited'` 时，必须展示 `warnings`；`unavailable` 时展示旧版通用推荐作为兜底。
- 图片和名称仍从 `WardrobeStore` 按 `id` 关联。算法不直接持有用户照片，不上传服务器。
- V2 目前尚未替换旧算法，UI 开发请用模拟的 `LayeredOutfitPlan` 开发分层展示，待集成测试通过再切换入口。

## 核心模型与限制

1. 每件衣物标记 `zone`（upper/lower/feet）和 `role`（skin/base/mid/insulation/shell/lowerBase/lowerOuter/lowerShell/shoes）。同为上装可以分别是保暖内衣、卫衣等层；两件外套也可以同时穿。
2. 通过内层体积之和与外层容纳能力 `maxInnerBulk` 检查叠穿可行性。数字为相对单位，必须由真实试穿/标签逐步校正，不能用来承诺尺寸合身。
3. 公共场所允许脱容易脱的外层；贴身衣物、普通下装及鞋默认需要私人更衣环境。`changeOpportunity='none'` 时不许调整。
4. 全天选中的衣物始终在身上或背包中；不允许中途凭空取到未携带的衣服。算法在所有场景检查背包容量。
5. 目标优先压低最差时段不舒适程度，再折中累计不适、穿脱次数和携带量。使用有界 Beam Search，因此**不保证全局最优**。
6. 防风、防雨和雨天适用只在用户明确确认标签时生效；缺乏防护会在对应场景加罚并输出警告。
7. 当前单场景温度模型、热阻叠加、活动调节为经验近似；尚未计入空气湿度、汗湿滞后、局部热舒适、太阳辐射和面料真实蒸发阻力。
8. 仅搜索有限衣物候选（上装 9、下装 4、鞋 2），过大的衣柜将给出“可能非全局最优”警告。

## 旧衣柜数据与 V2 层级的映射

`upgradeWardrobe(wardrobeItems)` 会读取原有 `category` + `warmth`：

- `top/薄款` 默认 `base`，`top/适中` 默认 `mid`，`top/厚款` 默认 `insulation`；
- `outer/防雨已确认` 默认 `shell`，其他 `outer` 默认 `insulation`；
- `bottom` 默认 `lowerOuter`；`shoes` 默认 `shoes`。

用户未来可手动设置新增的 `layerRole`（如 `skin`、`lowerBase`、`lowerShell`），用于准确表达保暖内衣、秋裤、防雨裤等情况。

**切勿仅凭衣服名称/图片自动判定功能属性。** 用户没有标注的挡风/防水功能保持 false。旧衣柜字段原样保留，无需迁移、修改已保存记录。

## 现有天气、行程桥接

`adaptV1ToLayered(recommendRequest, wardrobeItems, options)`：

- 只接受具体的 `personalized` 行程；通用模式继续使用 V1 通用参考。
- 室外时段按逐小时天气细分，细分后的连续室外时段不允许在中途换装。
- 室内温度 `cool/neutral/warm` 临时映射 18/22/26°C，允许通过 `options.indoorTemperatureC[segmentId]` 传入更准确值。
- 如果 `environment='mixed'`，**明确拒绝臆造室内/室外的切换时间**，UI 需要让用户拆成准确场景。
- 超过 3 小时未更新的天气会被拒绝；缺少风/雨/温度数据时生成有限建议及警告。

## 集成和分支管理

先在正式项目的 **`feat/layered-planner`** 分支进行：

1. 备份并确认当前正式工程已与 GitHub 同步；不要把朋友正在修改的 UI 文件覆盖掉。
2. 把更新包中的 `core/`、`entry/src/main/ets/domain/`、`tests/` 对应**新增文件**放入正式工程，附带本说明文档。
3. 运行 `npm test` 与 `npm run check:sync`。
4. 提交到你的算法分支，待 UI 同学完成页面后，通过 PR 集成；**不要直接把 V2 替换到 `Index.ets`**。
5. 集成前由 DevEco Studio 构建验证 ArkTS，并编写真实城市天气 + 实际衣柜 + 实际行程联调测试。

单测命令：

```powershell
npm test
npm run check:sync
```

注意：`npm test` 只能确认纯 TypeScript、Node 和已有后端测试通过，**不能代替鸿蒙 SDK 的静态检查或真机体验验证**。

## 下一个研发迭代

- 重新设计衣柜录入：叠穿角色、松紧和可穿脱性由用户确认；尽可能减少表单负担。
- 收集舒适度标注与个人反馈，校准分段保暖需求，逐步迁移到有依据的多层热阻模型。
- 支持详细室内外切换、储物柜/取衣路线、配饰和换鞋/洗涤状态。
- 增加用户指定替换某件单品后的重新优化，以及清晰的不确定性展示。

相关标准参考：ISO 9920:2007 针对服装组合的热阻与水蒸气阻力提供估算方法；本原型尚未实现该标准。
