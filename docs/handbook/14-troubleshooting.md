# 14 常见问题、定位方法与排障顺序

## 1. 编译 ArkTS 报错

**先看 `> hvigor ERROR: ArkTS Compiler Error`，而不是只看 WARN 数量。** 之前出现过的典型错误：

- `arkts-no-spread`：ArkTS 对普通对象展开等 TypeScript 写法有限制。请显式构造字段，确保兼容旧数据处理。
- `arkts-no-aliases-by-index`：不能使用 `SomeType['prop']` 这样的类型索引。先定义显式 `type` 或 `interface`，再引用。
- `arkts-no-obj-literals-as-types`：不能在字段类型中写内联对象字面量，改成单独接口。

**固定流程**：保存编译完整日志 → 定位具体文件行号 → 只修触发语法 → `npm run check:sync` / `npm test` → DevEco 重新编译。Node 测试通过不能替代 ArkTS 编译。

## 2. 首页显示 `--`，看板却有天气

- 查看当天 `/v1/weather` 与 `/v1/forecast` 是否来自**同一城市、同一模式**。
- 检查请求返回、`fetchedAt`、数据时段覆盖和实际字段是否为 `null`。
- 首页某小时没值，并不表示整个七天预报都没值；但不能把最近值无提示地冒充实时观测。
- 切城时需要丢弃失效异步请求，防止上个城市结果覆盖当前城市。

## 3. 添加活动后无法生成推荐

- 检查活动在 `Asia/Shanghai` 是否已经结束；系统时间和手机本地时区可能不同。
- 查看活动是 `indoor`、`outdoor` 还是 `mixed`；后者无法自动猜测切换时刻。
- 检查至少存在可用上装、下装、鞋履；不可用、重复 ID 或错误属性会被过滤。
- 检查天气是否过期（V2 桥接有新鲜度约束）、是否有有效的逐小时覆盖。
- 检查 `carryCapacityUnits` 与 `changeOpportunity` 是否让方案不可行。

## 4. AI 识别不可用

1. 手机端 `API_BASE_URL` 是否可达最新 `server`。
2. `GET /v1/garment-vision/status` 的 `enabled` 仅说明环境变量存在。
3. 服务器 `ARK_API_KEY` 与 `ARK_VISION_MODEL` 是否真实有效、可用且有额度。
4. 照片是否 JPEG/PNG/WebP、低于 4 MiB，是否由用户主动选取。
5. 429 说明可能超 IP 次数或并发限制；503 可能未配置；502 可能上游失败。

## 5. 衣柜照片失效

`WardrobeStore` 会复制照片到 `filesDir`。核对持久化路径、权限、文件是否被删除以及真实文件头；当前统一保存 `.jpg` 文件名，不代表图像已被转码成 JPEG。卸载应用后沙箱文件通常会随应用删除。

## 6. 无法在 HarmonyOS 4.2 手机安装

本项目现在 `compatibleSdkVersion=5.0.0(12)`。鸿蒙 4.2 不属于该最低兼容目标，**修改数字不等于可安装**；应评估应用包格式和运行模型是否支持设备、DevEco 与 SDK 版本、签名、架构和真实设备的兼容情况。若无法兼容，需另行规划 Android APK 或旧平台客户端，不宜为了这个问题覆盖稳定主线。

## 7. Node 测试有 2 组直接失败（ERR_MODULE_NOT_FOUND）

先执行 `npm install`。`tests/stage5-client.test.mjs` 和 `tests/weather-dashboard-ui.test.mjs` 需要项目内可解析的 `typescript` 模块；不能把“测试没有启动”当作业务逻辑断言失败。安装依赖后完整重跑 `npm test`，以最终 summary 为准。

## 8. 反馈似乎没有产生变化

检查是否是 V2 实际穿着确认、场景尚在进行、同场景同部位重复录入、是否使用了同一模式、该衣物/场景是否还有效。校准调整刻意设置了上限，且搜索结果可能因候选离散而没有肉眼可见的变化。
