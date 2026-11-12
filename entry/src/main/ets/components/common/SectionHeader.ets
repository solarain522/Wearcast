import { UI_COLOR_PRIMARY, UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY, UI_FONT_SECTION_TITLE, UI_FONT_CAPTION } from '../../ui/UiTokens';

@Component
export struct SectionHeader {
  @Prop title: string = '';
  @Prop hint: string = '';
  @Prop accent: boolean = false;

  build() {
    Row() {
      Column({ space: 3 }) {
        if (this.accent) {
          Text('WEARCAST')
            .fontSize(9)
            .fontWeight(FontWeight.Medium)
            .fontColor(UI_COLOR_PRIMARY)
            .width('100%')
        }
        Text(this.title)
          .fontSize(UI_FONT_SECTION_TITLE)
          .fontWeight(FontWeight.Bold)
          .fontColor(UI_COLOR_TEXT)
          .width('100%')
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      if (this.hint !== '') {
        Text(this.hint)
          .fontSize(UI_FONT_CAPTION)
          .fontColor(UI_COLOR_TEXT_SECONDARY)
      }
    }.width('100%').alignItems(VerticalAlign.Bottom)
  }
}
