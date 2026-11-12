import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_SOFT, UI_COLOR_PRIMARY_GLOW, UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY,
  UI_FONT_PAGE_TITLE, UI_FONT_AUX, UI_FONT_CAPTION, UI_CONTROL_RADIUS, UI_MOTION_FAST, UI_SHADOW_SOFT_COLOR
} from '../../ui/UiTokens';

@Component
export struct PageHeader {
  @Prop title: string = '';
  @Prop subtitle: string = '';
  @Prop eyebrow: string = '';
  @Prop actionLabel: string = '';
  onAction: () => void = () => {};

  build() {
    Row() {
      Column({ space: 4 }) {
        if (this.eyebrow !== '') {
          Row({ space: 7 }) {
            Column().width(18).height(2).borderRadius(1)
              .linearGradient({direction:GradientDirection.Right,colors:[[UI_COLOR_PRIMARY,0.0],[UI_COLOR_PRIMARY_GLOW,1.0]]})
            Text(this.eyebrow)
              .fontSize(UI_FONT_CAPTION)
              .fontWeight(FontWeight.Medium)
              .fontColor(UI_COLOR_PRIMARY)
          }.width('100%')
        }
        Text(this.title)
          .fontSize(UI_FONT_PAGE_TITLE)
          .fontWeight(FontWeight.Bold)
          .fontColor(UI_COLOR_TEXT)
          .width('100%')
        if (this.subtitle !== '') {
          Text(this.subtitle)
            .fontSize(UI_FONT_AUX)
            .fontColor(UI_COLOR_TEXT_SECONDARY)
            .maxLines(1)
            .width('100%')
        }
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      if (this.actionLabel !== '') {
        Button(this.actionLabel)
          .fontSize(13)
          .fontColor(UI_COLOR_PRIMARY)
          .backgroundColor(UI_COLOR_PRIMARY_SOFT)
          .linearGradient({angle:18,colors:[[UI_COLOR_PRIMARY_SOFT,0.0],['#F7FBF9',1.0]]})
          .border({width:1,color:'#D7E6E0'})
          .shadow({radius:8,color:UI_SHADOW_SOFT_COLOR,offsetY:2})
          .borderRadius(UI_CONTROL_RADIUS)
          .animation({duration:UI_MOTION_FAST,curve:Curve.EaseOut})
          .onClick(() => this.onAction())
      }
    }.width('100%').alignItems(VerticalAlign.Center)
  }
}
