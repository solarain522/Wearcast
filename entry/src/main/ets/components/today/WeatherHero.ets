import {
  UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_GLOW, UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY,
  UI_HERO_RADIUS, UI_FONT_HERO_TEMP, UI_FONT_AUX, UI_FONT_CAPTION, UI_CONTROL_RADIUS,
  UI_SHADOW_COLOR, UI_MOTION_FAST
} from '../../ui/UiTokens';

const WEATHER_TEXTURE_LINES:number[] = [0,1,2,3,4,5,6,7];

@Component
export struct WeatherHero {
  @Prop dateLabel: string = '';
  @Prop regionLabel: string = '';
  @Prop temperature: string = '--°';
  @Prop range: string = '';
  @Prop mood: string = '';
  @Prop hint: string = '';
  @Prop meta: string = '';
  @Prop rainMetric: string = '--';
  @Prop humidityMetric: string = '--';
  @Prop gustMetric: string = '--';
  @Prop uvMetric: string = '--';
  @Prop surfaceColor: string = '#DDE9EF';
  @Prop loading: boolean = false;
  onRefresh: () => void = () => {};
  onOpenDashboard: () => void = () => {};

  @Builder
  private metric(label:string, value:string) {
    Column({ space: 2 }) {
      Text(label).fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
      Text(value).fontSize(14).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT)
        .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .layoutWeight(1)
    .padding({ top: 7, bottom: 7, left: 4, right: 4 })
    .backgroundColor('#65FFFFFF')
    .borderRadius(12)
    .border({ width: 1, color: '#4FFFFFFF' })
    .backdropBlur(8)
  }

  build() {
    Stack({ alignContent: Alignment.TopEnd }) {
      // Large, blurred geometric fields create depth without becoming illustrative noise.
      Column()
        .width(190).height(190).borderRadius(95)
        .backgroundColor('#A9CBC3').opacity(0.34).blur(28)
        .offset({ x: 58, y: -58 })
      Column()
        .width(112).height(112).borderRadius(56)
        .backgroundColor('#FFF1C8').opacity(0.48).blur(22)
        .offset({ x: -206, y: 120 })
      Column()
        .width(74).height(74).borderRadius(37)
        .backgroundColor('#FFFFFF').opacity(0.46).blur(14)
        .offset({ x: -28, y: 156 })

      // A very low-contrast editorial line texture keeps the surface from feeling digitally flat.
      Column({ space: 13 }) {
        ForEach(WEATHER_TEXTURE_LINES, (_line: number) => {
          Divider().color('#486E681A').strokeWidth(1)
        }, (line: number) => String(line))
      }
      .width('118%')
      .rotate({ angle: -10 })
      .offset({ x: 28, y: 34 })
      .opacity(0.72)

      Column({ space: 18 }) {
        Row() {
          Column({ space: 3 }) {
            Row({ space: 7 }) {
              Column().width(7).height(7).borderRadius(4).backgroundColor(UI_COLOR_PRIMARY_DARK).opacity(0.78)
              Text('TODAY / WEATHER')
                .fontSize(UI_FONT_CAPTION)
                .fontWeight(FontWeight.Medium)
                .fontColor(UI_COLOR_PRIMARY_DARK)
            }
            Text('今天')
              .fontSize(28)
              .fontWeight(FontWeight.Bold)
              .fontColor(UI_COLOR_TEXT)
          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
          Button(this.loading ? '更新中' : '刷新')
            .fontSize(12)
            .fontColor(UI_COLOR_PRIMARY_DARK)
            .backgroundColor('#BFFFFFFF')
            .border({ width: 1, color: '#7FFFFFFF' })
            .borderRadius(UI_CONTROL_RADIUS)
            .backdropBlur(12)
            .scale({ x: this.loading ? 0.98 : 1, y: this.loading ? 0.98 : 1 })
            .animation({ duration: UI_MOTION_FAST, curve: Curve.EaseOut })
            .onClick(() => this.onRefresh())
        }.width('100%')

        Row() {
          Text(this.temperature)
            .fontSize(UI_FONT_HERO_TEMP)
            .fontWeight(FontWeight.Bold)
            .fontColor(UI_COLOR_TEXT)
            .letterSpacing(-2)
            .layoutWeight(1)
          Column({ space: 7 }) {
            Text(this.mood)
              .fontSize(12)
              .fontWeight(FontWeight.Medium)
              .fontColor(UI_COLOR_PRIMARY_DARK)
              .padding({ left: 11, right: 11, top: 6, bottom: 6 })
              .backgroundColor('#AFFFFFFF')
              .border({ width: 1, color: '#6FFFFFFF' })
              .borderRadius(16)
              .backdropBlur(10)
            Text(this.range)
              .fontSize(UI_FONT_AUX)
              .fontColor(UI_COLOR_TEXT_SECONDARY)
          }.alignItems(HorizontalAlign.End)
        }.width('100%').alignItems(VerticalAlign.Center)

        Row({ space: 12 }) {
          Column({ space: 5 }) {
            Text(this.regionLabel + ' · ' + this.dateLabel)
              .fontSize(UI_FONT_AUX)
              .fontWeight(FontWeight.Medium)
              .fontColor(UI_COLOR_TEXT)
              .width('100%')
            Text(this.hint)
              .fontSize(15)
              .fontWeight(FontWeight.Medium)
              .fontColor(UI_COLOR_PRIMARY_DARK)
              .width('100%')
            if (this.meta !== '') {
              Text(this.meta)
                .fontSize(UI_FONT_CAPTION)
                .fontColor(UI_COLOR_TEXT_SECONDARY)
                .width('100%')
            }
          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
          Column({ space: 4 }) {
            Text('WC').fontSize(12).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY_DARK)
            Text('01').fontSize(9).fontColor(UI_COLOR_TEXT_SECONDARY)
          }
          .width(42).height(42).justifyContent(FlexAlign.Center)
          .backgroundColor('#80FFFFFF').borderRadius(21).backdropBlur(10)
          .border({ width: 1, color: '#66FFFFFF' })
        }.width('100%')


        Column({space:6}) {
          Row({space:6}) {
            this.metric('今日最高降水概率', this.rainMetric)
            this.metric('当前湿度', this.humidityMetric)
          }.width('100%')
          Row({space:6}) {
            this.metric('当前阵风', this.gustMetric)
            this.metric('今日最高 UV', this.uvMetric)
          }.width('100%')
        }.width('100%')

        Button('查看天气看板 · 未来 7 天  ›')
          .height(38)
          .width('100%')
          .fontSize(UI_FONT_CAPTION)
          .fontWeight(FontWeight.Medium)
          .fontColor(UI_COLOR_PRIMARY_DARK)
          .backgroundColor('#8AFFFFFF')
          .border({ width: 1, color: '#66FFFFFF' })
          .borderRadius(UI_CONTROL_RADIUS)
          .backdropBlur(10)
          .onClick(() => this.onOpenDashboard())
      }
      .padding({ left: 20, right: 20, top: 20, bottom: 20 })
      .width('100%')
    }
    .width('100%')
    .linearGradient({
      angle: 28,
      colors: [[this.surfaceColor, 0.0], ['#F9FBF3', 0.72], [UI_COLOR_PRIMARY_GLOW, 1.0]]
    })
    .borderRadius(UI_HERO_RADIUS)
    .clip(true)
    .shadow({ radius: 24, color: UI_SHADOW_COLOR, offsetY: 8 })
  }
}
