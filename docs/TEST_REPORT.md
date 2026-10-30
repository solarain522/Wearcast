# Wearcast v0.1.0 · 本环境测试记录

- 执行日期：2026-10-29
- 执行环境：Linux 容器；Node.js v22.16.0；TypeScript v5.8.3
- 命令：`npm test`（`tsc -p tsconfig.core.json` + `node --test tests/*.test.mjs`）
- 结果：**24 项通过，0 失败**，完整输出见 `test.log`。
- 源码一致性：`npm run check:sync` 通过，`core/*.ts` 与客户端 `domain/*.ts` 一致。
- 涵盖：温度档位边界、时段匹配、纯室内场景、骑行雨具、未知降雨、禁穿冲突、天气缓存时效、缺失字段、一般参考、规则确定性、确认式历史反馈校准、正式场合类别、API 城市及错误契约、供应商单位转换、并发请求合并和 fetchedAt 保留。
- 未覆盖或未验证：ArkTS/ArkUI 编译、实际 HAP 构建、签名/安装、真机网络与离线恢复、设备本地持久化、全部 S01—S24 的系统端到端执行、真实 Open-Meteo 调用、许可证审核、实际用户试穿。

此报告不代表 `01-product-requirements.md` 中全部 P0 功能已完成产品验收。


## 2026-10-30：每日快速状态与 V2.3 UI 连接更新

- `npm test`：97 / 97 通过（含 7 项新增快速场景、单品状态与条件式室内穿脱测试）。
- `npm run check:sync`：通过，核心代码及 ArkTS 副本一致。
- DevEco Studio / HAP 编译、模拟器与真机交互：**未执行**；不得以 Node 测试替代。
