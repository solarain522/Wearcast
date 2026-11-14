# Wearcast UI Stage 1 修改清单（main 基线）

## 基线说明

本次修改仅以用户提供的 `Wearcast-main.zip` 为基线重新实施 UI 第一阶段，不使用较早的 `Wearcast.zip` 业务代码覆盖 main。

main 已有并继续保留：

- 全国三级行政区选择与搜索；
- Location Kit 单次定位；
- 天气推荐、替代方案、反馈校准；
- 本地衣柜和照片导入；
- `wardrobe-match` 真实衣柜匹配；
- 挡风、防雨、雨天鞋、稍正式场合功能标签。

## 新增文件

- `entry/src/main/ets/ui/UiTokens.ets`
- `entry/src/main/ets/components/common/ChoiceChip.ets`
- `entry/src/main/ets/components/common/PageHeader.ets`
- `entry/src/main/ets/components/common/SectionHeader.ets`
- `entry/src/main/ets/components/common/SettingRow.ets`
- `entry/src/main/ets/components/common/BottomNav.ets`
- `entry/src/main/ets/components/SegmentEditor.ets`
- `entry/src/main/ets/components/RegionPickerPanel.ets`
- `docs/UI_STAGE1_ARCHITECTURE.md`
- `docs/UI_STAGE1_CHANGELOG.md`

## 修改文件

### `entry/src/main/ets/pages/Index.ets`

- 移除全局固定品牌双标题；
- 四个一级页面使用统一 PageHeader；
- 重做底部导航；
- “今天”页按天气摘要 → 通用穿衣 → 真实衣柜 → 时间线 → 理由 → 反馈重排；
- 保留并重新整理 main 的 `wardrobe-match`；
- 真实衣柜匹配支持照片、候选切换和缺失状态；
- 天气来源等技术信息降级；
- 活动列表 / 编辑状态互斥；
- 地区选择交给独立 `RegionPickerPanel`；
- “我的”按个人设置、长期排除、个性化、隐私、演示、本地数据管理分组；
- 统一使用 UI Token 和公共组件。

### `entry/src/main/ets/components/WardrobePage.ets`

- 页面头、筛选 Chip、两列衣物卡片统一；
- 添加 / 编辑衣物改为独立编辑态；
- 照片、基本信息、功能标签、补充信息、危险操作分组；
- 完整保留 main 的 `windproof`、`rainproof`、`rainReady`、`smartCasual`；
- 空状态文案改为说明衣柜会参与“今天”页真实单品匹配。

### `entry/src/main/resources/base/element/string.json`

- 删除和 AppScope 重复的 `app_name`；
- 保留模块说明和定位权限说明；
- 用于消除资源重复声明警告。

## 未修改的核心业务

本阶段没有重写：

- `core/recommend.ts` 推荐规则；
- `core/wardrobe-match.ts` 衣柜匹配规则；
- 天气 API 与服务器协议；
- 全国行政区目录；
- Location Kit 定位逻辑；
- Preferences 数据持久化；
- 反馈 / 校准算法；
- 衣柜存储格式。

## 验证结果

交付前实际执行：

```bash
npm test
npm run check:sync
```

结果：

- `npm test`：**32 / 32 通过**；
- `npm run check:sync`：**通过**；
- `core/` 与 ArkTS `domain/` 副本一致。

当前执行环境没有安装 DevEco Studio / HarmonyOS SDK，因此本轮 UI 修改后的 ArkTS / HAP 需要在本机 DevEco Studio 再执行一次完整 Build HAP。原 main 压缩包中存在此前成功构建记录，但这些旧构建产物不能替代对本轮 UI 修改的重新编译验证。

## 后续

下一阶段进入视觉设计，不再大改信息架构。优先确定：品牌色、天气卡、穿搭主卡、底部导航图标、衣柜图片风格和轻量动效。
