import { hasSnow, hasLiquid, isSnowCode } from '../../domain/recommend';
import { RAIN_PROBABILITY, STRONG_GUST_MS, HIGH_UV_INDEX } from '../../domain/config';
import { WeatherEnvelope, DailyWeather, HourlyWeather, AirQualityEnvelope, AirQualityHour } from '../../domain/models';
import { WeatherTrendChart } from './WeatherTrendChart';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_PRIMARY_WASH,
  UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY, UI_COLOR_TEXT_TERTIARY, UI_COLOR_CARD, UI_COLOR_BORDER,
  UI_COLOR_WEATHER_SKY, UI_COLOR_WEATHER_RAIN, UI_COLOR_WEATHER_COLD, UI_COLOR_WEATHER_WARM,
  UI_PAGE_PADDING, UI_CARD_PADDING, UI_MAIN_RADIUS, UI_CARD_RADIUS, UI_CONTROL_RADIUS,
  UI_FONT_PAGE_TITLE, UI_FONT_SECTION_TITLE, UI_FONT_BODY, UI_FONT_AUX,
  UI_SHADOW_SOFT_COLOR, UI_MOTION_FAST, UI_MOTION_MEDIUM
} from '../../ui/UiTokens';

// Weather first, numbers second. The dashboard has one primary plot instead of
// a long collection of unrelated metric cards. Nothing in the model/API changes.
@Component
export struct WeatherDashboard {
  @Prop forecast: WeatherEnvelope | null = null;
  @Prop airQuality: AirQualityEnvelope | null = null;
  @Prop regionLabel: string = '';
  @Prop @Watch('onSelectedDayChanged') selectedDay: number = 0;
  @Prop referenceDate: string = '';
  @Prop forecastError: string = '';
  @Prop airError: string = '';
  @Prop loading: boolean = false;
  @Prop airLoading: boolean = false;
  @Prop showHeader: boolean = true;
  onBack: () => void = () => {};
  onRefresh: () => void = () => {};
  onSelectDay: (index: number) => void = (_index: number) => {};

  @State private chartMode: number = 0;
  @State private focusHourIndex: number = 12;
  @State private detailsOpen: boolean = false;
  @State private airOpen: boolean = false;

  private onSelectedDayChanged(): void {
    this.focusHourIndex = 12;
  }

