# Wearcast 衣柜细分类升级（2026-10）

## 使用方式

打开「衣柜」→「添加衣物」→ 选择大类 → 选择具体种类 → 选择厚度和内衬，完成保存。具体种类包括 12 种上装、11 种外套、20 种下装、7 种鞋履、5 种配饰。衣柜卡片会展示细分类和非普通内衬。 

这些选项**参与 V2.3 分层算法的真实计算**：分类与厚度决定默认相对保暖值、体积、透气度和覆盖比例；具体款式还决定叠穿层级、可容纳的内搭厚度（如适用）；内衬带来额外保暖、体积和透气性调整。算法会把不同衣物放进全天规划，并可因不同时段条件而选出不同的裤子。

**相对保暖值来自经验默认参数，未经过系统的人体热舒适实验校准，也不是 clo、热阻或温度值。** 不同品牌/织法/克重/湿度/合身程度等均会改变实际表现。可在衣柜「设置叠穿层级与保暖参数」手动修正，也可通过原有体感反馈机制逐步优化偏好。

## 典型裤子默认相对保暖值（适中厚度，无额外内衬）

| 类型 | 值 | 类型 | 值 |
| --- | ---: | --- | ---: |
| 亚麻长裤 | 0.96 | 西装裤 | 1.08 |
| 休闲棉质长裤 | 1.26 | 牛仔长裤 | 1.51 |
| 卫裤 | 1.64 | 灯芯绒长裤 | 1.73 |
| 抓绒长裤 | 2.23 | 棉裤/滑雪保暖裤 | 2.72 |

厚度校正：薄款 ×0.76、适中 ×1、厚款 ×1.27；内衬（额外加和）：普通 0、薄内衬 +0.22、加绒 +0.74、夹棉 +0.98。体积有对应校正，但这些值都是相对参数。

## 数据兼容性和计算优先级

- 新字段：`subtypeId?: string`、`liningId?: string`。历史记录无这些字段仍可以正常读取，不强制迁移。
- 历史未细分衣物使用原有厚度默认值（薄 0.75、适中 1.45、厚 2.35），避免旧衣柜推荐突然变化。
- 已有手工输入的 `warmthUnits`、`bulk`、`maxInnerBulk`、`carryUnits`、`breathability`、`armCoverage`、`legCoverage`、`footCoverage` 和 `layerRole` 优先于新增默认估算。
- 雨天适用、挡风、防雨、正式着装等标记仍需用户确认；名称叫“雨裤”或“冲锋衣”不会自动声称有防水或防风能力。
- 配饰只支持细分类录入，暂未作为单品参与 V2.3 舒适度计算。
- V1 旧类别级兜底推荐没有更换为 V2.3 的分类模型；在完整 V2.3 推荐可用时，新分类才直接影响组合搜索。

## 代码位置

- `core/garment-catalog.ts`、`entry/src/main/ets/domain/garment-catalog.ts`：分类与参数，镜像需保持一致
- `core/layering.ts`、`entry/src/main/ets/domain/layering.ts`：WardrobeItem → LayerGarment 映射
- `core/layered-types.ts`、`entry/src/main/ets/domain/layered-types.ts`：可选的细分字段
- `entry/src/main/ets/data/WardrobeStore.ets`：本地存储扩展
- `entry/src/main/ets/components/WardrobePage.ets`：衣柜录入界面
- `tests/garment-subtypes.test.mjs`：回归测试、新裤型效果和完整规划验证

## 测试

在项目根目录运行：`npm test` 和 `npm run check:sync`。Node/TypeScript 测试通过不等同于 ArkTS/鸿蒙编译；须在 DevEco Studio 中执行 Build → Clean Project、Build Project 并验收衣柜录入流程。
