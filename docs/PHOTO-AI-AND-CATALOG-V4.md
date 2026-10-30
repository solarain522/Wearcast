# Wearcast v4：精细衣物分类与照片 AI 识别

## 已实现

- 55 种衣物子类（上装 12，外套 11，下装 20，鞋履 7，配饰 5）；下装细分：牛仔、西装、棉质、亚麻、卫裤、灯芯绒、抓绒、硬壳、保暖裤、长裙等。
- 基于具体衣物子类、厚度、额外内衬的保暖/体积/透气/覆盖率经验估算，并接入 V2.3 全天穿脱推荐；手工指定的高级参数优先。旧衣柜记录仍可读取。
- 衣柜页新增“选择照片并使用 AI 识别”“仅选择照片，不上传 AI 服务”“重新识别当前照片”。
- 客户端通过 HTTPS 发送所选照片到 `/v1/garments/analyze`，服务器（Node.js）调用火山方舟豆包 Chat Completions API 返回分类结构化数据。自动填入名称、类别、子类、颜色、可估计厚度和可见内衬，用户核实再保存。
- 只接受 JPEG、PNG、WebP 图片，最大 4 MB。照片仅在请求处理时通过服务器内存，不做服务端落盘或日志记录。原始照片仍保存在用户设备本地。
- 服务端对分类 ID、类别和识别数据做一致性校验，拒绝不属于所选类别的 subtype；不从照片擅自勾选防风、防水或正式着装标签。

## 服务端配置（必须，否则 AI 按钮会提示未启用）

1. 为自己的 Wearcast 后端配置环境变量（建议在 Render 的服务配置中通过 Secret 设置）：
   - `WARDROBE_VISION_ENABLED=true`
   - `ARK_API_KEY=...`（仅服务端！不要放入 ArkTS 文件、Git 或压缩包）
   - `DOUBAO_VISION_MODEL=doubao-seed-2-0-lite-260428`（可选；默认值）
2. 将更新后的完整 `server/`、`build/core/` 和相关项目文件部署到服务器，确认项目根目录可运行 `npm run build:core`（构建 `build/core/garment-catalog.js`）、`npm run server`。
3. 客户端 `entry/src/main/ets/data/WeatherClient.ets` 中 `API_BASE_URL` 应为你的 HTTPS 后端地址，默认使用项目之前的天气服务地址。该地址所指服务器必须更新此版路由。
4. 打开衣柜，点击“选择照片并使用 AI 识别”，选择小于 4MB 的 JPEG/PNG/WebP，查看自动填入的建议；检查尤其不确定的内衬、材质和厚度，保存。

**成本与安全：**视觉 API 按使用量收费。当前版本提供每 IP 每小时 8 次的简易限流，默认关闭；将此示例公开商用部署前，应接入真实用户鉴权、按用户配额、预算上限、防滥用监控与隐私告知。**不能把任何服务端密钥嵌在 APK/HAP 客户端。**

**隐私提醒：**图像传输时会发送到你部署的服务端与视觉模型提供商；本工程不会主动保存服务器上的图片，但照片内可能包含 EXIF 元数据，部署前应视需要加入重编码清除元数据。仅在用户点选 AI 识别时会发出图片请求；仅选择照片的按钮全程本地处理。

## 识别准确度和边界

外观照片能够辅助判断衣物子类、可见颜色、版型以及大致厚度；面料成分、纤维比例、实际克重、保暖热阻、内衬/加绒、透气率、防水能力等无法单凭外观可靠测量。材质目前只以“疑似材质”在确认提示中展示，不直接写成真实材料数据。内衬不确定时保留为“未知”，推荐模型按没有额外内衬的基准估算。

当前基础相对保暖值是启发式经验值（非 clo），不能将 1.5 等数值解读成物理热阻或等效温度。旧的 V1 兜底模式不会使用细分衣物模型；配饰仍未进入 V2.3 保暖优化。

## 测试与验收

运行 `npm test`（单元测试，包括分类、推荐、视觉协议和关闭模式）、`npm run check:sync`（算法镜像源码同步）。

当前容器中没有 HarmonyOS SDK / DevEco Studio，无法执行 Hvigor 的 CompileArkTS，也没有项目自己的 火山方舟 API 密钥，因此无法验证真机识别效果。首次测试应验证：添加/编辑与删除衣柜、拍照/图库选图（特别是 HEIC）、AI 识别、手工覆盖、网络异常、关闭服务、跨日推荐，以及 V2.3 真实推荐是否对裤型选择响应。

### 更新范围

- 新增：`core/garment-catalog.ts`、`entry/src/main/ets/domain/garment-catalog.ts`、`entry/src/main/ets/data/GarmentVisionClient.ets`、`server/garment-vision.mjs`
- 修改：`core/layering.ts`、`core/layered-types.ts` 以及 entry 中的算法镜像、`entry/src/main/ets/data/WardrobeStore.ets`、`entry/src/main/ets/components/WardrobePage.ets`、`server/index.mjs`
- 新增测试：`tests/garment-subtypes.test.mjs`、`tests/garment-vision.test.mjs`


## 豆包接入指南

参见 [`DOUBAO-SETUP.md`](DOUBAO-SETUP.md)。
