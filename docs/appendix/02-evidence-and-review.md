# 源码依据、文档复核记录及维护准则

## 1. 基线与版本

- 输入工程：本次用户上传的 `Wearcast2.zip`（ZIP 根目录 `Wearcast2/`）。
- 本轮操作：**只新增/替换文档**，不更改项目业务源码。
- 文档建立日期：2026-11-14。
- 工程 App 元数据：`AppScope/app.json5`，`versionName: 0.1.0`；历史阶段标题“Stage 5”不应误认为正式发布版本。
- 客户端最低兼容：`build-profile.json5` 的 `5.0.0(12)`；不能宣称支持 HarmonyOS 4.2。

## 2. 可直接核对的核心事实

| 事实 | 源码或测试依据 |
|---|---|
| 23 个纯 TS 核心源文件 | `core/*.ts` |
| 55 种衣物子类（12/11/20/7/5） | `core/garment-catalog.ts` 的 `GARMENT_SUBTYPES` |
| 束宽 65、单时段候选 320 | `core/outfit-planner.ts` 常量 |
| 候选池上/下/鞋限额 9/4/2 | `core/outfit-planner.ts:chooseCatalog()` |
| 身体区域权重 0.50/0.20/0.23/0.07 | `core/comfort.ts:assessComfort()` |
| 日照/阵风/雨雪增强 | `core/layered-adapter.ts`、`core/weather-exposure.ts` |
| V2 失败回退、仅上装局部建议 | `core/layered-home.ts`、`core/partial-upper.ts` |
| 用户反馈有界更新及撤销 | `core/personalization-v2.ts`、`core/calibrate-comfort.ts` |
| 实况/演示模式分离 | `LocalStore.ets`、`WardrobeStore.ets`、`PersonalizationStore.ets` |
| AI 用户主动调用与密钥在服务端 | `GarmentVisionClient.ets`、`server/garment-vision.mjs` |
| API 端点与错误形态 | `server/index.mjs` |
| 最新 Node 测试 | `npm test`：180/180 通过 |
| 镜像一致性 | `npm run check:sync`：通过 |

## 3. 验证与未验证的明确区分

**已验证**：从本次 ZIP 读取源代码、Node 业务核心构建、180 条测试运行、算法镜像同步。

**未验证**：DevEco Studio 本轮 ArkTS 编译/HAP 签名，Android APK、Mate 40 HarmonyOS 4.2 安装、实机 UI、云端真实气象连通性、AI 模型额度与在线调用、真实人群热舒适效果、服务端公开生产安全性。

## 4. 原工程历史资料

- 根目录 `README-UI-STAGE5.md`、`STAGE3-REGIONS.md`、`STAGE5-FIXES.md` 记录部分历史时期变化。
- `docs/reference/` 是原有需求/规划参考，可能保留过时的架构目标、测试数字和路径。
- `docs/integration/` 包括分阶段移植说明。
- 已将此次收到的原 `README.md` 另存至 `docs/archive/README_before_handbook.md` 以便追溯。

当历史文档与本次源代码有冲突，应说明冲突并以当前源码为准，不要静默把旧结果当成当前事实。

## 5. 文档维护流程

- 新增天气字段：更新 handbook 05、07、10；调整 API 样例与测试。
- 修改算法、候选池或目标函数：更新 handbook 06、08、13 与 academic 的算法陈述。
- 修改存储字段/权限：更新 handbook 05、11、12；提供旧数据迁移计划。
- 新增在线模型：更新隐私和许可文本，检查是否改变用户主动同意范围。
- 发表新的“准确率”数字：必须附测试方法、样本量、时间窗口、训练/验证切分和独立证据。

## 6. 交付方式

- 日常工程维护：使用**文档增量包**，仅覆盖 README 和 docs 下新文档，保留本机源码与 Git 历史。
- 课堂提交参考：使用**干净工程包**，其中包含同一份源代码和文档，排除了 `.git/`、`.idea/`、`.hvigor/`、`node_modules/`、`build/` 等机器专属缓存。
- 文档以 Markdown 管理；以后生成 Word/PPT 时以此为源底稿，不要把示意文字直接改成虚构结论。
