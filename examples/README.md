# 契约样例

本目录是**重新生成的测试数据**，并非上传材料中未包含的原始 examples 目录，也不代表实时天气。

- `weather-response.json`：`GET /v1/weather` 的 200 JSON 封装示例。标记为 demo。
- `recommend-request.json`：本地纯函数输入，含三个用户明确给定的场景。
- `recommend-response.json`：当前 `core/recommend.ts` 对上述输入的实际输出。
- `feedback.json`：反馈对象形状。
- `rule-config.json`：当前 v0 阈值的文档镜像（运行时集中配置在 `core/config.ts`）。

所有示例中的时间和气温均为人为构造。运行 `npm test` 检查算法测试；修改契约后同步更新示例。

## Weather Intelligence Stage 5 examples

- `stage5-forecast-response.json`: rich hourly weather + daily summary example. Internal rain probability is already normalized to 0–1.
- `stage5-air-quality-response.json`: AQI / PM2.5 / PM10 / NO₂ / O₃ example. Air quality is used for outdoor advice, not clothing warmth.
