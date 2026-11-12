import { UI_COLOR_PRIMARY, UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY, UI_FONT_BODY, UI_FONT_AUX } from '../../ui/UiTokens';

@Component
export struct SettingRow {
  @Prop label: string = '';
  @Prop value: string = '';
  @Prop actionable: boolean = true;
  onChoose: () => void = () => {};

  build() {
    Row() {
      Text(this.label)
        .fontSize(UI_FONT_BODY)
        .fontColor(UI_COLOR_TEXT)
        .layoutWeight(1)
      if (this.value !== '') {
        Text(this.value)
          .fontSize(UI_FONT_AUX)
          .fontColor(UI_COLOR_TEXT_SECONDARY)
          .maxLines(1)
          .margin({ right: this.actionable ? 10 : 0 })
      }
      if (this.actionable) {
        Text('›').fontSize(21).fontColor(UI_COLOR_PRIMARY)
      }
    }
    .width('100%')
    .padding({ top: 15, bottom: 15 })
    .onClick(() => { if (this.actionable) this.onChoose(); })
  }
}
