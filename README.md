> **2026-10-31 豆包识别更新**：视觉模型服务端改为火山方舟豆包 API，按 [`docs/DOUBAO-SETUP.md`](docs/DOUBAO-SETUP.md) 配置和本地测试；未进行真实模型调用或 DevEco 编译验收。

> **2026-10-30 UI 更新**：已接入每日首次打开的全屏状态选择、逐小时气温分段、时段多选，以及 V2.3 真实衣柜分层穿搭显示（含条件式室内穿脱、压测与显式体感调整）。原「安排」和 V1 类别参考仍保留。详见 [`docs/QUICK-START-AND-LAYERED-UI.md`](docs/QUICK-START-AND-LAYERED-UI.md)。已通过 97 项 Node 测试，但 ArkUI **尚未经过 DevEco 构建和真机测试**。下文旧版「实现状况」为历史基线，新增进展以此说明为准。

# Wearcast · 鸿蒙天气与行程驱动穿衣规划应用

**源码草案 v0.1.0（2026-10-29）**。项目正式名称为 **Wearcast**，原规划文档中名称「穿晴」已替换于本工程附带的参考文件。`schemaVersion=1`、`ruleVersion=cq-rules-0.1` 为沿用原数据契约的版本标识。

这是一份可以开始联调的**源码工程**，含 ArkUI 页面、纯 TypeScript 推荐/反馈规则、Node 天气代理、自动化测试及人为构造的样例。已在本环境通过 Node 核心逻辑和服务端自动测试；**鸿蒙工程尚未在 DevEco Studio/SDK/真机编译或安装验证，公开发布和真实天气调用也未验证**。

## 包含哪些文件

```text
Wearcast/
├─ core/                         纯 TS 可解释推荐引擎、约束/校验、反馈校准
├─ entry/src/main/ets/
│  ├─ pages/Index.ets            今天、安排、我的、首次引导、编辑及反馈
│  ├─ data/LocalStore.ets        ArkData Preferences，live/demo 隔离
│  ├─ data/WeatherClient.ets     只向自建天气代理请求城市与日期
│  ├─ data/DemoWeather.ets       明显标记的固定演示场景
│  ├─ domain/                    core/ 的同步副本，供 ArkTS 客户端使用
│  └─ entryability/EntryAbility.ets
├─ entry/src/main/module.json5   Stage 模型、INTERNET 权限
├─ AppScope/、hvigorfile.ts       DevEco 工程骨架（需本机确认 SDK）
├─ server/                       Node 20+ 无第三方依赖天气代理
├─ tests/                        规则与服务端测试（不含真机测试）
├─ examples/                     新生成的 schema v1 演示 JSON
├─ scripts/                      核心副本同步检查
└─ docs/reference/               上传需求文档的 Wearcast 命名统一副本
```

## 在电脑上先运行测试和后端

要求：Node.js 20+、TypeScript 5.8+（`npm install` 可以安装项目开发依赖）。

```bash
cd Wearcast
npm install
npm test
npm run server
```

服务运行于 `http://localhost:8787`。用浏览器或 `curl` 验证：

```bash
curl http://localhost:8787/health
curl -G --data-urlencode 'q=杭州' http://localhost:8787/v1/cities
curl 'http://localhost:8787/v1/weather?cityId=cn-hangzhou&date=YYYY-MM-DD'
```

最后一条将 `YYYY-MM-DD` 换成**当前中国日期**。仅接受今天至后六天及内置的北京、上海、杭州、西安、南京、广州。请求会访问 Open-Meteo；本环境尚未做线上连通性验证。开发用 HTTP 仅供本机接口检查，客户端需配置合法且真机可访问的 **HTTPS** 入口（例如安全部署后域名）。

## DevEco Studio 客户端接入

