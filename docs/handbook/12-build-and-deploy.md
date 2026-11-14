# 12 环境、构建、服务端部署与版本兼容

## 1. Node 核心和服务

**仓库配置**：根目录 `package.json` 要求 Node `>=20`，TypeScript 开发依赖 `^5.8.3`；服务端 `server/package.json` 为原生 ES Module，无额外运行时依赖。

```bash
cd Wearcast2
npm install
npm run build:core
npm run check:sync
npm test
npm run server
```

服务启动于 `PORT`（默认 `8787`）。如果修改纯 TypeScript 核心：

```bash
node scripts/sync-core.mjs
npm run check:sync
npm test
```

**注意**：`npm run build:core` 生成 `build/` 临时文件，这些编译产物不应纳入提交源码包。测试依赖需先安装，缺少 `typescript` 时某些源码结构测试会因模块找不到而无法启动。

## 2. 全国地区目录

源码包含 `server/regions.json`，运行前确认其存在且格式完整。没有有效的完整目录时 `server/catalog.mjs` 保留六城市回退，但全国地区搜索不再完整。

```bash
npm run build:regions:local  # 使用已有本地来源/脚本支持的模式
# 或在具备网络并确认外部数据许可后：
npm run build:regions
```

地区数据脚本实际参数与输出应依据 `scripts/build-regions.mjs`；不要删除运行服务依赖的 `server/regions.json`。

地区数据生成、搜索和单次定位的操作步骤见 [全国地区目录维护手册](../operations/region-catalog.md)；天气服务上游、缓存和部署排查见 [天气服务维护手册](../operations/weather-service-maintenance.md)。

## 3. 可选视觉模型服务

仅在服务器设置：

```bash
export ARK_API_KEY='server-side-secret'
export ARK_VISION_MODEL='your-enabled-vision-model'
npm run server
```

Windows PowerShell 可以通过 `$env:ARK_API_KEY='...'` 设置测试进程环境变量。不要把真实密钥放入仓库、命令截图或客户端 ArkTS 文件。配置后调用 `/v1/garment-vision/status` 返回 `enabled:true` 只代表环境变量存在，不能证明额度或实际调用成功。

## 4. 客户端构建（DevEco Studio）

工程结构：Stage 模型、`entry` 模块、`pages/Index.ets`，应用级配置在 `AppScope/app.json5`，SDK 配置在 `build-profile.json5`。常规流程：

1. 在 DevEco Studio 中打开项目根目录，匹配本机 SDK/Hvigor。
2. 确认 `entry/src/main/ets/data/WeatherClient.ets` 的 `API_BASE_URL` 对目标手机可达且为合法 HTTPS。
3. 设置签名、唯一 bundleName、需要的权限与设备目标。
4. 执行 `assembleHap` / `CompileArkTS`；区分编译 `ERROR` 与非致命 `WARN`。
5. 安装到**受当前 SDK 与 HAP 格式支持的设备**，逐页执行手工验收。

`build-profile.json5` 当前内容：

```json
{
  "compatibleSdkVersion": "5.0.0(12)",
  "targetSdkVersion": "26.0.0",
  "runtimeOS": "HarmonyOS"
}
```

这意味着**不能直接宣称支持 HarmonyOS 4.2 的 Mate 40**。简单调低版本号或更换 IDE 并不能证明旧版设备支持当前原生 HAP；如需兼容旧系统，先评估应用运行模型及另行提供适用的 APK/旧平台客户端。

## 5. 上线前检查

- 部署服务端代码是最新版本且具备 `regions.json`；`/health`、天气、预报、空气质量可用。
- 只有内部测试时可先关闭/不配置 AI；公开开放 AI 前需鉴权和配额。
- HTTPS、域名及 Open-Meteo / 视觉模型许可和费用策略已复核。
- 应用签名、版本号、设备 API 兼容性和权限说明经真机检查。
- 本地备份/恢复策略明确；性能和页面交互通过真实设备检查。

## 6. 当前文档生成环境的验证边界

本次运行了 Node 自动测试与核心镜像检查；**未使用 DevEco Studio 编译、未生成签名 HAP、未验证线上 HTTPS 域名，也未在 Huawei Mate 40 HarmonyOS 4.2 上安装**。详细见 [13 测试](13-testing.md)。
