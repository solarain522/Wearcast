> **参考文件提示：** 此文档来自先前的规划包，仅把产品名称统一为 Wearcast。其实施状态与本次源码测试结果应以工程根目录 README 为准。

# 06｜数据模型与接口契约 v1

## 1. 通用约定

- JSON UTF-8；枚举使用英文稳定值，UI 使用中文映射。
- 所有时间戳为含偏移的 ISO 8601；日期为当地 YYYY-MM-DD；时区为 Asia/Shanghai（首版中国城市）。
- °C、m/s、小时 mm、降水概率 0—1；数组按时间升序、无重复小时。
- 未知值 null，未知枚举 unknown。temperatureC 对相关时段不可缺失才可输出完整保暖建议。
- 首版输入字段以本文件和 examples 为准；02 中 P1/P2 字段尚不要求实现。
- 模型版本 schemaVersion=1；初始规则 ruleVersion=cq-rules-0.1。

## 2. 首版客户端对象

### Profile

```text
schemaVersion: 1
revision: integer >=1
cityId: string
thermalPreference: coldSensitive | neutral | heatSensitive
excludedCategories: string[]
carryPreference: minimal | normal
```

profile 不包含姓名、账号、定位轨迹。更新任何推荐相关字段增加 revision。

### Segment / Itinerary

```text
Segment {
  id, label: string
  start, end: ISO timestamp
  environment: indoor | outdoor | mixed
  outdoorMinutes: integer >=0
  activity: sedentary | light | moderate
  transport: none | walk | cycle | transit | car
  indoorClimate: neutral | cool | warm | unknown
  dressCode: casual | smartCasual
}
Itinerary { mode: personalized | general, segments: Segment[] }
```

personalized 模式需要 1—3 段不重叠的片段；general 使用空数组，由引擎产生明确标注的日间参考，不生成虚构通勤记录。Routine 保存本地时间模板，展开成目标日期的 Segment 后才能传入引擎。DailyPlan 保存当天覆盖及其 revision。

### WeatherEnvelope

```text
cityId, timeZone, source: string
sourceMode: live | demo
issuedAt: ISO timestamp | null
fetchedAt, coverageStart, coverageEnd: ISO timestamp
hourly: HourlyWeather[]
missingFields: string[]
```

HourlyWeather 最小字段：time、temperatureC、windSpeedMs、precipitationProbability、precipitationMm。除 time 外，缺失用 null；额外 apparentTemperatureC 可为 null，v0 不参与保暖计算。

服务端响应还含 schemaVersion 和 requestId；来源署名与许可要求按供应商落实。

### RecommendRequest

```text
schemaVersion: 1
inputRevision: integer
context: { targetDate, now, timeZone, cityId }
profile: Profile
itinerary: Itinerary
today: { excludedCategories: string[], goal: comfort | lightCarry | smartCasual }
weather: WeatherEnvelope
sceneAdjustments: SceneAdjustment[]
```

这是本地函数请求，不是发往服务器的 HTTP 请求。历史先由校准模块生成已确认的 sceneAdjustments；未确认的反馈不会在每次推荐时被偷偷应用。

### Recommendation

```text
schemaVersion, id, inputRevision, ruleVersion, generatedAt
targetDate, cityId, sourceMode
status: ok | limited | conflict | unavailable
dataStatus: fresh | recentCache | partial | expired | unavailable
weatherFetchedAt
outfit: { templateId, base[], outer[], bottoms[], footwear[] } | null
carry: CategoryRecommendation[]
timeline: TimelineItem[]
reasons: Reason[]
warnings: Warning[]
conflicts: Conflict[]
```

CategoryRecommendation = { categoryId, label, requiredAttributes: string[] }。

TimelineItem = { segmentId, start, end, actions: string[], note, reasonCodes: string[] }。

Reason = { code, text, segmentIds: string[], evidence: object }。证据只使用输入中实际存在的值，不发送给天气服务。UI 默认不暴露内部 evidence。

Warning = { code, text }；Conflict = { code, text, fields: string[] }。

