# 历史文档与验证资料归档

本目录用于保存 Wearcast 开发过程中形成的早期工程规划、阶段交接、旧版 UI 设计、历史测试结果和接口响应快照。**归档不等于当前实现说明**。当历史资料与当前源码或 `docs/handbook/` 冲突时，以当前源码、正式工程手册和最新验证记录为准。

## 目录说明

| 子目录/文件 | 内容 | 使用建议 |
|---|---|---|
| `planning-reference/` | 初期需求、输入字典、早期架构/API/交付规划 | 了解最初设计假设；不要作为当前接口契约 |
| `integration-history/` | V2 五阶段移植和验收交接记录 | 追溯算法与功能如何逐步合入 |
| `ui-history/` | UI Stage 1–6 设计稿、变更清单与天气看板阶段记录 | 追溯视觉演进；当前界面以 `handbook/09-ui-ux.md` 为准 |
| `weather-history/` | 早期 Weather Intelligence 阶段说明 | 追溯天气增强设计；当前字段与规则以 `handbook/07-weather-adaptation.md` 为准 |
| `test-history/` | 2026-10-30 的旧测试报告 | 仅作历史证据，不能替代当前测试摘要 |
| `verification-artifacts/` | 旧回归日志、API JSON 快照 | 调查历史接口行为，不代表当前线上响应 |
| `operations-history/` | 原根目录 `STAGE3-REGIONS.md`、`STAGE5-FIXES.md` 未改写版本 | 当前可操作版本见 `docs/operations/` |
| `README_before_handbook.md` | 文档重建前的旧根 README | 仅供历史追溯 |

## 维护约定

1. 不把归档中的测试数量、接口状态、路径或 SDK 兼容性直接复制到当前报告。
2. 归档文件尽量保持原文，避免改写后失去历史证据；如需更新，优先在 `handbook/` 中建立当前版本。
3. 归档内可能存在相对链接指向原始工程目录或当时的文件位置；这些链接仅供上下文参考，不保证在归档后仍可点击。
4. 旧文档中出现的 `V1`、`V2`、`Stage 1–6` 等字样属于研发阶段或内部实现术语，不代表面向用户的产品版本。
