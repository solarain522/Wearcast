import { RoutineSegment } from '../domain/models';
import { ChoiceChip } from './common/ChoiceChip';
import { PageHeader } from './common/PageHeader';
import { SectionHeader } from './common/SectionHeader';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_CARD, UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY,
  UI_COLOR_DANGER, UI_COLOR_DANGER_BG, UI_CARD_PADDING, UI_MAIN_RADIUS, UI_CONTROL_RADIUS, UI_SECTION_GAP,
  UI_MOTION_PAGE, UI_SHADOW_SOFT_COLOR, UI_FONT_AUX, UI_FONT_CAPTION
} from '../ui/UiTokens';

@Component
export struct SegmentEditor {
  @Prop editing: RoutineSegment = {
    id:'',label:'',startHHmm:'08:00',endHHmm:'09:00',environment:'mixed',outdoorMinutes:0,
    activity:'light',transport:'none',indoorClimate:'unknown',dressCode:'casual'
  };
  @Prop isNew: boolean = false;
  @Prop errorMessage: string = '';
  @State private pickerTarget: string = '';
  // The wheel edits a local draft. Parent state is updated only on '完成',
  // avoiding @Prop feedback delays while TextPicker is still spinning.
  @State private pickerDraft: string = '08:00';
  @Prop timeZoneHint: string = '';
  onFieldChange: (field: string, value: string) => void = (_field: string, _value: string) => {};
  onSave: () => void = () => {};
  onCancel: () => void = () => {};

  private hours():string[] {
    const out:string[]=[];for(let i=0;i<24;i++)out.push(String(i).padStart(2,'0'));return out;
  }
  private minutes():string[] {
    const out:string[]=[];for(let i=0;i<60;i++)out.push(String(i).padStart(2,'0'));return out;
  }
  private hourIndex(value:string):number {const x=Number(value.slice(0,2));return Number.isFinite(x)&&x>=0&&x<24?x:0;}
  private minuteIndex(value:string):number {const x=Number(value.slice(3,5));return Number.isFinite(x)&&x>=0&&x<60?x:0;}
  private setHour(value:string):void {
    this.pickerDraft=value+':'+this.pickerDraft.slice(3,5);
  }
  private setMinute(value:string):void {
    this.pickerDraft=this.pickerDraft.slice(0,2)+':'+value;
  }
  private nameError():string {
    return this.errorMessage.includes('缺少名称') ? this.errorMessage : '';
  }
  private timeError():string {
    if(this.errorMessage.includes('结束必须') || this.errorMessage.includes('跨午夜') ||
      this.errorMessage.includes('时段不能重叠') || this.errorMessage.includes('开始和结束时间')) return this.errorMessage;
    return '';
  }
  private environmentError():string {
    if(this.errorMessage.includes('室外时长') || this.errorMessage.includes('纯室内')) return this.errorMessage;
    return '';
  }
  private generalError():string {
    if(this.errorMessage==='' || this.nameError()!=='' || this.timeError()!=='' || this.environmentError()!=='') return '';
    return this.errorMessage;
  }

