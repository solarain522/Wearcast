> **参考文件提示：** 此文档来自先前的规划包，仅把产品名称统一为 Wearcast。其实施状态与本次源码测试结果应以工程根目录 README 为准。

# 02｜全量候选输入参数字典

## 1. 约定

推荐函数：日期地点 + 分时天气 + 行程环境 + 个人体感 + 偏好限制 + 可用衣物 + 今日条件 + 历史反馈 + 系统规则。

P0 首版实现；P1 可选增强；P2 后续扩展。P0 不等于用户必填。未知用 null/unknown，不用 0。字段名在这里为概念路径，首版精确结构见 06 与 examples。P1/P2 当前不要求采集或存储。

优先级：当天明确覆盖 > 常用资料 > 已说明的默认。禁穿等硬限制不能被软偏好抵消。

## 2. 日期、地点和预报上下文

| 参数 | 含义与来源 | 默认/约束 | 阶段 |
|---|---|---|---|
| targetDate | 当地目标日期，系统 | 当天 | P0 |
| now | 当前时间，系统 | 完整带偏移时间戳 | P0 |
| timeZone | 地点时区 | 首版 Asia/Shanghai | P0 |
| cityId/cityName | 手选城市/城市字典 | 必选，名称不作唯一 ID | P0 |
| queryLocation | 天气查询坐标 | 后端城市映射，不需要家庭地址 | P0 |
| segment.location | 不同活动地点 | 默认同一城市 | P2 |
| issuedAt/fetchedAt | 发布和实际获取时间 | 发布未知可空；不能用缓存读取时间冒充获取时间 | P0 |
| coverageStart/End | 预报覆盖范围 | 从小时数据计算 | P0 |
| alerts | 官方预警及有效期 | 未提供不等于没有预警 | P1 |

## 3. 每小时天气

| 参数 | 单位/取值 | 用途与缺失处理 | 阶段 |
|---|---|---|---|
| time | ISO 时间戳 | 表示小时窗起点，缺失则该条无效 | P0 |
| temperatureC | °C，数字或 null | 基础保暖；相关时段缺失不能给完整厚度结论 | P0 |
| apparentTemperatureC | °C 或 null | v0 仅展示，避免重复叠加风湿 | P1 |
| windSpeedMs | m/s，非负或 null | 户外挡风；缺失不当作无风 | P0 |
| windGustMs | m/s，非负或 null | 短时强风提示 | P1 |
| precipitationProbability | 0—1 或 null | 携雨具判断，不表示雨量 | P0 |
| precipitationMm | 该小时 mm，非负或 null | 雨势；多小时累计不可直接填此字段 | P0 |
| precipitationType | rain/snow/mixed/none/unknown | 雨雪区别 | P1 |
| humidityPct | 0—100 或 null | 闷湿辅助，v0 不直接修正保暖档位 | P1 |
| uvIndex | 非负或 null | 遮阳/覆盖需求 | P1 |
| cloudCoverPct | 0—100 或 null | 日照辅助 | P2 |
| solarExposure | 日照强弱数据 | 只用可靠来源，不从云量伪造暴晒量 | P2 |
| surfaceCondition | 湿滑/积雪/结冰/未知 | 可靠来源或用户明确报告 | P2 |
| airQuality | 指数及标准 | 独立提醒，不控制厚度 | P2 |
| fieldProvenance | 来源和估算方法 | 区分实测、预报与衍生值 | P1 |

全天温差、返程降温、降雨窗口是派生值，无需让用户填写。按行程取天气，不拿全天最低温直接代表用户经历。

## 4. 每个活动片段

| 参数 | 类型/例子 | 默认与规则 | 阶段 |
|---|---|---|---|
| id/label | 标识/早间通勤 | 应用生成，名称可编辑 | P0 |
| start/end | 带偏移时间戳 | 同日，结束晚于开始 | P0 |
| environment | indoor/outdoor/mixed | 用户输入；未填行程进入一般参考模式 | P0 |
| outdoorMinutes | 分钟 | 非负且不大于片段时长 | P0 |
| activity | sedentary/light/moderate | 默认 light，可改 | P0 |
| transport | none/walk/cycle/transit/car | 用户/活动模板 | P0 |
| indoorClimate | neutral/cool/warm/unknown | unknown 不代表真实室温 | P0 |
| dressCode | casual/smartCasual | casual | P0 |
| indoorTemperatureC | 实际室温 | 用户知道时填，不由室外温度推导 | P1 |
| continuousExposureMinutes | 连续户外时长 | 首版近似沿用 outdoorMinutes | P1 |
| sunExposure | 阴影/混合/暴露/未知 | 用户可选 | P1 |
| shelter | 有遮挡/开阔/未知 | 判断风雨暴露 | P1 |
| movementRequirements | 大量走路、蹲起等 | 默认空 | P1 |
| canChangeOutfit | 是否可中途整套换衣 | 首版按不可，主要增减外层 | P1 |
| hasStorage | 是否有地方放衣物 | 默认未知 | P1 |
| requiredUniform | 制服/专业防护要求 | 首版不覆盖专业场景 | P2 |

最多三段不重叠活动。未覆盖的间隙不自动认为在家。混合时段不清楚户外发生在哪小时，保守使用片段天气并展示假设。

## 5. 个人体感特征

