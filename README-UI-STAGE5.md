# UI Stage 5 工程交付

从本目录（包含 `build-profile.json5`、`hvigorfile.ts`、`entry/`、`AppScope/`）在 DevEco Studio 直接打开。

这版处理了三处 UI 问题：`Index.ets` 拆分独立 UI 组件；小屏/七日天气布局适配；二级页面改用 `Navigation + NavPathStack`。

**请先做 Clean / Rebuild，并在模拟器/真机走通活动编辑的二次返回确认。** 本次提供的是工程源码，不包含新编译的 HAP，也没有修改签名配置。

完整修改清单及验收步骤见 `docs/UI-STAGE5-REFACTOR.md`。