  @Builder
  private timeField(label:string,field:string,value:string) {
    Column({space:6}) {
      Text(label).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
      Button(this.pickerTarget===field?this.pickerDraft:value)
        .height(48).fontSize(18).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY_DARK)
        .backgroundColor(this.pickerTarget===field?UI_COLOR_PRIMARY_SOFT:'#F6F8F6')
        .border({width:1,color:this.pickerTarget===field?UI_COLOR_PRIMARY:'#E2E7E3'})
        .borderRadius(UI_CONTROL_RADIUS).width('100%')
        .onClick(()=>{
          if(this.pickerTarget===field) {this.pickerTarget='';return;}
          this.pickerDraft=value;
          this.pickerTarget=field;
        })
    }.layoutWeight(1).alignItems(HorizontalAlign.Start)
  }

  @Builder
  private timePicker(field:string) {
    Column({space:8}) {
      Text(field==='start'?'选择开始时间':'选择结束时间').fontSize(UI_FONT_AUX).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).width('100%')
      Row({space:6}) {
        TextPicker({range:this.hours(),selected:this.hourIndex(this.pickerDraft)})
          .layoutWeight(1).height(138).canLoop(true).gradientHeight(28)
          .selectedTextStyle({color:UI_COLOR_PRIMARY_DARK,font:{size:21,weight:FontWeight.Medium}})
          .onChange((v:string|string[],_index:number|number[])=>{if(typeof v==='string')this.setHour(v);})
        Text(':').fontSize(22).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT_SECONDARY)
        TextPicker({range:this.minutes(),selected:this.minuteIndex(this.pickerDraft)})
          .layoutWeight(1).height(138).canLoop(true).gradientHeight(28)
          .selectedTextStyle({color:UI_COLOR_PRIMARY_DARK,font:{size:21,weight:FontWeight.Medium}})
          .onChange((v:string|string[],_index:number|number[])=>{if(typeof v==='string')this.setMinute(v);})
      }.width('100%').alignItems(VerticalAlign.Center)
      Button('完成').height(38).fontSize(UI_FONT_CAPTION).backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
        .borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(()=>{
          const chosen:string=this.pickerDraft;
          this.pickerTarget='';
          this.onFieldChange(field,chosen);
        })
    }.padding(12).backgroundColor('#F7F9F6').borderRadius(UI_CONTROL_RADIUS).width('100%')
      .transition(TransitionEffect.OPACITY.animation({duration:180}).combine(TransitionEffect.translate({y:6})))
  }

  build() {
    Column({ space: UI_SECTION_GAP }) {
      PageHeader({
        title: this.isNew ? '添加活动' : '编辑活动',
        subtitle: '活动信息会参与今天的穿衣判断',
        eyebrow: 'ACTIVITY DETAIL',
        actionLabel: '返回',
        onAction: () => this.onCancel()
      })

      Column({ space: 10 }) {
        SectionHeader({ title: '基本信息' })
        Text('活动名称').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        TextInput({ text: this.editing.label, placeholder: '例如：上班通勤' })
          .height(48).onChange((v: string) => this.onFieldChange('label', v))
        if(this.nameError()!=='') {
          Text(this.nameError()).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_DANGER).width('100%')
        }
        if(this.timeZoneHint!=='') {
          Text(this.timeZoneHint).fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        }
        Row({ space: 10 }) {
          this.timeField('开始时间','start',this.editing.startHHmm)
          this.timeField('结束时间','end',this.editing.endHHmm)
        }.width('100%')
        if(this.pickerTarget==='start') { this.timePicker('start') }
        if(this.pickerTarget==='end') { this.timePicker('end') }
        if(this.timeError()!=='') {
          Text(this.timeError()).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_DANGER).width('100%')
            .padding({left:11,right:11,top:9,bottom:9}).backgroundColor(UI_COLOR_DANGER_BG).borderRadius(UI_CONTROL_RADIUS)
        }
      }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
        .linearGradient({angle:16,colors:[[UI_COLOR_CARD,0.0],['#F7F9F5',1.0]]})
        .border({width:1,color:'#E8ECE7'}).shadow({radius:10,color:UI_SHADOW_SOFT_COLOR,offsetY:3})

      Column({ space: 10 }) {
        SectionHeader({ title: '活动场景' })
        Text('主要环境').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ChoiceChip({ label: '室内', selected: this.editing.environment === 'indoor', onChoose: () => this.onFieldChange('environment', 'indoor') })
          ChoiceChip({ label: '室外', selected: this.editing.environment === 'outdoor', onChoose: () => this.onFieldChange('environment', 'outdoor') })
          ChoiceChip({ label: '混合', selected: this.editing.environment === 'mixed', onChoose: () => this.onFieldChange('environment', 'mixed') })
        }.width('100%')
        if (this.editing.environment !== 'indoor') {
          Text('预计室外分钟数').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          TextInput({ text: String(this.editing.outdoorMinutes) }).type(InputType.Number).height(48)
            .onChange((v: string) => this.onFieldChange('outdoor', v))
          if(this.editing.environment==='mixed') {
            Text('按室外分钟数和室温综合推荐。若已知进出时间，可拆成两段活动查看定时提醒。')
              .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          }
        }
        if(this.environmentError()!=='') {
          Text(this.environmentError()).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_DANGER).width('100%')
        }
        Text('交通方式').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ChoiceChip({ label: '无', selected: this.editing.transport === 'none', onChoose: () => this.onFieldChange('transport', 'none') })
          ChoiceChip({ label: '步行', selected: this.editing.transport === 'walk', onChoose: () => this.onFieldChange('transport', 'walk') })
          ChoiceChip({ label: '骑车', selected: this.editing.transport === 'cycle', onChoose: () => this.onFieldChange('transport', 'cycle') })
          ChoiceChip({ label: '公交', selected: this.editing.transport === 'transit', onChoose: () => this.onFieldChange('transport', 'transit') })
          ChoiceChip({ label: '汽车', selected: this.editing.transport === 'car', onChoose: () => this.onFieldChange('transport', 'car') })
        }.width('100%')
        Text('室内环境').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ChoiceChip({ label: '偏凉', selected: this.editing.indoorClimate === 'cool', onChoose: () => this.onFieldChange('climate', 'cool') })
          ChoiceChip({ label: '普通', selected: this.editing.indoorClimate === 'neutral', onChoose: () => this.onFieldChange('climate', 'neutral') })
          ChoiceChip({ label: '偏暖', selected: this.editing.indoorClimate === 'warm', onChoose: () => this.onFieldChange('climate', 'warm') })
          ChoiceChip({ label: '未知', selected: this.editing.indoorClimate === 'unknown', onChoose: () => this.onFieldChange('climate', 'unknown') })
        }.width('100%')
      }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
        .linearGradient({angle:16,colors:[[UI_COLOR_CARD,0.0],['#F7F9F5',1.0]]})
        .border({width:1,color:'#E8ECE7'}).shadow({radius:10,color:UI_SHADOW_SOFT_COLOR,offsetY:3})

      Column({ space: 10 }) {
        SectionHeader({ title: '活动特征' })
        Text('活动强度').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ChoiceChip({ label: '坐着', selected: this.editing.activity === 'sedentary', onChoose: () => this.onFieldChange('activity', 'sedentary') })
          ChoiceChip({ label: '轻度', selected: this.editing.activity === 'light', onChoose: () => this.onFieldChange('activity', 'light') })
          ChoiceChip({ label: '中等', selected: this.editing.activity === 'moderate', onChoose: () => this.onFieldChange('activity', 'moderate') })
        }.width('100%')
        Text('场合').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ChoiceChip({ label: '日常', selected: this.editing.dressCode === 'casual', onChoose: () => this.onFieldChange('dress', 'casual') })
          ChoiceChip({ label: '稍正式', selected: this.editing.dressCode === 'smartCasual', onChoose: () => this.onFieldChange('dress', 'smartCasual') })
        }.width('100%')
      }.padding(UI_CARD_PADDING).borderRadius(UI_MAIN_RADIUS).width('100%')
        .linearGradient({angle:16,colors:[[UI_COLOR_CARD,0.0],['#F7F9F5',1.0]]})
        .border({width:1,color:'#E8ECE7'}).shadow({radius:10,color:UI_SHADOW_SOFT_COLOR,offsetY:3})

      if(this.generalError()!=='') {
        Text(this.generalError()).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_DANGER).width('100%')
          .padding({left:11,right:11,top:9,bottom:9}).backgroundColor(UI_COLOR_DANGER_BG).borderRadius(UI_CONTROL_RADIUS)
      }
      Button('保存活动')
        .height(50).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%')
        .onClick(() => this.onSave())
      Text('保存成功后才会退出编辑；保存失败时当前内容会保留。')
        .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%').textAlign(TextAlign.Center)
      Button('取消')
        .height(44).backgroundColor('#E7EDEC').fontColor(UI_COLOR_PRIMARY_DARK).borderRadius(UI_CONTROL_RADIUS).width('100%')
        .onClick(() => this.onCancel())
    }.width('100%')
      .transition(TransitionEffect.OPACITY.animation({duration:UI_MOTION_PAGE}).combine(TransitionEffect.translate({y:14})))
  }
}