| 参数 | 内容 | 默认 | 阶段 |
|---|---|---|---|
| thermalPreference | 怕冷/适中/怕热 | neutral | P0 |
| thermalTradeoff | 宁可略暖/平衡/宁可略凉 | 平衡 | P1 |
| windSensitivity | 对风敏感程度 | 普通 | P1 |
| acSensitivity | 对空调敏感程度 | 普通，避免与反馈重复修正 | P1 |
| sweatTendency | 出汗倾向 | 未知 | P1 |
| localWarmthNeeds | 颈部、手脚等 | 空 | P1 |
| breathabilityPreference | 对闷热/不透气敏感程度 | 普通 | P1 |
| materialRestrictions | 不能接受接触的面料 | 空，不必说明医疗原因 | P1 |
| todayThermalOverride | 今天比平常更怕冷/热 | 无覆盖 | P1 |

性别不能替代穿着偏好；首版不收集身高、体重、生日、疾病史。尺码和身体尺寸只有未来具体衣物匹配确有需要时才考虑。

## 6. 穿着偏好与限制

| 参数 | 含义 | 默认/性质 | 阶段 |
|---|---|---|---|
| excludedCategories | 不穿类别 | 空；硬限制 | P0 |
| acceptedCategories | 接受类别白名单 | 默认类别库 | P1 |
| fitPreference | 宽松/常规/合身 | 常规 | P1 |
| coveragePreference | 手臂/腿等覆盖偏好 | 无额外要求 | P1 |
| shoeConstraints | 不穿高跟/必须包脚等 | 默认通用日常鞋类 | P1 |
| layeringPreference | 是否接受叠穿 | 常规 | P1 |
| adjustmentTolerance | 接受穿脱次数 | 尽量少操作 | P1 |
| carryPreference | minimal/normal | normal；软偏好 | P0 |
| stylePreference | 简约/运动/商务等 | 首版不审美评分 | P1 |
| colorPreferences | 颜色喜好和禁忌 | 无 | P2 |
| repeatTolerance | 重复穿衣接受程度 | 不推断卫生情况 | P2 |

“不能穿”与“更喜欢”必须分开建模；轻装不能覆盖必要的风雨提示。

## 7. 可用衣物与配件：整体 P2

| 参数 | 作用 |
|---|---|
| itemId/name/category | 具体衣物标识、名称、类别 |
| warmthLevel | 相对保暖，需实际信息，不靠照片精确推断 |
| windResistance/waterResistance | 挡风、防泼水、防雨分别表达 |
| breathability/moistureWicking/quickDry | 透气、排汗、速干分别表达，未知保留 |
| coverage/material | 覆盖范围、面料 |
| layerRoles/layeringCompatibility | 能作哪一层、能否与其他单品叠穿 |
| dressCodes/styleTags | 适用场合与风格 |
| color/pattern/fit | 审美扩展 |
| sizeFit/comfortIssues | 尺寸体验、偏紧、磨脚等 |
| availability/location | 干净、待洗、未干、借出、不在身边 |
| portability | 重量体积或简单等级 |
| lastWornAt/userRating | 轮换与偏好 |

拥有不等于今天可用。伞、帽、围巾、手套也应记录可用性。首版无衣橱时只推荐类别，不宣称“穿你的那件外套”。

## 8. 今日特殊条件

| 参数 | 内容 | 阶段 |
|---|---|---|
| today.excludedCategories | 临时不穿，与长期排除合并 | P0 |
| today.goal | comfort/lightCarry/smartCasual，默认 comfort | P0 |
| currentOutfit | 目前已经穿上的衣服 | P1 |
| requiredItems | 今天必须穿的单品或类别 | P1 |
| carriedAccessories | 已带雨具、外套等 | P1 |
| changePermission | 允许整套更换或只增减外层 | P1 |
| maxExtraItems | 额外携带上限 | P1 |
| weatherPreparedness | 预备充分或轻装倾向 | P1 |

下午重算首版只处理剩余活动；未知道已穿衣物时，提示“按目前尚可调整的衣物参考”，不假定可以整套换装。

## 9. 历史反馈

| 参数 | 内容 | 阶段 |
|---|---|---|
| id/recommendationId/segmentId | 指向原推荐和原活动 | P0 |
| recordedAt | 提交时间 | P0 |
| followed | yes/partly/no，是否照着穿 | P0 |
| feeling | cold/comfortable/hot | P0 |
| sourceMode | live/demo | P0 |
| linkedSnapshot | 当时天气、行程、规则和偏好版本 | P0 |
| reason | 空调冷、风冷、出汗等 | P1，首版可留空 |
| actualOutfitChanges | 实际穿着改动 | P1 |
| bodyArea/durationMinutes | 部位及持续时间 | P1 |
| acceptance/rejectionReason | 是否采用方案及拒绝原因 | P1 |

未来反馈不可能成为今天早间的输入。只有已存在、可比较、照穿且非演示的历史才参与校准。旧方案不被新天气覆盖；当日同场景不得重复累计为多天反馈。

## 10. 系统参数与派生值

系统配置：规则版本、温度区间、风雨阈值、组合模板、约束顺序、默认值、缓存时效、校准门槛与幅度。由团队维护，不要求用户填写。

派生值：每段需求、温差、降雨/风标签、完整性状态、反馈统计和场景修正。保留计算依据，避免二次采集和重复修正。

## 11. 首版最小输入

日期城市；活动时段气温/风速/降水概率/雨量及更新时间；冷热倾向/禁穿/携带偏好；出门和返程时间/活动环境/户外时长/强度/交通/室内环境/场合；已经积累的时段反馈。

用户初次主要回答：在哪、怕不怕冷、何时出门回来、怎么出行、白天在哪、有哪些不穿。城市以外允许跳过，但必须显示默认与一般参考模式。

隐私边界：个人档案、行程、反馈留在手机；天气后端只接收城市 ID 和查询日期。无持续位置、无家庭地址、无图片上传。