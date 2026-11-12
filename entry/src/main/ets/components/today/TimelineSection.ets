import { TimelineItem } from '../../domain/models';
import {
  UI_COLOR_CARD, UI_COLOR_BORDER, UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY,
  UI_COLOR_TIMELINE_ACCENT, UI_COLOR_TIMELINE_SOFT, UI_MAIN_RADIUS,
  UI_FONT_BODY, UI_FONT_AUX, UI_FONT_CAPTION, UI_SHADOW_SOFT_COLOR
} from '../../ui/UiTokens';
import { SectionHeader } from '../common/SectionHeader';

function shortTime(iso: string): string {
  return iso.length >= 16 ? iso.slice(11, 16) : iso;
}

@Component
export struct TimelineSection {
  @Prop items: TimelineItem[] = [];

  build() {
    Column({ space: 14 }) {
      SectionHeader({ title: '今天的穿脱节奏', hint: '按活动时段', accent: true })
      Column({ space: 0 }) {
        ForEach(this.items, (item: TimelineItem, index: number) => {
          Row({ space: 11 }) {
            Column({ space: 2 }) {
              Text(shortTime(item.start))
                .fontSize(UI_FONT_AUX)
                .fontWeight(FontWeight.Bold)
                .fontColor(UI_COLOR_TEXT)
              Text(shortTime(item.end))
                .fontSize(UI_FONT_CAPTION)
                .fontColor(UI_COLOR_TEXT_SECONDARY)
            }.width(52).alignItems(HorizontalAlign.Start)

            Column({ space: 0 }) {
              Stack() {
                Column().width(16).height(16).borderRadius(8).backgroundColor(UI_COLOR_TIMELINE_SOFT)
                Column().width(7).height(7).borderRadius(4).backgroundColor(UI_COLOR_TIMELINE_ACCENT)
              }.width(18).height(18)
              if (index < this.items.length - 1) {
                Column()
                  .width(2).height(50)
                  .linearGradient({
                    direction: GradientDirection.Bottom,
                    colors: [[UI_COLOR_TIMELINE_ACCENT, 0.0], ['#33C58A55', 1.0]]
                  })
              }
            }.width(18).alignItems(HorizontalAlign.Center)

            Column({ space: 5 }) {
              Text(item.actions.join('；'))
                .fontSize(UI_FONT_BODY)
                .fontWeight(FontWeight.Medium)
                .fontColor(UI_COLOR_TEXT)
                .width('100%')
              Text(item.note)
                .fontSize(UI_FONT_CAPTION)
                .fontColor(UI_COLOR_TEXT_SECONDARY)
                .width('100%')
            }.layoutWeight(1).alignItems(HorizontalAlign.Start).padding({ bottom: index < this.items.length - 1 ? 18 : 4 })
          }.width('100%').padding({ top: 10 })
        }, (item: TimelineItem) => item.segmentId)
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 6, bottom: 10 })
      .linearGradient({
        angle: 18,
        colors: [[UI_COLOR_CARD, 0.0], ['#F7F1E9', 1.0]]
      })
      .border({ width: 1, color: UI_COLOR_BORDER })
      .borderRadius(UI_MAIN_RADIUS)
      .shadow({ radius: 14, color: UI_SHADOW_SOFT_COLOR, offsetY: 4 })
    }.width('100%')
  }
}