  private days(): DailyWeather[] { return this.forecast?.daily || []; }
  private selected(): DailyWeather | null {
    const days: DailyWeather[] = this.days();
    return days.length ? days[Math.max(0, Math.min(this.selectedDay, days.length - 1))] : null;
  }
  private hourly(): HourlyWeather[] {
    const day: DailyWeather | null = this.selected();
    if (day === null || this.forecast === null) { return []; }
    return this.forecast.hourly.filter((h: HourlyWeather) => h.time.slice(0, 10) === day.date);
  }
  private focusedHour(): HourlyWeather | null {
    const hours: HourlyWeather[] = this.hourly();
    if (hours.length === 0) { return null; }
    return hours[Math.max(0, Math.min(this.focusHourIndex, hours.length - 1))];
  }
  private dayLabel(date: string): string {
    const offset: number = (Date.parse(date + 'T00:00:00Z') - Date.parse(this.referenceDate + 'T00:00:00Z')) / 86400000;
    if (offset === 0) { return '今天'; }
    if (offset === 1) { return '明天'; }
    return date.slice(5);
  }
  private updated(iso: string): string {
    const date: Date = new Date(iso);
    if (Number.isNaN(date.getTime())) { return '时间未知'; }
    // Do not imply Beijing local time for non-China forecasts.
    return date.toISOString().slice(5, 16).replace('T', ' ') + ' UTC';
  }
  private weatherLabel(code: number | null): string {
    if (code === null) { return '天气待更新'; }
    if (code === 0) { return '晴'; }
    if (code <= 3) { return '多云'; }
    if (code === 45 || code === 48) { return '雾'; }
    if (code >= 51 && code <= 57) { return '毛毛雨'; }
    if (code >= 61 && code <= 67) { return '雨'; }
    if (code >= 71 && code <= 77) { return '雪'; }
    if (code >= 80 && code <= 82) { return '阵雨'; }
    if (code === 85 || code === 86) { return '阵雪'; }
    if (code >= 95) { return '雷雨'; }
    return '天气变化';
  }
  private surface(day: DailyWeather | null): string {
    if (day === null) { return UI_COLOR_WEATHER_SKY; }
    if ((day.snowfallSumCm || 0) > 0) { return UI_COLOR_WEATHER_COLD; }
    if ((day.precipitationProbabilityMax || 0) >= 0.4 || (day.precipitationSumMm || 0) > 0) { return UI_COLOR_WEATHER_RAIN; }
    if ((day.temperatureMaxC || 0) >= 28) { return UI_COLOR_WEATHER_WARM; }
    return UI_COLOR_WEATHER_SKY;
  }
  private temp(value: number | null): string { return value === null ? '--' : Math.round(value) + '°'; }
  private pct(value: number | null): string { return value === null ? '--' : Math.round(value * 100) + '%'; }
  private number(value: number | null, digits: number = 0): string { return value === null ? '--' : value.toFixed(digits); }
  private clock(value: string | null): string { return value && value.length >= 16 ? value.slice(11, 16) : '--:--'; }
  private optional(value: number | null | undefined): number | null { return value === undefined ? null : value; }
  private maxHourValue(kind: string): number | null {
    const hours: HourlyWeather[] = this.hourly();
    let best: number | null = null;
    for (let i: number = 0; i < hours.length; i++) {
      const h: HourlyWeather = hours[i];
      let v: number | null = null;
      if (kind === 'humidity') { v = this.optional(h.relativeHumidityPct); }
      if (kind === 'dew') { v = this.optional(h.dewPointC); }
      if (v !== null && (best === null || v > best)) { best = v; }
    }
    return best;
  }
  private averageCloud(): number | null {
    let sum: number = 0;
    let count: number = 0;
    const hours: HourlyWeather[] = this.hourly();
    for (let i: number = 0; i < hours.length; i++) {
      const cover: number | null = this.optional(hours[i].cloudCoverPct);
      if (cover !== null) { sum += cover; count++; }
    }
    return count === 0 ? null : sum / count;
  }
  private minVisibility(): number | null {
    let best: number | null = null;
    const hours: HourlyWeather[] = this.hourly();
    for (let i: number = 0; i < hours.length; i++) {
      const v: number | null = this.optional(hours[i].visibilityM);
      if (v !== null && (best === null || v < best)) { best = v; }
    }
    return best;
  }
  private sunshineText(): string {
    const day: DailyWeather | null = this.selected();
    if (day === null || day.sunshineDurationSec === null) { return '--'; }
    return (day.sunshineDurationSec / 3600).toFixed(1) + ' h';
  }
  private maxHourlyRain(): number | null {
    const hours: HourlyWeather[] = this.hourly();
    let max: number | null = null;
    for (let i: number = 0; i < hours.length; i++) {
      const mm: number | null = hours[i].precipitationMm;
      if (mm !== null && (max === null || mm > max)) { max = mm; }
    }
    return max;
  }
  private windDirectionLabel(): string {
    let direction: number | null = null;
    let fastest: number = -1;
    const hours: HourlyWeather[] = this.hourly();
    for (let i: number = 0; i < hours.length; i++) {
      const h: HourlyWeather = hours[i];
      const gust: number | null = this.optional(h.windGustMs);
      const speed: number = gust !== null ? gust : (h.windSpeedMs === null ? 0 : h.windSpeedMs);
      const candidate: number | null = this.optional(h.windDirectionDeg);
      if (candidate !== null && speed > fastest) { fastest = speed; direction = candidate; }
    }
    if (direction === null) { return '--'; }
    const names: string[] = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
    return names[Math.round(direction / 45) % 8] + ' ' + Math.round(direction) + '°';
  }
  private airHours(): AirQualityHour[] {
    const day: DailyWeather | null = this.selected();
    const date: string = day === null ? this.referenceDate : day.date;
    if (this.airQuality === null) { return []; }
    return this.airQuality.hourly.filter((h: AirQualityHour) => h.time.slice(0, 10) === date);
  }
  private airMaximum(kind: string): number | null {
    const hours: AirQualityHour[] = this.airHours();
    let best: number | null = null;
    for (let i: number = 0; i < hours.length; i++) {
      const h: AirQualityHour = hours[i];
      let v: number | null = null;
      if (kind === 'aqi') { v = h.usAqi; }
      if (kind === 'no2') { v = h.nitrogenDioxide; }
      if (kind === 'ozone') { v = h.ozone; }
      if (v !== null && (best === null || v > best)) { best = v; }
    }
    return best;
  }
  private airAverage(kind: string): number | null {
    const hours: AirQualityHour[] = this.airHours();
    let sum: number = 0;
    let count: number = 0;
    for (let i: number = 0; i < hours.length; i++) {
      const v: number | null = kind === 'pm25' ? hours[i].pm25 : hours[i].pm10;
      if (v !== null) { sum += v; count++; }
    }
    return count === 0 ? null : sum / count;
  }
  private aqiLabel(value: number | null): string {
    if (value === null) { return '暂无数据'; }
    if (value <= 50) { return '良好'; }
    if (value <= 100) { return '尚可'; }
    if (value <= 150) { return '敏感人群注意'; }
    if (value <= 200) { return '较差'; }
    return '很差';
  }
  private airAdvice(): string {
    const value: number | null = this.airMaximum('aqi');
    if (value === null) { return '所选日期暂无有效 AQI；不影响天气和穿衣推荐。'; }
    if (value > 150) { return '空气质量偏差，建议缩短高强度户外活动时间。'; }
    if (value > 100) { return '敏感人群建议减少长时间户外运动。'; }
    return '可根据当日活动安排合理规划户外时间。';
  }
  private clothingTrend(day: DailyWeather | null): string {
    if (day === null) { return '等待天气数据'; }
    const low: number | null = day.apparentMinC !== null ? day.apparentMinC : day.temperatureMinC;
    const high: number | null = day.apparentMaxC !== null ? day.apparentMaxC : day.temperatureMaxC;
    let text: string = '根据体感灵活分层';
    if (low !== null && high !== null) {
      if (low <= 5) { text = '保暖打底 + 厚外套 + 保暖长裤'; }
      else if (low <= 12) { text = '长袖 + 中等外套 + 长裤'; }
      else if (low <= 18) { text = '长袖 + 轻薄外套 + 长裤'; }
      else if (high >= 26) { text = '短袖 + 轻薄长裤，早晚按需加层'; }
      else { text = '长袖或短袖 + 可携薄外套'; }
    }
    const hours: HourlyWeather[] = this.hourly();
    const snow: boolean = (day.snowfallSumCm || 0) > 0 || isSnowCode(day.weatherCode) || hours.some((h: HourlyWeather) => hasSnow(h));
    const rain: boolean = (day.rainSumMm || 0) > 0 || hours.some((h: HourlyWeather) => hasLiquid(h));
    if (snow) { text += ' · 防水包覆鞋，留意湿滑'; }
    if (rain || (!snow && ((day.precipitationProbabilityMax || 0) >= RAIN_PROBABILITY || (day.precipitationSumMm || 0) > 0))) { text += ' · 准备雨具'; }
    if ((day.windGustMaxMs || 0) >= STRONG_GUST_MS) { text += ' · 优先挡风'; }
    if ((day.uvIndexMax || 0) >= HIGH_UV_INDEX) { text += ' · 注意防晒'; }
    return text;
  }
  private modeLabel(): string {
    if (this.chartMode === 1) { return '体感温度'; }
    if (this.chartMode === 2) { return '降水变化'; }
    if (this.chartMode === 3) { return '风力变化'; }
    return '气温与降水';
  }
  private focusedPrimary(): string {
    const h: HourlyWeather | null = this.focusedHour();
    if (h === null) { return '--'; }
    if (this.chartMode === 1) { return this.temp(this.optional(h.apparentTemperatureC)); }
    if (this.chartMode === 2) { return this.pct(h.precipitationProbability); }
    if (this.chartMode === 3) { return this.number(h.windSpeedMs, 1) + (h.windSpeedMs === null ? '' : ' m/s'); }
    return this.temp(h.temperatureC);
  }
  private focusedSecondary(): string {
    const h: HourlyWeather | null = this.focusedHour();
    if (h === null) { return '--'; }
    if (this.chartMode === 1) { return this.temp(h.temperatureC); }
    if (this.chartMode === 3) {
      const gust: number | null = this.optional(h.windGustMs);
      return this.number(gust, 1) + (gust === null ? '' : ' m/s');
    }
    return this.number(h.precipitationMm, 1) + (h.precipitationMm === null ? '' : ' mm');
  }
  private focusedPrimaryLabel(): string {
    if (this.chartMode === 1) { return '体感'; }
    if (this.chartMode === 2) { return '降水概率'; }
    if (this.chartMode === 3) { return '风速'; }
    return '气温';
  }
  private focusedSecondaryLabel(): string {
    if (this.chartMode === 1) { return '实际气温'; }
    if (this.chartMode === 3) { return '阵风'; }
    return '小时降水量';
  }
  private modeHint(): string {
    if (this.chartMode === 1) { return '实线为体感温度，暖棕虚线为实际气温（°C）'; }
    if (this.chartMode === 2) { return '折线为降水概率（%），蓝柱为逐小时降水量（mm）'; }
    if (this.chartMode === 3) { return '实线为风速，暖棕虚线为阵风（m/s）'; }
    return '绿线为气温（°C），蓝柱为降水量（mm） · 柱高独立缩放';
  }

