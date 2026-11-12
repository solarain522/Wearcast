import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_PRIMARY_GLOW, UI_COLOR_CARD,
  UI_COLOR_BORDER, UI_CHIP_RADIUS, UI_MOTION_FAST, UI_SHADOW_SOFT_COLOR
} from '../../ui/UiTokens';

@Component
export struct ChoiceChip {
  @Prop label: string = '';
  @Prop selected: boolean = false;
  onChoose: () => void = () => {};

  build() {
    Button(this.label)
      .fontSize(13)
      .fontWeight(this.selected ? FontWeight.Medium : FontWeight.Normal)
      .fontColor(this.selected ? '#FFFFFF' : UI_COLOR_PRIMARY_DARK)
      .backgroundColor(this.selected ? UI_COLOR_PRIMARY : UI_COLOR_CARD)
      .linearGradient(this.selected ? {
        angle: 24,
        colors: [[UI_COLOR_PRIMARY, 0.0], [UI_COLOR_PRIMARY_DARK, 1.0]]
      } : {
        angle: 0,
        colors: [[UI_COLOR_CARD, 0.0], ['#FAFBF7', 1.0]]
      })
      .border({ width: 1, color: this.selected ? UI_COLOR_PRIMARY_GLOW : UI_COLOR_BORDER })
      .borderRadius(UI_CHIP_RADIUS)
      .padding({ left: 14, right: 14, top: 8, bottom: 8 })
      .margin({ right: 8, bottom: 8 })
      .scale({ x: this.selected ? 1.025 : 1, y: this.selected ? 1.025 : 1 })
      .shadow(this.selected ? { radius: 8, color: UI_SHADOW_SOFT_COLOR, offsetY: 2 } : { radius: 0, color: '#00000000' })
      .animation({ duration: UI_MOTION_FAST, curve: Curve.EaseOut })
      .onClick(() => this.onChoose())
  }
}
