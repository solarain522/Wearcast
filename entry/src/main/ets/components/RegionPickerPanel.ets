import { RegionOption } from '../data/RegionClient';
import { PageHeader } from './common/PageHeader';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_CARD,
  UI_COLOR_TEXT_SECONDARY, UI_CARD_PADDING, UI_CARD_RADIUS, UI_MAIN_RADIUS, UI_CONTROL_RADIUS,
  UI_MOTION_PAGE, UI_SHADOW_SOFT_COLOR
} from '../ui/UiTokens';

@Component
export struct RegionPickerPanel {
  @Prop query: string = '';
  @Prop catalogStatus: string = '';
  @Prop results: RegionOption[] = [];
  @Prop provinces: RegionOption[] = [];
  @Prop cities: RegionOption[] = [];
  @Prop counties: RegionOption[] = [];
  @Prop provinceIndex: number = 0;
  @Prop cityIndex: number = 0;
  @Prop countyIndex: number = 0;
  @Prop busy: boolean = false;
  @Prop candidateId: string = '';
  @Prop candidateLabel: string = '';

  onBack: () => void = () => {};
  onQueryChange: (value: string) => void = (_value: string) => {};
  onSearch: () => void = () => {};
  onShowWheels: () => void = () => {};
  onSelectResult: (item: RegionOption) => void = (_item: RegionOption) => {};
  onProvinceChange: (index: number) => void = (_index: number) => {};
  onCityChange: (index: number) => void = (_index: number) => {};
  onCountyChange: (index: number) => void = (_index: number) => {};
  onConfirm: () => void = () => {};

  build() {
    Column({ space: 16 }) {
      PageHeader({
        title: '选择地区',
        subtitle: '搜索或按省 / 市 / 区县逐级选择',
        eyebrow: 'LOCATION',
        actionLabel: '返回',
        onAction: () => this.onBack()
      })

      Column({ space: 12 }) {
        Row({ space: 8 }) {
          TextInput({ placeholder: '搜索城市或区县，例如：雁塔区', text: this.query })
            .layoutWeight(1).height(46).onChange((v: string) => this.onQueryChange(v))
          Button('搜索').height(46).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS)
            .onClick(() => this.onSearch())
        }.width('100%')
        if (this.catalogStatus !== '') {
          Text(this.catalogStatus).fontSize(12).fontColor('#8E5D2B').width('100%')
        }
      }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
        .linearGradient({angle:16,colors:[[UI_COLOR_CARD,0.0],['#F1F6F3',1.0]]})
        .border({width:1,color:'#E7ECE8'}).shadow({radius:12,color:UI_SHADOW_SOFT_COLOR,offsetY:3})

      Column({ space: 10 }) {
        if (this.results.length > 0) {
          Row() {
            Text('搜索结果').fontWeight(FontWeight.Medium).layoutWeight(1)
            Button('返回三级选择').fontSize(12).backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
              .onClick(() => this.onShowWheels())
          }.width('100%')
          Scroll() {
            Column({ space: 8 }) {
              ForEach(this.results, (r: RegionOption) => {
                Button(r.label + (this.candidateId === r.id ? '  ✓' : ''))
                  .fontColor(this.candidateId === r.id ? '#FFFFFF' : UI_COLOR_PRIMARY_DARK)
                  .backgroundColor(this.candidateId === r.id ? UI_COLOR_PRIMARY : UI_COLOR_PRIMARY_SOFT)
                  .borderRadius(UI_CONTROL_RADIUS).width('100%')
                  .onClick(() => this.onSelectResult(r))
              }, (r: RegionOption) => r.id)
            }.width('100%')
          }.height(220).width('100%')
        } else {
          Text('三级地区').fontWeight(FontWeight.Medium).width('100%')
          Row({ space: 4 }) {
            Column({ space: 4 }) {
              Text('省 / 自治区').fontColor(UI_COLOR_TEXT_SECONDARY).fontSize(12)
              if (this.provinces.length > 0) {
                TextPicker({ range: this.provinces.map((r: RegionOption) => r.name) })
                  .selectedIndex(this.provinceIndex).canLoop(false).defaultPickerItemHeight(38)
                  .selectedTextStyle({ color: UI_COLOR_PRIMARY, font: { size: 15, weight: FontWeight.Medium } })
                  .textStyle({ color: '#546A68', font: { size: 13 } })
                  .onChange((_value: string | string[], index: number | number[]) => {
                    if (typeof index === 'number') this.onProvinceChange(index);
                  }).width('100%').height(190)
              } else {
                Text('加载中…').fontColor('#81918F').fontSize(12).height(190)
              }
            }.layoutWeight(1)
            Column({ space: 4 }) {
              Text('市 / 州').fontColor(UI_COLOR_TEXT_SECONDARY).fontSize(12)
              if (this.cities.length > 0) {
                TextPicker({ range: this.cities.map((r: RegionOption) => r.name) })
                  .selectedIndex(this.cityIndex).canLoop(false).defaultPickerItemHeight(38)
                  .selectedTextStyle({ color: UI_COLOR_PRIMARY, font: { size: 15, weight: FontWeight.Medium } })
                  .textStyle({ color: '#546A68', font: { size: 13 } })
                  .onChange((_value: string | string[], index: number | number[]) => {
                    if (typeof index === 'number') this.onCityChange(index);
                  }).width('100%').height(190)
              } else {
                Text(this.busy ? '加载中…' : '暂无城市').fontColor('#81918F').fontSize(12).height(190)
              }
            }.layoutWeight(1)
            Column({ space: 4 }) {
              Text('区 / 县').fontColor(UI_COLOR_TEXT_SECONDARY).fontSize(12)
              if (this.counties.length > 0) {
                TextPicker({ range: this.counties.map((r: RegionOption) => r.name) })
                  .selectedIndex(this.countyIndex).canLoop(false).defaultPickerItemHeight(38)
                  .selectedTextStyle({ color: UI_COLOR_PRIMARY, font: { size: 15, weight: FontWeight.Medium } })
                  .textStyle({ color: '#546A68', font: { size: 13 } })
                  .onChange((_value: string | string[], index: number | number[]) => {
                    if (typeof index === 'number') this.onCountyChange(index);
                  }).width('100%').height(190)
              } else {
                Text(this.busy ? '加载中…' : '使用市级').fontColor('#81918F').fontSize(12).height(190)
              }
            }.layoutWeight(1)
          }.width('100%')
        }
        if (this.busy) {
          Text('正在更新地区…').fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        }
        if (this.candidateLabel !== '') {
          Column({ space: 9 }) {
            Text('待确认地区').fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            Text(this.candidateLabel).fontColor(UI_COLOR_PRIMARY_DARK).fontSize(15).fontWeight(FontWeight.Medium).width('100%')
            Button('确定并使用此地区').height(48).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%')
              .enabled(!this.busy).onClick(() => this.onConfirm())
          }.padding({ top: 10 }).width('100%')
        }
      }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
        .linearGradient({angle:20,colors:[[UI_COLOR_CARD,0.0],['#F7F8F4',0.55],['#EEF4F1',1.0]]})
        .border({width:1,color:'#E7ECE8'}).shadow({radius:12,color:UI_SHADOW_SOFT_COLOR,offsetY:3})
    }.width('100%')
      .transition(TransitionEffect.OPACITY.animation({duration:UI_MOTION_PAGE}).combine(TransitionEffect.translate({y:14})))
  }
}