主数据状态选择最需要用户注意的一项；warnings 保留同时出现的其他情况。conflict 不代表网络失败，outfit=null；limited 可以有不完全适用的 outfit，必须说明局限。

### RecommendationSnapshot

id、request（实际使用的完整输入）、response、createdAt、schemaVersion。生成新方案不覆盖旧快照。重复刷新如内容完全相同可复用内容，但反馈引用必须稳定。

### Feedback

```text
id, recommendationId, segmentId, recordedAt
followed: yes | partly | no
feeling: cold | comfortable | hot
sourceMode: live | demo
reason: string | null
```

同一 recommendationId + segmentId 在本地唯一；修改反馈更新该记录。历史规则版本通过快照读取。反馈时间不能早于对应片段开始，未来片段不可提交。

### SceneAdjustment

```text
sceneKey: string
delta: -1 | 0 | 1
revision: integer
confirmedAt: ISO timestamp
profileRevision: integer
ruleVersion: string
evidenceFeedbackIds: string[]
```

revision/规则/个人倾向变化后需重新判断适用性；不兼容时保留记录但停用，并告知用户，不无声套用。

## 3. 后端接口

### GET /v1/cities?q=杭州

返回 200：

```json
{"schemaVersion":1,"items":[{"id":"cn-hangzhou","name":"杭州","region":"浙江","timeZone":"Asia/Shanghai"}]}
```

首版可用有限城市字典，UI 明示支持范围；不声称任意城市都可查询。字典需考虑城市坐标来源和许可。

### GET /v1/weather?cityId=cn-hangzhou&date=2026-10-08

返回 200：{ schemaVersion, requestId, weather: WeatherEnvelope }，完整样例见 examples/weather-response.json。

仅接受已支持的 cityId 与供应商覆盖的当地日期；超出范围返回明确错误。不能接受任意 URL 作为上游地址。

服务端缓存键至少包含供应商、城市、日期、单位版本；命中缓存不修改 fetchedAt。需要刷新时由服务器控制，不开放无限强刷绕过缓存。

### GET /health

返回服务运行状态，不包含密钥、环境变量或内部堆栈；上游是否正常通过运维检查，不为每次健康探测消耗天气额度。

## 4. 错误格式与状态码

```json
{"schemaVersion":1,"requestId":"req-example","error":{"code":"WEATHER_UNAVAILABLE","message":"暂时无法获取天气","retryable":true}}
```

| HTTP | code | 客户端处理 |
|---:|---|---|
| 400 | INVALID_ARGUMENT | 保留输入，指出城市/日期问题，不自动重试 |
| 404 | CITY_NOT_SUPPORTED | 引导选择支持城市 |
| 422 | DATE_OUT_OF_RANGE | 说明预报范围，不替换成错误日期 |
| 429 | RATE_LIMITED | 显示稍后重试，遵循 Retry-After（若提供） |
| 502 | UPSTREAM_INVALID | 上游格式异常，使用可用缓存 |
| 503 | WEATHER_UNAVAILABLE | 上游不可用，有限重试/缓存 |
| 504 | WEATHER_TIMEOUT | 超时，可由用户重试 |

错误文案由 UI 映射，不直接显示上游原始响应。日志可用 requestId 对应问题。

## 5. 本地存储键建议

profile:v1、routine:v1、dailyPlan:日期、weather:城市:日期、recommendation:ID、feedback:推荐ID:片段ID、sceneAdjustment:场景键。

演示使用独立前缀 demo:；退出演示恢复 live 状态。删除数据应覆盖相关索引与缓存，避免界面仍引用旧数据。

## 6. 示例与契约维护

examples 中提供：weather-response.json、recommend-request.json、recommend-response.json、feedback.json、scenario-cases.json、rule-config.json。

样例全部为人为构造的演示数据，不是实际预报。时间匹配和输出规则应彼此一致。场景预期以“不出现禁穿”“缺失不能当零”等行为不变量为主，不把每句话写成脆弱测试。

契约改动流程：提出变更 → 更新本文件和样例 → A/B/C 检查影响 → 同步实现 → 运行对应测试。不能只让客户端或服务端单独改字段。