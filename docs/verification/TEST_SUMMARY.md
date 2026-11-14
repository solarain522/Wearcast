# Wearcast 文档重建时的验证记录

**依据**：2026-11-14 用户上传 `Wearcast2.zip`，解压后以 `Wearcast2/` 为项目根目录。

| 项目 | 结果 |
|---|---|
| Node 版本 | v22.16.0 |
| npm | 10.9.2 |
| 核心编译 | `npm run build:core`（由 `npm test` 触发）通过 |
| 核心同步 | `npm run check:sync`：`ArkTS domain copies match core TypeScript sources` |
| Node 自动化回归 | `npm test`：180 tests、180 pass、0 fail、0 skipped |
| 编译 HAP | 本次环境未配置 DevEco Studio，未执行 |
| 签名/设备安装 | 未执行 |
| 在线 Open-Meteo / AI 调用 | 未执行 |
| 实穿效果检验 | 未提供可支撑准确率的独立真实样本 |

**初次测试问题与排除**：上传的源码归档不含 `node_modules`；其中两组涉及 TypeScript 源码的测试需要在项目环境中解析 `typescript`。初次未提供该包时出现模块加载错误，导致 165/167 子项通过、2 个测试文件未启动；临时配置本地可解析的 TypeScript 环境后重新完整运行，得到 **180/180**。正常开发机应执行 `npm install` 安装声明的 devDependency，而不需要使用临时依赖软链接。

**解释**：Node 自动化测试覆盖规则、服务端与源码级约束，但不具备 ArkTS 编译器、触摸屏、系统权限和真实上游能力。此处不宣称手机端全部测试通过。

**复现命令**：

```bash
npm install
npm run check:sync
npm test
```

**不可接受的外推**：把 180/180 测试通过表述为“人体舒适度 100% 准确”“APP 已支持 HarmonyOS 4.2”“视觉模型服务已部署可用”。
