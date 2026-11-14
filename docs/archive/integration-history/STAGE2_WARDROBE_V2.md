# Wearcast V2 · 第二阶段：电子衣柜数据对接

## 本阶段范围

以用户 2026-11-13 上传的 `Wearcast2.zip` 为基线，仅扩展电子衣柜与 V2 算法之间的数据契约。
**不改首页推荐结果、不改变天气服务和看板、不迁移/清除本地 Preferences、不修改原图像路径。**

## 可以在界面中使用的功能

在「衣柜」中新建/编辑一件衣物：

1. 原有名称、分类、薄中厚、颜色、照片、备注、确认过的防护标签都保留。
2. 在「V2 分层推荐信息」里选择具体款式（当前目录包含 55 个子类）和内衬。
3. 指定衣物是否可参与推荐（洗涤中可以设成暂不可用）。
4. 可以选穿衣层级；不确定时保留「自动判断」。
5. 有经验的用户可展开高级参数：相对保暖量、体积、携带体积、内层容纳量、透气比例、身体覆盖率；所有字段都可留空。**它们不是 clo 或客观测量结果。**
6. 衣柜总览给出 V2 上装/下装/鞋履的基础齐备提示。没有完整三类时，V2 不会虚构缺失的单品；V1 保留。

## 数据流

`WardrobeStore.load('live' | 'demo')` → `WardrobeItem[]`（本地 `items` JSON，保留原键 `wearcast_wardrobe_live_v1`/`wearcast_wardrobe_demo_v1`）→ `prepareWardrobeForV2()`（验证、去重、默认估计、忽略配饰以及无效数值）→ `LayerGarment[]`（使用原衣物 ID）→ `adaptV1ToLayered()`（根据逐小时天气与活动构造场景）→ `planFromLocalWardrobe()` / `planLayeredOutfit()`。

新增入口：

- `core/wardrobe-v2.ts` / `entry/src/main/ets/domain/wardrobe-v2.ts`：衣物映射和基础齐备检查。
- `core/layered-service.ts` / `entry/src/main/ets/domain/layered-service.ts`：在需要 V2 穿搭时调用的端到端入口。
- `core/layered-adapter.ts`：直接调用适配器时同样经过衣物校验。

不会以衣物名称/款式自动证明防风、防雨等能力，必须用户自行确认。旧物品如果没有新字段，则继续沿用原大类和薄中厚的启发式默认值，**无需强制一次性迁移**。照片路径、个人备注等元信息不会送进 V2 模型。

## 与现有界面的关系

当前首页依然运行 V1：`Index.ets` 及 `recommend.ts` 不变。这是为了避免第二阶段同时切换首页流程。第三阶段可使用 `planFromLocalWardrobe(recommendRequest, wardrobeItems)` 直接获取带真实衣物 ID、穿脱步骤和原因的 V2 结果并接入首页时间线。此函数目前在独立测试中已真正运行（不是只定义了接口）。

当 `status='unavailable'`，V2 不选它；V1 的实际衣物匹配器也同步排除它，保证衣柜显示和穿衣匹配一致。

## 验证与未验证

- `npm test`：**151/151 通过**（本环境为全局 TypeScript 模块提供了本地链接，仅作为测试依赖，不包含在补丁内）。
- `npm run check:sync`：V2 core 与 ArkTS domain 镜像一致。
- 专项用例覆盖：旧版有图记录不变、完整衣物 V2 输出真实 ID、内衬/层级/高级参数、衣物不可用、配饰、类别缺失、重复与损坏记录、混合室内外行程不虚构切换时间。
- **尚未在 DevEco Studio 内进行 ArkTS 编译或真机交互验证**。请先备份项目，在 DevEco Studio 编译并检查新增编辑区；若编译有报错，请将错误行与信息发回。

## 补丁安装

在当前上传工程的根目录任选：

```bash
# 推荐先备份项目
# 方法一：git apply（查看差异后再应用）
git apply Wearcast_V2_stage2_wardrobe.patch

# 方法二：解压 Wearcast_V2_stage2_incremental.zip 并合并同名路径
```

这两种方式不要同时执行。增量包只含本阶段的 12 个新增/修改文件，不包含 `.git`、图片和用户数据；如果你在本地改动过同名文件，请先用 patch 对照差异。
