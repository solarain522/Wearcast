# Wearcast · UI Stage 5 重构交接说明（2026-11-12）

## 本次修改

本次保持原项目功能和视觉体系，处理以下三个 UI 维护问题。

1. **首页文件职责拆分**：将 `Index.ets` 内原本巨大的三个主 Tab UI 移到 `components/today/TodayOverview.ets`、`components/schedule/ScheduleOverview.ets` 和 `components/profile/ProfileOverview.ets`。`Index.ets` 继续负责本地存储、天气、推荐、反馈、数据请求以及 Tab 导航；三个组件只负责展示和通过回调发起操作。主页文件从 1,622 行降到约 1,112 行。
2. **窄屏适配**：首页穿搭缩略图在宽度低于 460vp 时显示两列，在更宽布局中显示四列；提升图片与单品名称的可读性。首页天气指标由原四等分一行改为两行，每行两个指标。七天天气看板改为横向可滚动的 94vp 卡片；逐小时卡片固定两列，避免在手机上出现过小字体。
3. **二级页面导航**：将天气看板、地区选择、活动编辑接入 `Navigation + NavPathStack + NavDestination`；四个 Tab 留在导航根页面。二级页面使用自定义返回按钮，也支持系统返回手势/按键；活动编辑在内容未保存时仍要求两次返回确认，以免误丢失输入。成功保存后退出编辑并回到“安排”页。

## 修改文件

- `entry/src/main/ets/pages/Index.ets`（导航栈、业务回调与 Tab 装配）
- `entry/src/main/ets/components/today/TodayOverview.ets`（新增）
- `entry/src/main/ets/components/schedule/ScheduleOverview.ets`（新增）
- `entry/src/main/ets/components/profile/ProfileOverview.ets`（新增）
- `entry/src/main/ets/components/today/WeatherHero.ets`（天气指标两列）
- `entry/src/main/ets/components/weather/WeatherDashboard.ets`（七日横滑、逐小时两列）
- `tests/ui-refactor.test.mjs`（新增结构回归检查）

## 在 DevEco Studio 中验收

1. 以完整压缩包中 `w/Wearcast-main` 为工程根目录打开，等待依赖同步，并做一次 **Clean / Rebuild**。不要直接安装压缩包来源的旧 HAP。
2. 使用普通手机和窄屏模拟器；检查首页穿搭四格是否排列成 2×2，衣物照片和名称是否可读，并尝试系统大字体。
3. 打开“天气看板”，左右滑动未来 7 天天气，切换日期并返回首页；测试天气刷新、空气质量失败时的缓存提示。
4. 在“安排”中添加或修改活动；编辑中输入后按系统返回，第一次应展示未保存提示，再次返回丢弃修改；保存后应回到安排页，数据不丢失。
5. 从“我的”与首次设置分别进入地区选择，测试省市区县、搜索、保存、返回；确认返回不会切换底部 Tab。
6. “衣柜”新增图片、返回“今天”、切换单品；“我的”调整冷热偏好、演示模式并清除资料；测试本地持久化。

## 验证边界

在交付环境中运行 `npm test` 和 `npm run check:sync` 通过，包含核心推荐、服务端、Stage5 与 UI 结构合同检查；**没有可用的鸿蒙 SDK / DevEco Studio，故不能声称已经完成 ArkTS 编译或真机运行验证**。工程配置、签名配置和 API 服务地址未修改。打开工程后请优先确认 ArkUI 编译是否通过。

团队工作日志同步记录：[`Wearcast-Plan/23-ui-stage5-refactor-log.md`](../../Wearcast-Plan/23-ui-stage5-refactor-log.md)。


### 2026-11-12 CompileArkTS 修复补记

首次交付的导航 Builder 在 `pages/Index.ets:960` 使用 `_param:unknown`，触发 DevEco Studio 的 `10605008 arkts-no-any-unknown`。已改为 `_param:Object`，并增加 Node 侧源码契约回归断言；不涉及推荐、天气 API 与数据模型调整。此后版本仍须通过本地 DevEco Studio Rebuild 确认 ArkTS 编译状态，不能把 Node 测试通过等同于 HAP 构建通过。

详见 `../../Wearcast-Plan/23-ui-stage5-refactor-log.md` 第七节。
