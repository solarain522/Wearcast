# UI Stage 6｜天气看板改版交接说明

> 2026-11-12 · 基于已成功运行的 UI Stage 5 ArkTS Compile Fix 版本改造。此文档只覆盖鸿蒙天气看板 UI，不改变后端或推荐规则。

## 快速浏览

入口：首页天气 Hero → 查看天气看板。

- **日期**：顶部横向滑动的未来 7 天卡片，点击更换图表日期。
- **概况**：天气状况、最高 / 最低气温、降水概率、体感温度、数据更新信息。
- **逐小时趋势图**（新）：单 Canvas、4 种模式：`综合`（温度 + 降水柱）、`体感`、`降水`（概率 + 降水柱）、`风`（风速 + 阵风）。
- **选中时段**（新）：拖动滑杆，每条可用逐小时预报记录可选；图表的竖向焦点线与下方详细读数同步变化。
- **更多指标 / 空气质量**（新）：默认折叠，可按需展开查看低频指标。
- **穿衣趋势**：仍依据天气预报，无个人行程、衣柜匹配；首页推荐是个性化方案。

## 文件与数据绑定

| 文件 | 工作内容 |
|---|---|
| `entry/src/main/ets/components/weather/WeatherDashboard.ets` | UI 容器，天气/AQI 摘要、指标切换、日期选择、折叠和状态联动 |
| `entry/src/main/ets/components/weather/WeatherTrendChart.ets` | 绘制与刻度，`@Prop hours / mode / focusIndex`，自动响应输入及宽度变化 |
| `tests/weather-dashboard-ui.test.mjs` | 四模式映射、数值与单位约定、空缺小时等回归检查 |

`WeatherDashboard` 对 `Index.ets` 暴露的 Props / 回调**未变**：`forecast`、`airQuality`、`regionLabel`、`selectedDay`、`referenceDate`、各加载错误与加载状态、`onBack`、`onRefresh`、`onSelectDay`。业务侧无需重新接线。

## 图表口径

- 温度：`HourlyWeather.temperatureC`（°C）。
- 体感：`HourlyWeather.apparentTemperatureC`（°C）；实际温度为对比虚线。
- 降水概率：`HourlyWeather.precipitationProbability * 100`（%）；null 维持缺失，0 表示已确认的零概率。
- 降水量：`HourlyWeather.precipitationMm`（mm / 小时条目），蓝色柱，独立的柱高比例；说明文案额外提供当天最大的逐小时降水量。
- 风：`HourlyWeather.windSpeedMs`、`windGustMs`（m/s）。
- 每条折线遇到 `null` 会断开，不补 0；缺少整天小时数据时给出可读提示。
- Canvas 默认使用 220vp 高度，`onAreaChange` 获取真实宽度并重绘；绘图不依赖固定 375px 屏幕。

## 推荐本地验收流程

1. 用 DevEco Studio 打开 `w/Wearcast-main`，Clean Project → Rebuild Project。
2. 选择有完整逐小时数据的城市，进入天气看板，查看综合模式温度曲线与蓝柱。
3. 依次切换体感、降水、风；滑动焦点到 00:00、12:00、23:00（存在的小时），核对快照与图表。
4. 切换未来 7 天，每天的曲线、当天温度/AQI 需要同步。
5. 展开低频天气和 AQI，验证缺失字段是否呈现 `--`，而非 0。
6. 检查小屏、字体放大、系统返回、页面滑动、弱网及缓存。

## 本环境验证记录

- `npm test`：68/68（含本轮 4 项新增逻辑/源码测试）。
- `npm run check:sync`：通过。
- **DevEco Studio 实际编译 / 设备绘制 / 动画体验**：本环境不能运行，必须由接收方本地验证。

## 团队日志

完整设计取舍、改动清单、验收与风险同步记录在 [`../../Wearcast-Plan/24-ui-stage6-weather-dashboard.md`](../../Wearcast-Plan/24-ui-stage6-weather-dashboard.md)。
