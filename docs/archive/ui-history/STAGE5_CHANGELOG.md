# Stage 5 Changelog · Weather Intelligence

更新时间：2026-10-30

## 新增

- 扩展 `HourlyWeather`：体感温度、湿度、露点、阵风、风向、雨/阵雨/雪、天气代码、云量、能见度、UV、昼夜，并在日级摘要加入日照时长。
- 新增 `DailyWeather` 与 `WeatherEnvelope.daily`。
- 新增 `EnvironmentalAdvice`，把保暖、防风、防雨、透气、防晒和鞋履需求拆开。
- 新增空气质量模型与 `/v1/air-quality`。
- 新增 `/v1/forecast` 未来 7 天接口。
- 新增 `WeatherDashboard.ets` 天气看板。
- 首页 Weather Hero 增加降雨、湿度、阵风、UV 与“未来 7 天”入口。
- Demo 模式补齐丰富天气、7 天预报和空气质量。

## 推荐规则升级

- 保暖档位优先使用体感温度，缺失时回退实际温度。
- 强阵风可以独立触发挡风需求。
- 高湿且偏暖时增加透气/排汗建议，但不重复改变 thermal band。
- UV 高时增加防晒携带建议。
- 降雪触发适雨/防泼溅鞋履需求，不把纯降雪误写成必须撑伞。

## 兼容性

- `/v1/weather` 保持原路径与核心字段兼容。
- 新客户端遇到旧后端没有 `/v1/forecast` 时，可用 7 次 `/v1/weather` 组合基础预报。
- 空气质量为增强项，失败不阻断 Today 推荐。

## 自动化验证

- `npm test`：46 / 46 passed。
- `npm run check:sync`：通过。
- `npm run build:core`：通过。

新增测试覆盖丰富天气适配、7 天接口、空气质量接口、体感温度、阵风、高湿、UV、降雪，以及空气质量/日照真实接入 Stage 5 天气看板。
