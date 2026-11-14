> 本文档整理自 2026-10-31 的天气链路修复记录，保留部署参数、检查命令和历史响应验证方法。文中“Stage 5.1”和 61 项测试属于当时的阶段记录，不代表当前最新版本号或当前测试总数；当前测试结果以 [`../verification/TEST_SUMMARY.md`](../verification/TEST_SUMMARY.md) 为准。

# 天气服务部署与链路维护手册

请在当前 Wearcast 工程根目录（包含 `build-profile.json5`、`server/` 与 `package.json`）执行本手册中的命令。本手册只描述天气服务维护，不包含客户端或服务端源码。

## 1. 更新线上天气服务

2026-10-31 使用现有 Render 地址查询西安。单日接口返回 24 小时基础数据，阵风、湿度、UV 和降雪字段均未返回。预报与空气质量接口均返回 HTTP 400，错误信息为“未知接口”。原始响应快照见 [`../archive/verification-artifacts/api-snapshots/2026-11/render-before.json`](../archive/verification-artifacts/api-snapshots/2026-11/render-before.json)。

1. 将本包的 server 目录部署到客户端现有的天气服务。若使用 Render 并将服务根目录设为 server，启动命令为 npm start。若以工程根目录启动，使用 node server/index.mjs。运行环境为 Node.js 20 或更高版本。
2. 默认直接访问 Open-Meteo。使用中转时，天气与空气质量的完整上游地址分别配置为 OPEN_METEO_UPSTREAM_URL 和 OPEN_METEO_AIR_UPSTREAM_URL。自建中转需要鉴权时，设置 OPEN_METEO_RELAY_TOKEN，由代理为对应的自定义地址添加 X-Wearcast-Token。更换部署域名时同步修改 WeatherClient.ets 中的 API_BASE_URL。
3. 在工程根目录运行下面的命令。健康检查返回 stage5.1，脚本会输出三个天气接口的城市、天数、小时数，以及关键字段缺失、空值和有效值的数量。可选的第三个参数会保存 JSON。

```sh
node scripts/check-weather.mjs https://wearcast-weather.onrender.com cn-xian ./api-check
```

## 2. 天气字段与缓存处理

- 将降水概率、降水量、雨量、阵雨、雪量、阵风和 UV 对齐到小时起点之后的一小时。气温、湿度等瞬时字段仍取该时刻。上游多取次日以获得最后一个时段的结束值，对外仅返回请求范围。
- 逐字段检查实际值。旧服务没有给出的雨雪量保留为空。只有具备 24 个有效小时值才能算全天累计，实测 0 可正常展示。缺少字段、时段缺值和请求失败各有提示。
- 七天接口不受支持时，客户端并行请求逐日天气并按日期合并。保留成功日期、缺失日期和最早的数据更新时间。城市不受支持或服务端暂时失败时直接展示错误。
- 天气和空气质量独立请求、缓存、报错。打开看板、回到前台、跨北京时间午夜时检查缓存。30 分钟后重新请求，失败时可显示同城市、同模式、仍在 3 小时内且覆盖当前或未来日期的缓存。切换城市或模式时丢弃旧请求结果。
- 首页区分当前小时的湿度、阵风和全天最高降水概率、UV。纯雪提示防水鞋履，出现液态降水时才同时给雨具建议。小时 UV 缺失时，只有能确认出行时段与白昼重叠才回退到全天最高 UV。空气质量提醒与选择的日期对应。

## 3. 历史验证记录与复核

- 61 项自动测试全部通过。涵盖早晚通勤、23:00 至次日 00:00、缺值与有效零、旧接口部分或全部失败、断网保留缓存、缓存过期、城市与模式切换、跨天、纯雪和夜间出行。
- core 与鸿蒙 domain 副本同步检查通过。完整历史运行记录见 [`../archive/verification-artifacts/regression.log`](../archive/verification-artifacts/regression.log)。
- 在本地启动本包服务端后直连 Open-Meteo，西安单日返回 24 小时，七天返回 7 个日摘要和 168 个小时。降水概率、降水量、阵风、湿度、小时 UV 和降雪这六项在 168 小时均取得有效值。空气质量返回 168 行，其中 US AQI 有 130 个有效值，其余保留为空。四个接口的历史响应样本见 [weather.json](../archive/verification-artifacts/api-snapshots/2026-11/weather.json)、[forecast.json](../archive/verification-artifacts/api-snapshots/2026-11/forecast.json)、[airQuality.json](../archive/verification-artifacts/api-snapshots/2026-11/airQuality.json) 和 [health.json](../archive/verification-artifacts/api-snapshots/2026-11/health.json)。
- 鸿蒙页面逻辑在 Node 环境中以模拟网络与页面绑定做了回归。当前环境没有 DevEco Studio、鸿蒙 SDK 或真机，本次未编译、签名或安装 HAP。

在工程根目录复跑测试：

```sh
npm install
npm test
npm run check:sync
```

真机验收时，在 DevEco Studio 配置本机 SDK 和签名，安装后切换到真实天气模式，选择西安。检查日期条、末日 23:00 原始响应以及空气质量切换日期后的提示。随后在已有缓存时断网刷新，再切换城市与演示模式，确认页面保留缓存的标签和数据来源符合当前选择。

字段时间定义见 [Open-Meteo 小时参数文档](https://open-meteo.com/en/docs#hourly_parameter_definition)。
