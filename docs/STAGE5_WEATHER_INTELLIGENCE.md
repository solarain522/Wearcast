# Wearcast Stage 5 · Weather Intelligence

更新时间：2026-10-30

## 1. 阶段目标

Stage 5 把 Wearcast 的天气层从“温度 + 风 + 降雨”扩展为可服务穿衣决策的 **Weather Intelligence**：

1. 首页继续只呈现最重要的天气信号，不把天气 App 的全部指标堆到首屏；
2. 新增“天气看板”，查看当天逐小时与未来 7 天；
3. 推荐算法使用更多环境参数，但避免重复计算体感温度已经包含的风、湿度与辐射影响；
4. 空气质量用于户外活动提醒，不直接改变保暖厚度；
5. 未来 7 天只给“天气驱动的穿衣趋势”，不伪造用户尚未设置的未来行程。

## 2. 数据来源与接口

天气仍由 Wearcast Node 代理访问 Open-Meteo Forecast API。Stage 5 新增：

### 逐小时天气

- `temperature_2m`
- `apparent_temperature`
- `relative_humidity_2m`
- `dew_point_2m`
- `precipitation_probability`
- `precipitation`
- `rain`
- `showers`
- `snowfall`
- `weather_code`
- `cloud_cover`
- `visibility`
- `wind_speed_10m`
- `wind_direction_10m`
- `wind_gusts_10m`
- `uv_index`
- `is_day`

### 日级天气

- 天气代码
- 最高/最低温度
- 最高/最低体感温度
- 最大降雨概率
- 累计降水、降雨、降雪
- 最大风速、最大阵风
- 最大 UV
- 日照时长
- 日出、日落

### 空气质量

新增 `/v1/air-quality`，通过 Open-Meteo Air Quality API 获取：

- US AQI（明确采用美国 AQI 口径，不与中国 AQI 混写）
- PM2.5
- PM10
- NO₂
- O₃

空气质量数据只用于户外时长/环境提示，不用于推高或降低保暖档位。

## 3. Wearcast 内部单位

| 字段 | 内部单位 |
|---|---|
| 温度 / 体感 / 露点 | °C |
| 风速 / 阵风 | m/s |
| 相对湿度 / 云量 | 0–100 |
| 降雨概率 | **0–1** |
| 降水 / 雨 / 阵雨 | mm |
| 降雪 | cm |
| 能见度 | m |
| UV | index |
| 风向 | degree |

Open-Meteo 的降雨概率为 0–100%，代理层统一转换为 0–1。UI 只有在显示时乘以 100。

## 4. 推荐算法边界

### 4.1 穿多少：优先体感温度

如果时段有 `apparentTemperatureC`，保暖档位使用体感温度；缺失时回退实际气温。

由于体感温度已经综合风、湿度和太阳辐射等因素，本阶段 **不再把风/湿度重复加减到保暖档位**。

### 4.2 穿什么：环境属性独立决定

- 阵风/风速 → 是否优先挡风外层；
- 高湿且偏暖 → 优先透气/排汗材质；
- 降雨/强降雨 → 防雨外层、雨天鞋、雨具；
- 降雪 → 防水/防泼溅鞋履与外层，不默认等于“撑伞”；
- 高 UV → 防晒用品/遮阳帽；
- 空气质量 → 户外活动提醒，不改变保暖档位。

新增推荐输出 `environmentAdvice`，把 thermal / wind / rain / breathability / sun / footwear 分开表达。

## 5. 服务端 API

### `GET /v1/weather?cityId=...&date=YYYY-MM-DD`

兼容旧接口，返回当天丰富逐小时数据，并带当天 `daily` 摘要。

### `GET /v1/forecast?cityId=...`

返回未来 7 天丰富逐小时 + 日级天气。

### `GET /v1/air-quality?cityId=...`

返回未来数天空气质量逐小时数据。

客户端 `WeatherClient.readForecast()` 对旧后端的 400/404 未知接口提供兼容回退：逐日调用 `/v1/weather` 组合成基础 7 天预报。该兼容路径无法补出旧服务没有返回的丰富指标。

## 6. 天气看板

从首页 Weather Hero 进入“天气看板”。当前结构：

1. 未来 7 天选择条；
2. 选中日期天气摘要；
3. 降雨、湿度、阵风、UV、能见度、日出日落；
4. 逐小时天气（UI 每 3 小时抽样，算法仍用完整小时数据）；
5. 露点、平均云量、主风向、累计降水/降雪、日照时长；
6. 空气质量（US AQI、PM2.5、PM10、NO₂、O₃；独立环境提醒）；
7. 仅基于天气的穿衣趋势。

未来日的“穿衣趋势”明确标注不包含未来真实行程和临时排除，避免伪装成完整推荐。

## 7. 首页联动

首页 Weather Hero 新增四个紧凑指标：

- 降雨概率；
- 湿度；
- 阵风；
- UV。

首页仍把“穿哪套 / 带什么 / 下一次增减”作为主任务，天气看板属于二级查看，不把大量气象参数挤入 Today 首屏。

## 8. Demo 与降级

DemoWeather 已补齐 Stage 5 丰富字段、7 天预报和空气质量。

Live 模式：

- `/v1/forecast` 暂不可用时尝试旧 `/v1/weather` 兼容组合；
- 空气质量失败不会阻断穿衣推荐；
- 丰富字段缺失时，推荐回退旧温度/风雨规则，不能把未知当作 0。

## 9. 部署要求

客户端当前生产基地址仍为 `https://wearcast-weather.onrender.com`。要真正获得 Stage 5 丰富数据，必须把本项目 `server/` 的 Stage 5 代码重新部署到该 HTTPS 服务。

仅更新 HAP、但不更新线上 Node 服务时：

- 今日天气可能仍只能拿到旧字段；
- 7 天看板会尝试兼容回退；
- `/v1/air-quality` 无法使用；
- UV、湿度、阵风等丰富指标可能显示暂无。

## 10. 验证边界

本环境已完成 Node / TypeScript 自动化回归和 core/domain 同步检查，但没有 DevEco Studio / HarmonyOS SDK，新增 ArkUI 天气看板仍需在目标开发机重新执行 `CompileArkTS` 与 `PackageHap`。