1. 在符合课程要求的 DevEco Studio 中打开本目录。如 hvigor / SDK 模板版本提示不兼容，优先由 DevEco 新建 **Stage 模型 ArkTS / ArkUI Empty Ability** 项目，将 `entry/src/main/ets/`、`entry/src/main/resources/` 与 `entry/src/main/module.json5` 合并复制到其模板后重新同步。
2. 明确记录真机型号、系统版本、API Level、DevEco 版本，确认网络权限、Preferences 和 `@kit` 导入在目标 SDK 中可用。工程骨架暂采用 API 12 / HarmonyOS 5 的参考配置，**这只是待验证的兼容目标**。
3. 在 `entry/src/main/ets/data/WeatherClient.ets` 将 `API_BASE_URL` 改为**可被手机访问**的、证书有效的 HTTPS 服务地址，不能直接把电脑的 localhost 当手机服务器。服务端允许配置 `PORT=8787`。
4. 先在“我的”启用演示模式检查页面与算法，再退出演示检查实况城市、天气更新时间与网络异常。
5. 使用 DevEco 的签名配置构建 HAP，安装目标真机。修改 `bundleName` 为团队实际使用的唯一包名，并配置真实签名。**没有签名文件或已经构建的 HAP**。

### 规则与页面的关系

推荐在本机执行 `recommend(request)`，不上传个人行程或反馈。客户端访问天气服务时只发送 `cityId` 与 `date`。用户资料和方案快照存于本地 Preferences；演示模式使用独立命名空间。跨日只取目标日的活动，已结束时段不在新推荐里强行改写。规则的阈值为产品经验初值，实际使用前需做用户测试。

`core/` 是业务规则的单一维护源：改动后运行 `node scripts/sync-core.mjs` 同步 ArkTS 副本，再执行 `npm run check:sync`。两份源文件必须相同。

## 实现状况（区别于需求验收）

| 功能 | 当前源码 | 仍需验证/补齐 |
|---|---|---|
| 首次引导/有限城市/偏好/禁穿 | 已编码 | 真机互动与可用性 |
| 实时小时天气、来源、缓存、错误 | 代理与客户端已编码 | HTTPS 部署、真实上游返回、断网设备检查 |
| 多时段、穿脱、规则理由 | 核心纯函数已编码并做单元测试 | 更多边界场景、衣物实际适用性 |
| 今日与常用安排分离 | 已编码 | 跨生命周期和本地持久化真机验证 |
| 临时替代、硬禁穿冲突 | 已编码并做部分规则测试 | 交互流程与更多限制组合 |
| 历史反馈、确认式校准、撤销 | 已编码并做部分测试 | 实机历史流程、14/30 天清理策略回归 |
| 演示隔离 | 独立本地命名空间和可见标识已编码 | 切换模式重启/真机回归 |
| 课程全部 P0 验收 | **未宣称通过** | 设备测试、完整 S01—S24、5—10 人试用 |

## 数据服务与隐私

- 使用 <https://open-meteo.com/en/docs> 的 `temperature_2m`、`wind_speed_10m`、`precipitation`、`precipitation_probability`。`wind_speed_unit=ms`，概率百分数转 0—1。上游 `precipitation` 为前一小时累计，适配器从下一小时取对应窗，末小时无可信数据填 `null`。
- 免费 Open-Meteo API 面向非商业用途，数据按 CC BY 4.0 要求署名；商用、上架、额度和缓存许可应在正式部署前核实并获取合适服务。
- 后端允许城市白名单，限制每 IP 30 次/分钟；同城市/日期缓存 30 分钟，合并并发查询，最多两次尝试，单次上游超时 5 秒；服务日志尽量不包含隐私输入。不含登录及个人云数据库。
- 客户端不申请定位、照片、联系人权限。用户可以清除 live/demo 两套本机数据；云/系统备份行为需在设备上核实。

## 目前发现的工程级限制

1. 缺少目标鸿蒙 SDK/DevEco，ArkUI 页面代码尚未通过 ArkTS 编译器验证；若 DevEco 模板插件版本不兼容，应使用新建模板迁移源文件，不能直接断言可安装。
2. 目前内置有限城市，尚未配置公网 HTTPS、供应商商用许可与真机签名；课程实时联网仍待验证。
3. 页面与规则覆盖主要 P0 流程，但推荐为类别级经验模型；严格正式场合、极端天气和大量场景适配不保证充分保护。完整 24 场景、反馈历史和切城竞态仍需回归。
4. 本次上传中**未包含** README 所引用的 `tasks.csv` 和原有 `examples/` 文件夹；本工程的 `examples/` 是重新生成的样例，与原有样例不能视为相同。

## 需求参考

`docs/reference/` 保留本次上传的 13 份文档副本，仅统一产品名称；这些规划文件的“检查通过”只指当时文档自身的一致性，不等于本次代码或真机验证通过。
