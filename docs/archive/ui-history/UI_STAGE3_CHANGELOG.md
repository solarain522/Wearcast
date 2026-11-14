# Wearcast UI Stage 3 修改清单

## 基线

本轮唯一基线：用户已运行确认的 `Wearcast-main-UI-Stage2.zip`。

业务代码继续保持 main 主线，不回退全国地区、Location Kit、天气推荐、反馈校准、衣柜照片和 wardrobe-match。

## 设计目标

从 Stage 2 的“好看但静态”进一步升级为：

**Warm Weather Editorial + Tactile Motion**

重点解决：

- 页面直接跳变；
- 纵向滚动缺乏触感；
- 大面积纯色 Surface 平；
- 图形元素层次偏少；
- 导航和选择状态反馈偏弱。

## 主要代码修改

### `entry/src/main/ets/pages/Index.ets`

- 四主页面改为 `Swiper`；
- 支持左右滑动切换；
- 底部导航通过 `SwiperController.changeIndex(..., true)` 动画跳转；
- 页面 Scroll 使用 Spring EdgeEffect；
- 新增 240ms 本地状态动画工具；
- 地区、活动编辑、推荐理由、替代建议、反馈等交互接入动效；
- Today's Look 改为细密纹理渐变 Surface；
- 真实衣柜匹配卡增加微渐变、边框和浅阴影；
- 安排页增加 `DAY RHYTHM` 时间图形；
- 多数普通卡片由纯色改为极弱暖白渐变；
- 整页背景改为极弱暖灰渐变。

### `components/today/WeatherHero.ets`

- 重做天气 Hero 图形层；
- 增加柔光色场、斜线纹理、多段渐变；
- 刷新按钮和天气标签加入半透明层与 backdrop blur；
- 增加轻阴影和微型编辑徽记。

### `components/today/TimelineSection.ets`

- 时间线升级为连续轨道；
- 暖色双层节点；
- Surface 使用暖白渐变和轻阴影。

### `components/common/BottomNav.ets`

- 选中项加入渐变；
- 轻微缩放；
- 160ms 状态动画；
- 导航整体加入低透明阴影。

### `components/common/ChoiceChip.ets`

- 选中/未选中均采用微渐变；
- 选中态加入轻微 scale 和阴影；
- 保留原有业务交互。

### `components/common/PageHeader.ets`

- eyebrow 加入短渐变标尺；
- Action Button 使用轻渐变、边框、浅阴影。

### `components/SegmentEditor.ets`

- 页面加入二级页转场；
- 表单 Surface 改为轻渐变与浅阴影。

### `components/RegionPickerPanel.ets`

- 页面加入二级页转场；
- 搜索和三级选择 Surface 加入层次。

### `components/WardrobePage.ets`

- 衣物编辑进入/退出加入动画；
- 单品卡加入微渐变和浅阴影；
- 新增 Collection Summary 抽象图形区域；
- 编辑页加入二级页转场。

### `ui/UiTokens.ets`

- 新增 Stage 3 Glow / Accent / Shadow Token；
- 新增 160 / 240 / 320 ms 动效节奏；
- Hero 圆角调整到 30vp；
- 背景微调为更柔和的暖灰。

## 未修改业务范围

本轮未修改：

- `core/` 推荐与校准；
- `server/` 天气和全国地区；
- `entry/src/main/ets/data/` 存储、天气、定位；
- `entry/src/main/ets/domain/` 规则副本；
- `tests/` 测试逻辑。

## 自动化检查

完成修改后执行：

```bash
npm test
npm run check:sync
```

结果：32 / 32 tests passed；core 与 ArkTS domain 副本一致。

当前执行环境没有 DevEco Studio / HarmonyOS SDK，Stage 3 新增的 ArkUI `Swiper`、transition、gradient、blur 等最终仍需在用户本机 DevEco 执行 `CompileArkTS` / `PackageHap`。如果出现兼容问题，应以第一条 ArkTS ERROR 为准修复，不应回退整个 Stage 3 设计方向。
