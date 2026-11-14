# Wearcast UI Stage 2 修改清单

## 基线

本轮以用户已成功运行确认的 `Wearcast-main-UI-Stage1.zip` 为唯一基线继续开发。

没有回退到旧版 Wearcast，也没有覆盖 main 已有的：全国地区、Location Kit、天气推荐、活动安排、反馈校准、衣柜照片、wardrobe-match 和功能标签。

## 视觉方向

`Warm Weather Editorial / 温和天气编辑风`

本轮重点从“整齐”进入“质感”：天气环境色、编辑式穿搭、图片驱动衣柜、时间轴式安排、克制设置页。

## 新增文件

- `entry/src/main/ets/components/today/WeatherHero.ets`
- `entry/src/main/ets/components/today/TimelineSection.ets`
- `docs/UI_STAGE2_VISUAL_SYSTEM.md`
- `docs/UI_STAGE2_CHANGELOG.md`

## 修改文件

### `entry/src/main/ets/ui/UiTokens.ets`

- 重建 Stage 2 调色板；
- 新增天气环境色；
- 新增 Outfit / Wardrobe 专属 Surface；
- 圆角从单一值改成 Hero / Main / Card / Control / Chip 五级；
- 增大天气温度和穿搭主标题字号。

### `entry/src/main/ets/pages/Index.ets`

- 首页天气摘要升级为 Weather Hero；
- 天气 Hero 会按降雨 / 风 / 温度选择环境色；
- 穿衣主卡改成 `TODAY'S LOOK` 编辑式排版；
- 真实衣柜匹配去掉多层卡片嵌套并放大照片；
- 穿脱列表改用 TimelineSection；
- 推荐理由、反馈、校准区重做视觉主次；
- 安排页从多个独立卡片改成连续日程列表；
- 我的页继续使用设置分组，但升级 Stage 2 Header、Shape、Divider；
- 首次引导增加品牌 Hero。

### `entry/src/main/ets/components/WardrobePage.ets`

- 页面头增加 `PERSONAL WARDROBE`；
- 单品卡更图片化；
- 图片区域扩大并使用中性 Wardrobe Surface；
- 编辑页照片区域扩大；
- 保留全部功能标签和本地照片逻辑。

### `entry/src/main/ets/components/common/*`

- `PageHeader`：支持 eyebrow，操作按钮改成轻 Surface；
- `SectionHeader`：支持轻量品牌 accent；
- `ChoiceChip`：白底细边框 + 品牌选中态；
- `BottomNav`：改成圆角导航容器和选中胶囊；
- `SettingRow`：增加垂直呼吸空间并统一箭头颜色。

### `entry/src/main/ets/components/SegmentEditor.ets`

- 接入 Stage 2 Header / Radius / Button 体系。

### `entry/src/main/ets/components/RegionPickerPanel.ets`

- 接入 Stage 2 Header / Radius / Button 体系。

## 明确未修改

本轮没有修改：

- `core/` 推荐与校准规则；
- `server/` 天气与地区服务；
- `entry/src/main/ets/data/` 数据访问、定位和存储；
- `entry/src/main/ets/domain/` 业务模型和规则副本；
- `tests/` 自动化测试逻辑。

## 自动化验证

执行：

```bash
npm test
npm run check:sync
```

结果：

- 32 / 32 tests passed；
- ArkTS domain copies match core TypeScript sources。

当前容器仍没有 DevEco Studio / HarmonyOS SDK，因此 Stage 2 ArkUI 源码最终需要在本机 DevEco Studio 再执行一次 `CompileArkTS` / `PackageHap`。如编译器暴露 ArkUI API 兼容问题，以第一条 ArkTS ERROR 为准继续修复。
