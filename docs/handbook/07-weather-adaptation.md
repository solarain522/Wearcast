# 07 天气服务、逐小时适配与环境风险

## 1. 目的和数据来源

`server/index.mjs` 调用 Open-Meteo 天气及空气质量 API；`server/adapter.mjs` 把上游字段转换为 Wearcast 统一结构。客户端通过 `WeatherClient.ets` 获取，不直接暴露服务端模型密钥。天气依赖对穿搭规划很重要，但应用不是对天气再预测一次。

## 2. 核心字段映射

| Open-Meteo 上游 | Wearcast | 单位/作用 |
|---|---|---|
| `temperature_2m` | `temperatureC` | °C，主要冷热输入 |
| `apparent_temperature` | `apparentTemperatureC` | °C，气温缺失时受控回退 |
| `relative_humidity_2m` | `relativeHumidityPct` | 0–100，高温闷热经验修正 |
| `wind_speed_10m` | `windSpeedMs` | m/s，室外持续风 |
| `wind_gusts_10m` | `windGustMs` | m/s，防风外层风险 |
| `precipitation_probability` | `precipitationProbability` | 上游百分数 /100，0–1 |
| `precipitation`、`rain`、`showers` | `precipitationMm`、`rainMm`、`showersMm` | mm/小时，防雨依据 |
| `snowfall` | `snowfallCm` | cm/小时，雪况依据 |
| `weather_code` | `weatherCode` | 雪风险判定辅助 |
| `cloud_cover`、`is_day`、`uv_index` | `cloudCoverPct`、`isDay`、`uvIndex` | 定性日照与高 UV 提示 |
| `visibility`、`dew_point_2m` | `visibilityM`、`dewPointC` | 展示及扩展属性 |

服务器还返回七天 `DailyWeather` 摘要和独立的 `AirQualityEnvelope`。空气质量（US AQI、PM2.5、PM10、NO₂、O₃）用于户外环境提示，不直接改变保暖厚度。详情见 `server/adapter.mjs`、`core/models.ts`。

## 3. 关键数据处理

1. Open-Meteo 部分降水量、概率和阵风是“过去一小时”统计。代码在 `adaptOpenMeteo()` 中使用 `i+1` 的值对齐 Wearcast 显示的区间 `[time_i,time_i+1h)`；缺少下一时刻或不连续时返回 `null`。
2. 校验上游单位与时间顺序（包括 `Asia/Shanghai`）；不合法字段不应悄悄当作有效值。
3. 请求当地预报的“今天至未来第 6 天”，按服务器中国时间解释日期。
4. `LayeredHome` 验证预报 `cityId`、模式、时区、获取时间和必要户外小时覆盖；否则使用已有当日天气而不是错误城市或过期数据。
5. `isDay=false` 时不因残留 UV 值误判太阳辐射；云量/UV 仅形成幅度受控的经验日照分类。

## 4. 风雨雪的规则实现

`weather-exposure.ts` 当前逻辑：室外持续风 ≥5 m/s（骑行 ≥3.4 m/s）或阵风 ≥8 m/s 时视为有风风险；雨/阵雨、总降水量正值、雪风险或降水概率 ≥0.4 均触发湿天气评估。小时液态降水 ≥5 mm 时优先防雨外层，不依赖雨伞；纯雪不视为降雨。室外白天 UV ≥6 提示防晒。阈值为应用启发式，不是气象预警标准。

这些是项目经验规则，**不是极端天气安全阈值**。例如只有较强阵风也会提示防风衣物，但不会直接等同于持续大风带来的降温幅度。

`outfit-planner.ts` 的候选池预筛选另使用较宽松的湿天气/风条件，以便防护单品进入候选；不要将“进入候选”与“最终风险惩罚触发”当成完全相同的规则。

## 5. 天气看板展示

- `WeatherDashboard.ets`：逐日摘要、当天小时指标、天气条件和空气质量。
- `WeatherTrendChart.ets`：Canvas 自绘温度曲线、最高/最低值参考虚线、蓝色降水柱；**降水柱上不再堆叠数字标签**，详细降水量通过其他字段查看。
- `WeatherHero.ets`：首页天气摘要和关键补充指标；缺失时显示缺失标记，不应假造 0。
- 页面导航栏置于滚动内容之外，避免下滑时找不到返回操作。
- 未来七天的穿衣趋势只由天气数据驱动，不包含用户尚未创建的未来行程，不应称为完整日程推荐。

## 6. 缓存和故障策略

当前服务端 `fetchRange`/`fetchAirQuality` 使用内存缓存（约 **30 分钟 TTL**）、同请求并发合并、最多两次上游尝试、每次约 **5 秒**超时；上游失败时可能返回仍在允许窗口内的旧缓存（约 180 分钟）。`server/index.mjs` 有每 IP 约 30 次/分钟的基础限流。

**限制**：内存缓存重启即失效；每个服务实例的内存限流不等于跨实例全局配额；服务端线上可用性、HTTPS 证书及上游许可证应在实际部署环境验证。

## 7. API 与测例

- `GET /v1/weather?cityId=...&date=YYYY-MM-DD`
- `GET /v1/forecast?cityId=...`
- `GET /v1/air-quality?cityId=...`

历史接口响应样本见 [weather.json](../archive/verification-artifacts/api-snapshots/2026-11/weather.json) 与 [forecast.json](../archive/verification-artifacts/api-snapshots/2026-11/forecast.json)；这些样本只用于追溯，不代表当前线上当日数据。
