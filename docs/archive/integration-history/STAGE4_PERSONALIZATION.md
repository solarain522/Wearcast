# Wearcast V2 第四阶段：真实穿着反馈、衣物校准与快速活动

## 基线和本次边界

基于第三阶段已验证的 `Wearcast2` 工程。**不替换**天气看板、首页 V2 展示、V1 兜底、已有活动编辑、WardrobeStore v1 的衣物数据/照片。

1. **今天 → V2 穿搭卡片下方 → 记录实际穿着感受**：按部位（整体、躯干、手臂、腿部、脚部）和冷热五档记录。明确确认「实际按推荐穿着」，且该方案至少有一段已开始，才允许保存。相同日期 / 城市 / 场景 / 部位只记录一次；误填时撤销后再提交。
2. **衣柜 → 衣物保暖对比**：只比较可用、相同身体区域和相同穿衣层级的两件真实衣物；需要用户确认“相似环境、单件交换”，选择哪件更暖及差异程度。原照片、用户填写的厚度、保暖数值都不被直接覆盖。
3. **安排 → 今天 → 快速填写今日状态**：明确选择室内/室外、活动强度、室内冷热。系统找出北京时间当日**空闲的未来 30–60 分钟**并新增一段可编辑活动，不覆盖现有安排、不猜测混合环境的切换时刻。需要全天安排时可多次添加或使用既有编辑器（最多三段）。
4. **本地历史保存**：`PersonalizationStore.ets` 使用 `wearcast_personal_v2_live` / `wearcast_personal_v2_demo` 两个独立的 Preferences bucket。`LocalStore`、V1 反馈、衣柜和照片仍保留原格式；「清除本机全部资料」会清除新 bucket。冷热与衣物比较均支持撤销最后一条。

## 核心数据流

```
真穿着反馈 → recordV2Thermal → 存历史 → thermalCalibrationFromHistory
衣物比较   → recordV2GarmentComparison → 存历史 → garmentCalibrationFromHistory
        ↓
planLayeredHome(req, items, forecast, v2Personalization)
        ↓
LayeredAdapterOptions.thermalCalibration / garmentCalibration
        ↓
planFromLocalWardrobe → outfit-planner.ts → 首页真实衣柜 V2 分层结果
```

校准值是**相对保暖需求和衣物保暖估计**，不是医学体温、PMV/PPD 或客观 clo。校准增量来自同伴 V2 算法，且有上限。历史 JSON 做基础合法性校验、去重和长度限制；衣物删除或更改穿衣层级后，相应过期比较会自动跳过，避免导致规划器失效。保存失败不更新首页的个性化状态。

## 合并方法

把增量包里的文件按路径合并到已完成第三阶段的工程根目录，或从该阶段基线执行 `git apply Wearcast_V2_stage4_personalization.patch`。不要拿同伴旧版 `Index.ets` 覆盖主工程。安装补丁前备份本地用户代码；如有自行修改的 Index 或 WardrobePage，建议先查看 `.patch` 再决定是否人工合并。

## 测试结果 / 环境限制

- Node TypeScript 算法与源文件约束测试：待交付脚本运行结果为准。
- `npm run check:sync`：两份 TS 算法源码与 ArkTS 镜像保持同步。
- 本环境没有 HarmonyOS SDK/DevEco Studio 的 ArkTS 编译器，**没有做鸿蒙真机构建**；用户在 DevEco Studio 完成构建后需要手工验收 UI。
- 自动化测试不能证明用户体感准确性。真实体验前请先验证模拟/实况数据桶隔离，以及删除衣物后比较历史的行为。

## 后续第五阶段

衣物照片 AI 识别（服务端安全配置、用户许可和图片最小化传输）、衣柜缺项的部分推荐展示、实穿反馈评测与换衣候选方案。AI 识别不允许自动把图片推断出的“看起来防雨”当作用户确认的防水性能。
