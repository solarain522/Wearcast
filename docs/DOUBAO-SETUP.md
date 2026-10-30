# Wearcast 豆包视觉识别：Windows / DevEco 操作指南

## 1. 火山方舟开通与密钥

- 进入 <https://console.volcengine.com/ark>；选定项目空间，按需开通 `Doubao-Seed-2.0-Lite`，取得 API Key（见左侧「API Key 管理」）。
- 用于照片识别的默认模型 ID：`doubao-seed-2-0-lite-260428`。如该模型在你的账户不可用，请以当前控制台 Model ID 为准。
- 不要把 API Key 放进 ArkTS、前端、Git 仓库、对外分享的压缩包或聊天记录。真实 API 会产生费用。

## 2. Windows PowerShell 本地启动

先安装 Node.js 20+。在完整工程的 `Wearcast` 根目录打开 PowerShell：

```powershell
npm install
npm test
$env:WARDROBE_VISION_ENABLED = 'true'
$env:ARK_API_KEY = '你自己的 API Key'  # 请只在本机私有终端填写
$env:DOUBAO_VISION_MODEL = 'doubao-seed-2-0-lite-260428'
npm run server
```

新开第二个 PowerShell 窗口检查服务端：

```powershell
Invoke-RestMethod 'http://localhost:8787/health'
```

应获得 `status = ok`。`/health` 只证明服务端已启动，不证明 AI 可用。

## 3. 用真实衣物照片测试（无须连接手机）

再打开一个 PowerShell 窗口，进入工程根目录（无需在此窗口重复配置密钥），执行：

```powershell
node scripts/test-garment-photo.mjs 'C:\Users\你的用户名\Pictures\pants.jpg'
```

该脚本把本地照片 POST 到 `http://127.0.0.1:8787/v1/garments/analyze`，并打印 `suggestion` JSON。不保存图片到服务端磁盘。
照片需为 JPEG、PNG、WebP 且文件不超过 4MB；本地服务和 Key 所在 PowerShell 窗口必须保持运行。

## 4. 让 HarmonyOS App 连接到服务

原 `entry/src/main/ets/data/WeatherClient.ets` 中 `API_BASE_URL` 当前为 `https://wearcast-weather.onrender.com`。
这个地址可能只部署了旧天气代理。**光在自己电脑上启动新版本，不会让已部署的旧后端自动更新。**

1. 把本版 `server/`、`build/core/` 和 `package.json` 更新部署到自己控制的 HTTPS 服务端（建议国内云主机或已备案的适合中国大陆访问的服务）；环境变量填入 `WARDROBE_VISION_ENABLED=true`、`ARK_API_KEY=...`、`DOUBAO_VISION_MODEL=...`，不要提交 Key。
2. 用 `https://你的域名/health` 验证新服务；再在 App 的 `WeatherClient.ets` 把 `API_BASE_URL` 改成这个域名（不加末尾斜杠）。
3. 在 DevEco Studio 打开工程并构建，衣柜 → 选择照片并使用 AI 识别 → 确认分类/厚度/内衬 → 保存。
4. 如测试阶段使用局域网 HTTP：需要设备网络可达、显式安全策略许可及地址配置。正式版本应使用 HTTPS。

## 5. 常见问题

- `VISION_DISABLED` 或 HTTP 503：服务端没有启用识别，或者 `ARK_API_KEY` 没有设置；重启服务进程。
- `AI 识别失败（HTTP 503）`：也可能是模型没开通、额度/账单、网络或模型返回格式错误；排查服务器日志与服务端到方舟接口的网络。
- `401/403` 方舟服务：确认密钥是否有效、对应项目和模型的权限；不要把服务商返回的敏感完整响应展示在客户端。
- `404`：`API_BASE_URL` 指向旧后端或者域名/路由配置错误。
- `图片太大`：选择 JPEG/PNG/WebP 并压缩到小于 4MB。

## 隐私和发布前工作

现有服务端在内存里处理 Base64 图片，不会主动将照片写盘；照片会发送到火山方舟。上线前还需删除照片 EXIF、用户同意与隐私政策、用户身份验证、每用户配额、账单告警和国内合规审核。当前的 IP 限流（8次/小时）仅用于开发，无法替代生产鉴权。推荐算法对布料保暖的估计是经验值；材质、克重、内衬等应由用户确认。

## 本包验证范围

已改为真实火山方舟 Chat Completions API 请求代码；自动化测试使用模拟返回数据，未附带 API Key、未进行真实模型计费测试，也未在 DevEco Studio 编译验证。
