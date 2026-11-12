import {
  UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_PRIMARY_GLOW,
  UI_COLOR_TEXT_SECONDARY, UI_COLOR_NAV, UI_COLOR_BORDER, UI_MOTION_FAST,
  UI_SHADOW_SOFT_COLOR
} from '../../ui/UiTokens';

@Component
struct BottomNavItem {
  @Prop label: string = '';
  @Prop icon: Resource = $r('app.media.nav_today');
  @Prop selected: boolean = false;
  onChoose: () => void = () => {};

  build() {
    Column({ space: 3 }) {
      Image(this.icon)
        .width(this.selected?22:21).height(this.selected?22:21)
        .objectFit(ImageFit.Contain)
        .opacity(this.selected?1:0.58)
      Text(this.label)
        .fontSize(11)
        .fontWeight(this.selected ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.selected ? UI_COLOR_PRIMARY_DARK : UI_COLOR_TEXT_SECONDARY)
    }
    .layoutWeight(1)
    .height(54)
    .justifyContent(FlexAlign.Center)
    .backgroundColor(this.selected ? UI_COLOR_PRIMARY_SOFT : '#00FFFFFF')
    .linearGradient(this.selected ? {
      angle: 22,
      colors: [[UI_COLOR_PRIMARY_SOFT, 0.0], [UI_COLOR_PRIMARY_GLOW, 1.0]]
    } : {
      angle: 0,
      colors: [['#00FFFFFF', 0.0], ['#00FFFFFF', 1.0]]
    })
    .borderRadius(18)
    .scale({ x: this.selected ? 1.018 : 1, y: this.selected ? 1.018 : 1 })
    .animation({ duration: UI_MOTION_FAST, curve: Curve.EaseOut })
    .onClick(() => this.onChoose())
  }
}

@Component
export struct BottomNav {
  @Prop selected: number = 0;
  onChange: (index: number) => void = (_index: number) => {};

  build() {
    Row({ space: 4 }) {
      BottomNavItem({ label: '今天', icon: $r('app.media.nav_today'), selected: this.selected === 0, onChoose: () => this.onChange(0) })
      BottomNavItem({ label: '安排', icon: $r('app.media.nav_schedule'), selected: this.selected === 1, onChoose: () => this.onChange(1) })
      BottomNavItem({ label: '衣柜', icon: $r('app.media.nav_wardrobe'), selected: this.selected === 2, onChoose: () => this.onChange(2) })
      BottomNavItem({ label: '我的', icon: $r('app.media.nav_profile'), selected: this.selected === 3, onChoose: () => this.onChange(3) })
    }
    .width('100%')
    .backgroundColor(UI_COLOR_NAV)
    .border({ width: 1, color: UI_COLOR_BORDER })
    .borderRadius(24)
    .padding(5)
    .margin({ left: 14, right: 14, top: 6, bottom: 10 })
    .shadow({ radius: 18, color: UI_SHADOW_SOFT_COLOR, offsetY: 5 })
  }
}
