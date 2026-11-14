> 本文档是地区数据与定位链路的运维说明。原开发记录称“第三阶段”，该阶段名称仅用于追溯；当前实现状态以 `handbook/` 和实际源码为准。

# 全国地区目录、搜索与单次定位维护手册

## 功能范围与维护边界

- 改造了 `/v1/regions`（逐级选择）与 `/v1/regions/search?q=雁塔区`（搜索并区分重名）。旧 `/v1/cities`、`cn-xian` 等 ID 仍兼容。
- `/v1/weather?cityId=<六位区划代码>&date=<日期>` 在**导入全国地区数据并重新部署后**按区县中心点获取天气，沿用 Render → Cloudflare Worker → Open-Meteo 代理链路；未引入新的密钥。
- 客户端「我的」和首次引导：支持完整路径确认、三级选择、关键词搜索、保存后更新天气；Location Kit 单次定位，用户拒绝授权可手动选择；位置坐标不会传给 Wearcast 天气代理；系统定位与逆地理编码服务可能依平台机制处理坐标，须在隐私说明中披露。
- 个人资料增加可选 `cityLabel`，已存的六城市 ID 可以继续使用，旧用户资料不用重置。
- `server/regions.json` 是地区数据快照，**当前文档包不包含全国原始地区数据**。为了避免未经验证地生成假区县，缺少快照时服务会诚实标记 `six-city-fallback`。

## 1. 生成或更新全国地区数据（按需执行）

请先检查数据源及其复用许可：

- https://github.com/zhChuXiao/ChinaGeoJson （MIT 仓库；底层 DataV.GeoAtlas 地图数据的使用条件应单独核实）
- `info.json` 是该项目约 1.35MB 的地区层级与中心点记录；该来源的行政边界是否为 2026 年最新尚未验证。

在 Wearcast 项目根目录执行：

```powershell
npm run build:regions
```

脚本会从公开 GitHub 下载 `info.json`，解析行政区划记录，校验至少 30 个省级和 2000 个县级条目，然后写出 `server/regions.json`。

如果电脑访问 GitHub raw 失败（此前出现过 Connection was reset），用浏览器打开：

https://github.com/zhChuXiao/ChinaGeoJson/blob/master/info.json

点击 Download raw 下载到项目根目录，命名 `info.json`，再运行：

```powershell
node scripts/build-regions.mjs ./info.json
```

**只有看到“生成 ... 共 N 个地区 ...”并且 `server/regions.json` 确实出现，才算完成地区数据导入。** 若格式不兼容、条数不足，脚本会报错并停止；请提供报错与样例以便调整解析器，不建议绕过门槛。

> 注意：地图中心点只是近似天气参考位置；偏远/面积较大区县可能存在明显局地差异。少数缺中心点的区县使用上一级中心点，导出字段 `coordinateFallback=true`，正式发行前应补齐实际坐标和区划审校。地理坐标系也需要与源服务核对，不能声称精确到街道。

## 2. 验证后端

```powershell
npm test
npm run server
```

浏览器验证（或 PowerShell 使用 `curl.exe`）：

```text
http://localhost:8787/v1/regions
http://localhost:8787/v1/regions?parentId=610000
http://localhost:8787/v1/regions/search?q=雁塔区
http://localhost:8787/v1/weather?cityId=610113&date=YYYY-MM-DD
```

使用中国当地当前日期替换 `YYYY-MM-DD`。天气需正常的 Render relay 或可访问的 Open-Meteo；本地未配置 `OPEN_METEO_UPSTREAM_URL` / `OPEN_METEO_RELAY_TOKEN` 时会尝试直接访问公开 Open-Meteo。

地区接口必须返回 `catalogMode: "national"`，且 `regionCount` 超过 2000；搜到的六位代码可以实际查询天气。

## 3. 部署地区目录服务

确认 `server/regions.json` 和修改后的 `server/index.mjs`、`server/catalog.mjs` 同时提交：

```powershell
git status
git add server/index.mjs server/catalog.mjs server/regions.json scripts/build-regions.mjs core/models.ts entry/src/main/ets package.json tests/server.test.mjs entry/src/main/module.json5 entry/src/main/resources/base/element/string.json docs/operations/region-catalog.md
git commit -m "feat: nationwide region search and single-shot location"
git push origin main
```

若使用从 GitHub 下载的 ZIP（没有 `.git`），请把修改的文件复制到本地可推送的 Git 仓库中，或在网页上传更新。提交前检查 ZIP 和 Git 状态，不能覆盖其他成员的新代码。Render 自动部署后在公网测试：

```text
https://wearcast-weather.onrender.com/v1/regions
https://wearcast-weather.onrender.com/v1/regions/search?q=雁塔区
```

如果还是 `six-city-fallback`，说明 Render 还没有加载 `regions.json`。

## 4. 客户端验收

在 DevEco Studio 打开工程、同步 SDK，检查 `entry/src/main/ets/data/RegionClient.ets`、`LocationService.ets` 均已存在。`module.json5` 添加了 `ohos.permission.APPROXIMATELY_LOCATION`，`string.json` 有授权原因。天气 API_BASE_URL 仍为原有 Render 地址，Worker 的令牌全部保存在服务端。

1. 首次引导与「我的」→ 选择地区 → 搜索“雁塔区”，选中“陕西省 · 西安市 · 雁塔区”并确认；「今天」需显示该区天气。
2. 搜索“朝阳区”，检查北京和长春同名区是否按完整路径区分（由实际数据快照决定）。
3. 不授予定位权限，手动地区选择仍可正常使用。
4. 真机打开定位按钮，按需申请系统授权；获得省市区候选后须用户确认；拒绝授权或不支持地理编码时应显示手动选择路径。
5. 重启应用，选择的地区应保留；切换地区时旧天气请求不能覆盖新地区。
6. 切回旧的“西安”偏好或旧版本保存的 `cn-xian`，旧天气接口仍能用。

**测试状态**：Node/TS 自动化测试在当前执行环境通过（25 项）；原生 ArkTS/ArkUI 编译、模拟器位置服务与真机逆地理编码未在该环境运行验证。先保证“手动搜索 + 天气”在真机可用，再验证单次定位。

**地理数据范围**：原数据若不覆盖个别港澳台区划或近年新设县区，UI 将如实反映数据快照的范围，不能据此宣称官方最新、无遗漏的完整行政区划。正式发布前应核验使用许可和更新日期。
