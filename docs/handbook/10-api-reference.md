# 10 Node 服务端 API 与错误契约

**源码依据**：`server/index.mjs`、`server/adapter.mjs`、`server/catalog.mjs`、`server/garment-vision.mjs`。接口返回 JSON；默认本机端口 `8787`，当前客户端实际配置为 `https://wearcast-weather.onrender.com`。线上可用性需要另行检查。

## 1. 接口清单

| 方法 | 路径 | 参数/请求体 | 返回核心字段 | 备注 |
|---|---|---|---|---|
| GET | `/health` | 无 | `status`, `schemaVersion`, `serviceVersion` | 健康检查，只说明进程能应答 |
| GET | `/v1/cities` | `q` 可选 | `items[]` | 保留历史六城市查询 |
| GET | `/v1/regions` | `parentId` 可选 | `catalogMode`, `regionCount`, `items[]` | 全国三级目录或回退 |
| GET | `/v1/regions/search` | 必填 `q`，1–40 字符 | `items[]` | 地区搜索 |
| GET | `/v1/weather` | `cityId`, `date=YYYY-MM-DD` | `weather` | 当日小时天气，服务端支持中国当日到未来第六日 |
| GET | `/v1/forecast` | `cityId` | `forecast` | 从当前中国日期开始的七天预报 |
| GET | `/v1/air-quality` | `cityId` | `airQuality` | Open-Meteo 空气质量 |
| GET | `/v1/garment-vision/status` | 无 | `enabled` | 环境变量是否配置，不保证模型可调用 |
| POST | `/v1/garment-vision` | JSON `{ "dataUrl":"data:image/jpeg;base64,..." }` | `recognized`, `notice` | 可选 AI，用户主动选图且确认后采用 |

`/v1/weather`、`/v1/forecast`、`/v1/air-quality` 都需 `cityId` 是服务端识别的地区编码。地区目录需准备完整的 `server/regions.json`，未提供时会按源码保留六城市回退。

## 2. 使用示例

```bash
curl http://localhost:8787/health
curl 'http://localhost:8787/v1/cities?q=西安'
curl 'http://localhost:8787/v1/regions?parentId='
curl 'http://localhost:8787/v1/regions/search?q=杭州'
curl 'http://localhost:8787/v1/weather?cityId=cn-xian&date=YYYY-MM-DD'
curl 'http://localhost:8787/v1/forecast?cityId=cn-xian'
curl 'http://localhost:8787/v1/air-quality?cityId=cn-xian'
curl 'http://localhost:8787/v1/garment-vision/status'
```

将 `YYYY-MM-DD` 替换为中国当地今天到未来 6 天的真实日期；旧接口示例使用的 `cn-xian` 属于内置六城市编码。正式使用全国地区时可使用地区目录返回的六位 ID。

## 3. 成功与错误响应

天气类成功响应遵循例如：

```json
{
  "schemaVersion": 1,
  "requestId": "req-...",
  "weather": {
    "cityId": "cn-xian",
    "timeZone": "Asia/Shanghai",
    "sourceMode": "live",
    "fetchedAt": "...",
    "hourly": [],
    "missingFields": []
  }
}
```

上例是**结构示意**，不是完整有效的实况响应。错误响应的基本形态：

```json
{
  "schemaVersion": 1,
  "requestId": "req-...",
  "error": {"code": "WEATHER_UNAVAILABLE", "message": "暂时无法获取天气，请稍后重试", "retryable": true}
}
```

| 状态码 | 典型错误码 | 含义 |
|---|---|---|
| 400 | `INVALID_ARGUMENT` | 参数错误、无效 JSON、未知接口 |
| 404 | `CITY_NOT_SUPPORTED` | 地区代码未知 |
| 413 / 415 | `IMAGE_TOO_LARGE`, `IMAGE_INVALID`, `INVALID_ARGUMENT` | 图片太大/类型或内容类型不符 |
| 422 | `DATE_OUT_OF_RANGE` | 超出天气支持日期 |
| 429 | `RATE_LIMITED`, `VISION_RATE_LIMITED`, `VISION_BUSY` | 触发普通请求或视觉限制 |
| 502 / 503 / 504 | `UPSTREAM_INVALID`, `WEATHER_UNAVAILABLE`, `WEATHER_TIMEOUT`, `VISION_NOT_CONFIGURED` 等 | 上游/服务未配置/超时 |

具体错误状态及文本应以 `server/index.mjs`、`server/garment-vision.mjs` 为准；客户端只应按稳定字段 `error.code` 和 `retryable` 做逻辑，不应依赖中文错误文本作为接口键。

## 4. 服务器运行约束

- Node 20+；`PORT` 默认 `8787`。
- 通用每 IP 大约 **30 次/分钟**；天气和空气质量内存缓存 **30 分钟**，近缓存容忍上限由源码控制。
- 上游单次超时约 5 秒、最多两次尝试；并发相同请求共享进行中的 Promise。
- 视觉识别：图像最多 **4 MiB**，JSON 最大约 **6 MiB**，每 IP 每小时 **8 次**，并发最多 **2 次**；模型请求超时约 18 秒。
- 视觉上游：火山方舟 Chat Completions，密钥与模型分别来自 `ARK_API_KEY` 和 `ARK_VISION_MODEL`。当前实现**没有正式用户鉴权、跨实例全局限流或费用配额**。
- 可配置 `OPEN_METEO_UPSTREAM_URL`、`OPEN_METEO_AIR_UPSTREAM_URL` 和 `OPEN_METEO_RELAY_TOKEN`（若使用上游代理）。

## 5. 数据来源与许可

天气与空气质量使用 Open-Meteo。正式对外发布时需按供应商当时的许可、署名、商用限制与缓存政策逐项核实。本项目文档只是描述源码的数据来源，**没有证明已取得商业许可**。

## 6. API 合同变更要求

新增字段要保持 `null`/未知含义；如修改现有响应结构，请同步更新客户端解析、`core/models.ts`、`examples/` 和 `tests/server.test.mjs`，必要时增加 `schemaVersion` 并保留迁移逻辑。不要因增加 AI 接口而破坏天气服务原有路径。