  @Builder
  private dayStrip() {
    Scroll() {
      Row({ space: 8 }) {
        ForEach(this.days(), (day: DailyWeather, index: number) => {
          Column({ space: 7 }) {
            Text(this.dayLabel(day.date))
              .fontSize(13).fontWeight(index === this.selectedDay ? FontWeight.Bold : FontWeight.Medium)
              .fontColor(index === this.selectedDay ? UI_COLOR_PRIMARY_DARK : UI_COLOR_TEXT_SECONDARY)
            Text(this.weatherLabel(day.weatherCode)).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
              .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
            Text(this.temp(day.temperatureMaxC) + ' / ' + this.temp(day.temperatureMinC))
              .fontSize(12).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT)
          }
          .width(94).height(100).justifyContent(FlexAlign.Center)
          .padding({ top: 9, bottom: 9, left: 5, right: 5 })
          .backgroundColor(index === this.selectedDay ? UI_COLOR_PRIMARY_SOFT : UI_COLOR_CARD)
          .borderRadius(16)
          .border({ width: 1, color: index === this.selectedDay ? '#B7D2CA' : UI_COLOR_BORDER })
          .animation({ duration: UI_MOTION_FAST, curve: Curve.EaseOut })
          .onClick(() => this.onSelectDay(index))
        }, (day: DailyWeather) => day.date + '|' + this.selectedDay)
      }.padding({ top: 2, bottom: 4 })
    }.scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).width('100%')
  }

  @Builder
  private modeButton(index: number, label: string) {
    Text(label)
      .fontSize(13).fontWeight(this.chartMode === index ? FontWeight.Bold : FontWeight.Medium)
      .fontColor(this.chartMode === index ? '#FFFEFA' : UI_COLOR_TEXT_SECONDARY)
      .textAlign(TextAlign.Center).height(38).layoutWeight(1)
      .backgroundColor(this.chartMode === index ? UI_COLOR_PRIMARY_DARK : '#F1F4F1')
      .borderRadius(12)
      .animation({ duration: UI_MOTION_MEDIUM, curve: Curve.EaseOut })
      .onClick(() => {
        this.getUIContext().animateTo({ duration: UI_MOTION_MEDIUM, curve: Curve.EaseOut }, () => {
          this.chartMode = index;
        });
      })
  }

  @Builder
  private tinyMetric(label: string, value: string, description: string) {
    Column({ space: 5 }) {
      Text(label).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      Text(value).fontSize(18).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT).width('100%')
        .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
      Text(description).fontSize(11).fontColor(UI_COLOR_TEXT_TERTIARY).width('100%').maxLines(2)
    }.padding(13).backgroundColor('#F4F7F4').borderRadius(UI_CARD_RADIUS).width('100%')
  }

  @Builder
  private hourlyPlot() {
    Column({ space: 14 }) {
      Row() {
        Column({ space: 4 }) {
          Text('逐小时趋势').fontSize(UI_FONT_SECTION_TITLE).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
          Text(this.modeLabel()).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        Text('HOURLY · ' + this.hourly().length + ' 点').fontSize(10).fontColor(UI_COLOR_TEXT_TERTIARY).letterSpacing(1)
      }.width('100%')

      Row({ space: 6 }) {
        this.modeButton(0, '综合')
        this.modeButton(1, '体感')
        this.modeButton(2, '降水')
        this.modeButton(3, '风')
      }.width('100%')

      if (this.hourly().length > 0) {
        WeatherTrendChart({ hours: this.hourly(), mode: this.chartMode, focusIndex: this.focusHourIndex })
        Text(this.modeHint()).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        if (this.chartMode === 0 || this.chartMode === 2) {
          Text('该日最大小时降水量：' + this.number(this.maxHourlyRain(), 1) + ' mm')
            .fontSize(11).fontColor('#577991').width('100%')
        }

        Column({ space: 10 }) {
          Row() {
            Text((this.focusedHour() === null ? '--:--' : this.focusedHour()!.time.slice(11, 16)) + ' 时刻')
              .fontSize(13).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY_DARK)
            Blank()
            Text('时段快照').fontSize(11).fontColor(UI_COLOR_TEXT_TERTIARY)
          }.width('100%')
          Row({ space: 12 }) {
            Column({ space: 4 }) {
              Text(this.focusedPrimaryLabel()).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
              Text(this.focusedPrimary()).fontSize(24).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY_DARK)
            }.layoutWeight(1).alignItems(HorizontalAlign.Start)
            Column({ space: 4 }) {
              Text(this.focusedSecondaryLabel()).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
              Text(this.focusedSecondary()).fontSize(21).fontWeight(FontWeight.Medium).fontColor('#537A98')
            }.layoutWeight(1).alignItems(HorizontalAlign.Start)
          }.width('100%')
        }.padding({ left: 15, right: 15, top: 13, bottom: 13 })
        .backgroundColor(UI_COLOR_PRIMARY_WASH).borderRadius(15).width('100%')

        Slider({
          value: Math.min(this.focusHourIndex, this.hourly().length - 1),
          min: 0, max: Math.max(1, this.hourly().length - 1), step: 1
        })
          .width('100%').height(34)
          .blockColor(UI_COLOR_PRIMARY).selectedColor('#92BAAE').trackColor('#E4EBE6')
          .trackThickness(3)
          .enabled(this.hourly().length > 1)
          .onChange((value: number) => {
            this.focusHourIndex = Math.round(value);
          })
        Row() {
          Text(this.hourly()[0].time.slice(11, 16)).fontSize(11).fontColor(UI_COLOR_TEXT_TERTIARY)
          Blank()
          Text('拖动查看可用时段').fontSize(11).fontColor(UI_COLOR_TEXT_SECONDARY)
          Blank()
          Text(this.hourly()[this.hourly().length - 1].time.slice(11, 16))
            .fontSize(11).fontColor(UI_COLOR_TEXT_TERTIARY)
        }.width('100%')
      } else {
        Text('这一天缺少逐小时预报，暂时无法绘制趋势。')
          .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY)
          .padding({ top: 35, bottom: 35 }).width('100%').textAlign(TextAlign.Center)
      }
    }
    .padding(UI_CARD_PADDING).width('100%')
    .backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS)
    .border({ width: 1, color: UI_COLOR_BORDER })
    .shadow({ radius: 12, color: UI_SHADOW_SOFT_COLOR, offsetY: 3 })
  }

  @Builder
  private moreDetails() {
    Column({ space: 12 }) {
      Row({ space: 12 }) {
        Column({ space: 4 }) {
          Text('更多天气指标')
            .fontSize(16).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
          Text('湿度、UV、风向与日照')
            .fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)

        Text(this.detailsOpen ? '收起  −' : '展开  +')
          .fontSize(13).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY_DARK)
      }
      .width('100%').height(48)
      .onClick(() => {
        this.getUIContext().animateTo({ duration: UI_MOTION_MEDIUM, curve: Curve.EaseOut }, () => {
          this.detailsOpen = !this.detailsOpen;
        });
      })

      if (this.detailsOpen) {
        Grid() {
          GridItem() {
            this.tinyMetric('湿度',
              this.number(this.maxHourValue('humidity')) +
                (this.maxHourValue('humidity') === null ? '' : '%'), '全天最高')
          }
          GridItem() {
            this.tinyMetric('UV 指数',
              this.number(this.optional(this.selected()?.uvIndexMax), 1), '全天最高')
          }
          GridItem() {
            this.tinyMetric('最大阵风',
              this.number(this.optional(this.selected()?.windGustMaxMs), 1) + ' m/s', '全天最大')
          }
          GridItem() {
            this.tinyMetric('能见度',
              this.minVisibility() === null ? '--' :
                this.number(this.minVisibility()! / 1000, 1) + ' km', '全天最低')
          }
          GridItem() {
            this.tinyMetric('平均云量',
              this.number(this.averageCloud()) +
                (this.averageCloud() === null ? '' : '%'), '全天小时均值')
          }
          GridItem() {
            this.tinyMetric('露点', this.number(this.maxHourValue('dew'), 1) + '°', '逐小时最高')
          }
          GridItem() {
            this.tinyMetric('风向', this.windDirectionLabel(), '较强风时段')
          }
          GridItem() {
            this.tinyMetric('日照', this.sunshineText(), '全天日照时长')
          }
          GridItem() {
            this.tinyMetric('日出', this.clock(this.selected()?.sunrise || null), '当地预报时间')
          }
          GridItem() {
            this.tinyMetric('日落', this.clock(this.selected()?.sunset || null), '当地预报时间')
          }
          GridItem() {
            this.tinyMetric('降雪总量',
              this.number(this.optional(this.selected()?.snowfallSumCm), 1) + ' cm', '全天累计')
          }
          GridItem() {
            this.tinyMetric('降水总量',
              this.number(this.optional(this.selected()?.precipitationSumMm), 1) + ' mm', '全天累计')
          }
        }
        .columnsTemplate('1fr 1fr').columnsGap(10).rowsGap(10).width('100%')

        Text('数据源：' + (this.forecast?.sourceMode === 'demo' ? '演示场景' : 'Open-Meteo') +
          ' · 缺失字段以 -- 表示')
          .fontSize(11).fontColor(UI_COLOR_TEXT_TERTIARY).width('100%')

        if (this.forecast !== null && this.forecast.missingFields.length > 0) {
          Text('部分天气指标尚未完整提供。')
            .fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
        }
      }
    }
    .padding(UI_CARD_PADDING)
    .backgroundColor(UI_COLOR_CARD)
    .borderRadius(UI_MAIN_RADIUS)
    .border({ width: 1, color: UI_COLOR_BORDER })
    .width('100%')
  }

  @Builder
  private airDetails() {
    Column({ space: 12 }) {
      Row({ space: 12 }) {
        Column({ space: 4 }) {
          Text('空气质量').fontSize(16).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
          Text('US AQI ' + this.number(this.airMaximum('aqi')) + ' · ' + this.aqiLabel(this.airMaximum('aqi')))
            .fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        Text(this.airOpen ? '收起  −' : '展开  +')
          .fontSize(13).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY_DARK)
      }.width('100%').height(48).onClick(() => {
        this.getUIContext().animateTo({ duration: UI_MOTION_MEDIUM, curve: Curve.EaseOut }, () => {
          this.airOpen = !this.airOpen;
        });
      })
      if (this.airOpen) {
        if (this.airQuality === null) {
          Text(this.airLoading ? '空气质量获取中…' : '空气质量服务暂不可用。')
            .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY)
        } else {
          Grid() {
            GridItem() { this.tinyMetric('US AQI', this.number(this.airMaximum('aqi')), '当日最高') }
            GridItem() { this.tinyMetric('PM2.5', this.number(this.airAverage('pm25'), 1) + ' μg/m³', '当日小时均值') }
            GridItem() { this.tinyMetric('PM10', this.number(this.airAverage('pm10'), 1) + ' μg/m³', '当日小时均值') }
            GridItem() { this.tinyMetric('NO₂', this.number(this.airMaximum('no2'), 1) + ' μg/m³', '当日最高') }
            GridItem() { this.tinyMetric('O₃', this.number(this.airMaximum('ozone'), 1) + ' μg/m³', '当日最高') }
          }.columnsTemplate('1fr 1fr').columnsGap(10).rowsGap(10).width('100%')
          Text(this.airAdvice()).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Text('更新于 ' + this.updated(this.airQuality.fetchedAt))
            .fontSize(11).fontColor(UI_COLOR_TEXT_TERTIARY)
        }
        if (this.airError) { Text(this.airError).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY) }
        Text('空气质量是出行参考，不参与保暖档位计算。')
          .fontSize(11).fontColor(UI_COLOR_TEXT_TERTIARY)
      }
    }.padding(UI_CARD_PADDING).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS)
    .border({ width: 1, color: UI_COLOR_BORDER }).width('100%')
  }

  build() {
    Column({ space: 17 }) {
      if (this.showHeader) {
        Row({ space: 12 }) {
          Button('‹').width(42).height(42).fontSize(26).fontColor(UI_COLOR_PRIMARY_DARK)
            .backgroundColor(UI_COLOR_PRIMARY_SOFT).borderRadius(21).onClick(() => this.onBack())
          Column({ space: 3 }) {
            Text('WEATHER / FORECAST').fontSize(10).letterSpacing(1.2).fontColor(UI_COLOR_PRIMARY)
            Text('天气看板').fontSize(UI_FONT_PAGE_TITLE).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
            Text(this.regionLabel).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY)
              .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
          Button(this.loading || this.airLoading ? '更新中' : '刷新')
            .fontSize(13).fontColor(UI_COLOR_PRIMARY_DARK).backgroundColor(UI_COLOR_PRIMARY_SOFT)
            .borderRadius(UI_CONTROL_RADIUS).onClick(() => this.onRefresh())
        }.width('100%')
      }

      if (this.forecastError) {
        Text((this.forecast === null ? '' : '正在显示缓存 · ') + this.forecastError)
          .fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      }
      if (this.forecast === null || this.selected() === null) {
        Column({ space: 10 }) {
          Text(this.loading ? '正在获取天气' : '天气预报暂不可用')
            .fontSize(UI_FONT_SECTION_TITLE).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
          Text('联网后将在这里展示气温曲线、降水变化和未来一周趋势。')
            .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).textAlign(TextAlign.Center)
        }.padding(30).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')
      } else {
        Row() {
          Text('未来 7 天').fontSize(14).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
          Blank()
          Text('左右滑动选择日期').fontSize(11).fontColor(UI_COLOR_TEXT_TERTIARY)
        }.width('100%')
        this.dayStrip()

        Column({ space: 11 }) {
          Row() {
            Text(this.dayLabel(this.selected()!.date) + ' · ' + this.weatherLabel(this.selected()!.weatherCode))
              .fontSize(14).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY_DARK)
            Blank()
            Text('最高 / 最低气温').fontSize(11).fontColor(UI_COLOR_TEXT_SECONDARY)
          }.width('100%')
          Text(this.temp(this.selected()!.temperatureMaxC) + ' / ' + this.temp(this.selected()!.temperatureMinC))
            .fontSize(39).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT).letterSpacing(-1.5)
          Flex({ wrap: FlexWrap.Wrap }) {
            Text('降水概率 ' + this.pct(this.selected()!.precipitationProbabilityMax))
              .fontSize(12).fontWeight(FontWeight.Medium).fontColor('#436B85')
              .padding({ left: 10, right: 10, top: 7, bottom: 7 })
              .backgroundColor('#B6FFFFFF').borderRadius(12).margin({ right: 7, bottom: 5 })
            Text('体感 ' + this.temp(this.selected()!.apparentMinC) + ' ~ ' + this.temp(this.selected()!.apparentMaxC))
              .fontSize(12).fontColor(UI_COLOR_PRIMARY_DARK)
              .padding({ left: 10, right: 10, top: 7, bottom: 7 })
              .backgroundColor('#88FFFFFF').borderRadius(12).margin({ bottom: 5 })
          }.width('100%')
          Text('更新于 ' + this.updated(this.forecast!.fetchedAt) + ' · ' +
            (this.forecast!.sourceMode === 'demo' ? '演示数据' : '实时预报'))
            .fontSize(11).fontColor(UI_COLOR_TEXT_SECONDARY)
        }
        .padding(21).width('100%').borderRadius(UI_MAIN_RADIUS)
        .linearGradient({ angle: 28, colors: [[this.surface(this.selected()), 0], ['#F9FBF7', 1]] })
        .border({ width: 1, color: '#DDE5E1' })

        this.hourlyPlot()

        Column({ space: 7 }) {
          Row({ space: 8 }) {
            Text('穿衣提醒').fontSize(14).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY_DARK)
            Text('WEARCAST').fontSize(10).fontColor(UI_COLOR_PRIMARY).letterSpacing(1)
          }
          Text(this.clothingTrend(this.selected()))
            .fontSize(UI_FONT_BODY).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY_DARK).width('100%')
          Text('这里只依据天气推测；今天的个性化穿搭仍以首页为准。')
            .fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        }.padding(UI_CARD_PADDING).backgroundColor(UI_COLOR_PRIMARY_WASH).borderRadius(UI_MAIN_RADIUS).width('100%')

        this.moreDetails()
        this.airDetails()
      }
    }.padding({ left: UI_PAGE_PADDING, right: UI_PAGE_PADDING, top: 18, bottom: 36 }).width('100%')
  }
}
