# Wearcast 第一步：V2.3 推荐核心移植与扩展天气适配

## 合并基线

- 主干：用户提供的 `Wearcast2.zip`，**不是**同伴的 `(2)(1)` ZIP。
- 同伴源码：`Wearcast2 (2)(1).zip` 中的纯 TypeScript 穿搭算法。
- 本阶段**只新增** `core/*.ts`、对应的 `entry/src/main/ets/domain/*.ts`、测试和本文档。**没有覆盖任何主干原有源码文件**，尤其没有修改 `Index.ets`、`WeatherClient.ets`、`WeatherDashboard.ets`、`WeatherTrendChart.ets`、`WardrobeStore.ets`、V1 `recommend.ts`、服务端或存储结构。
- 本阶段为**算法准备完成，UI 尚未启用 V2**。主页仍显示现有 V1 推荐；这是故意的，下一阶段才把实际衣柜属性与 UI 接通。

## 新增模块

| 模块 | 功能 |
| --- | --- |
| `layered-types.ts` | V2 Schema v2 类型、时段和天气扩展输入 |
| `garment-catalog.ts` | 55 个衣物子类及默认参数（本阶段尚未改衣柜录入 UI） |
| `layering.ts` | 旧衣柜转分层衣物、叠穿兼容检查 |
| `comfort.ts` | 相对冷热/防护成本（经验评分，非 PMV/PPD/clo） |
| `weather-exposure.ts` | **本次新增**：阵风、降雨、降雪等风险判断统一入口 |
| `outfit-planner.ts` | 同伴 V2.3 束搜索，输出全日穿脱/携带序列 |
| `layered-adapter.ts` | 将现有 V1 行程、天气及衣柜映射到 V2 |
| `plan-validation.ts` | 选中方案的冷/热/强风扰动评估 |
| `calibrate-comfort.ts` | 用户冷热反馈后有界更新偏好 |
| `garment-calibration.ts` | 同类单品相对保暖比较校准 |
| `partial-upper.ts` | 衣柜不完整时的仅上半身参考，不冒充全身规划 |

## 本次天气升级逻辑

1. **平均风和阵风分开**：持续风参与相对保暖估计；≥8 m/s 的短时阵风也触发需要防风保护的风险，但不会把阵风当作整小时的持续风。
2. **降水概率与降水量分开**：有逐小时预报降水量但概率不高时，仍提示防湿；`null` 不当作 `0`。具体衣物的防风、防雨功能只认用户确认的标记。
3. **雪天气象**：`snowfallCm > 0` 或天气代码支持雪的信号会增加鞋履防湿的偏好；天气代码只能提供风险提示，不伪造降雪深度。
4. **湿热和日照**：V2 原有的相对湿度、日照代理现在能从主干小时天气收到输入。仅明确白天时依据云量或 UV 推导保守的日照类别，UV≥6 时提示防晒，不从衣物名称推断 UPF。
5. **体感温度回退**：气温不存在但有体感温度时临时替代，并抑制额外的风寒、湿度与日照修正，防止重复计入；将该时段标记为低数据完整度。
6. **保留缺失性**：风速未知、降水概率未知，即使有其他风险信号，验证报告仍明确指出对应字段缺失。
7. **所有系数与阈值都是可调整的工程启发式参数，不是实穿验证结论。**

## 后续在 ArkTS 页面中启用的方法（本阶段未调用）

```typescript
import { adaptV1ToLayered } from '../domain/layered-adapter';
import { planLayeredOutfit } from '../domain/outfit-planner';

// req: 由 Index.ets 的 makeRequest(weather) 产生的现有 RecommendRequest。
// wardrobe: 当前 WardrobeStore 记录可以转换成 LegacyWardrobeItem[]。
const bridged = adaptV1ToLayered(req, wardrobe);
if (bridged.request !== null) {
  const candidate = planLayeredOutfit(bridged.request);
  // UI 按 candidate.status 决定 V2、局部穿搭或回退 V1。
  // 只有 status !== 'unavailable' 时才展示完整 V2 时间线。
}
```

### 启用 V2 前需要继续做的工作

- 当前 `WardrobeStore.WardrobeItem` 只含大类/薄中厚/明确的功能标签；下一阶段加**可选**分层角色、子类、保暖和体积字段，提供无损迁移和缺值回退，不能删除用户已有衣物或照片。
- `Index.ets` 当前仍调用 `recommend(req)`；下一阶段再加 V2 分支和 V1 降级策略，避免影响首页已实现的天气与固定导航。
- 目前推荐请求使用 `/v1/weather` 的天气快照；如果要把七天 `/v1/forecast` 的更多字段用于推荐，应在下一阶段按**城市、日期、时区和小时键**安全合并，不能直接用其他城市或过时缓存。
- 个人反馈校准与携带容量偏好尚未添加持久化表单；同伴的 AI 照片识别也**未**合入本阶段。
- 尚未完成 DevEco Studio / 真机编译验证。

## 测试

在项目根目录执行：

```bash
npm install
npm test
npm run check:sync
```

本次开发环境检查：138 项 Node 测试通过，0 失败；核心与 ArkTS 镜像源文件一致。新增专项测试 `tests/weather-enhancement-v2.test.mjs` 共 10 个，覆盖阵风、预报降水量、雪天、夜间、体感回退、缺字段及非法数值。
