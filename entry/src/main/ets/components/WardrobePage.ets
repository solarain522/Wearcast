import { common } from '@kit.AbilityKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import {
  WardrobeStore, WardrobeItem, WardrobeCategory,
  WARDROBE_CATEGORIES, WARDROBE_WARMTH,
  wardrobeCategoryLabel, wardrobePhotoUri
} from '../data/WardrobeStore';
import { ChoiceChip } from './common/ChoiceChip';
import { PageHeader } from './common/PageHeader';
import { SectionHeader } from './common/SectionHeader';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_PRIMARY_WASH, UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY,
  UI_COLOR_CARD, UI_COLOR_BORDER, UI_COLOR_WARDROBE_SURFACE, UI_COLOR_DANGER, UI_COLOR_DANGER_BG,
  UI_CARD_PADDING, UI_CARD_RADIUS, UI_MAIN_RADIUS, UI_CONTROL_RADIUS, UI_FONT_BODY, UI_FONT_AUX, UI_FONT_CAPTION,
  UI_MOTION_MEDIUM, UI_MOTION_PAGE, UI_SHADOW_SOFT_COLOR, UI_COLOR_WARDROBE_ACCENT
} from '../ui/UiTokens';

@Component
export struct WardrobePage {
  @Prop mode: string = 'live';
  private store: WardrobeStore | null = null;
  @State private items: WardrobeItem[] = [];
  @State private filter: string = 'all';
  @State private editorOpen: boolean = false;
  @State private editingId: string = '';
  @State private draftName: string = '';
  @State private draftCategory: string = 'top';
  @State private draftWarmth: string = '适中';
  @State private draftColor: string = '';
  @State private draftNote: string = '';
  @State private draftWindproof: boolean = false;
  @State private draftRainproof: boolean = false;
  @State private draftRainReady: boolean = false;
  @State private draftSmartCasual: boolean = false;
  @State private draftPhotoPath: string = '';
  @State private pickedPhotoUri: string = '';
  @State private busy: boolean = false;
  @State private deleteConfirm: boolean = false;
  @State private message: string = '';

  aboutToAppear(): void {
    this.store = new WardrobeStore(this.getUIContext().getHostContext() as common.UIAbilityContext);
    this.loadItems();
  }
  private async loadItems(): Promise<void> {
    if (!this.store) return;
    try {
      this.items = await this.store.load(this.mode);
    } catch (_e) {
      this.message = '衣柜读取失败，请重新打开页面';
    }
  }
  private filteredItems(): WardrobeItem[] {
    if (this.filter === 'all') return this.items;
    return this.items.filter((item: WardrobeItem) => item.category === this.filter);
  }
  private animateLocal(change:()=>void):void {
    this.getUIContext().animateTo({duration:UI_MOTION_MEDIUM,curve:Curve.EaseOut},()=>change());
  }
  private messageIsError(): boolean {
    return this.message.includes('失败') || this.message.includes('请先') || this.message.includes('请检查') ||
      this.message.includes('请控制') || this.message.includes('不可') || this.message.includes('错误');
  }
  private showSuccess(message: string): void {
    this.message = message;
    setTimeout(() => { if (this.message === message) this.message = ''; }, 1800);
  }
  private resetEditor(): void {
    this.editingId = '';
    this.draftName = '';
    this.draftCategory = 'top';
    this.draftWarmth = '适中';
    this.draftColor = '';
    this.draftNote = '';
    this.draftWindproof = false;
    this.draftRainproof = false;
    this.draftRainReady = false;
    this.draftSmartCasual = false;
    this.draftPhotoPath = '';
    this.pickedPhotoUri = '';
    this.deleteConfirm = false;
    this.message = '';
  }
  private addItem(): void {
    this.resetEditor();
    this.animateLocal(()=>{this.editorOpen = true;});
  }
  private editItem(item: WardrobeItem): void {
    this.resetEditor();
    this.editingId = item.id;
    this.draftName = item.name;
    this.draftCategory = item.category;
    this.draftWarmth = item.warmth;
    this.draftColor = item.color;
    this.draftNote = item.note;
    this.draftWindproof = item.windproof === true;
    this.draftRainproof = item.rainproof === true;
    this.draftRainReady = item.rainReady === true;
    this.draftSmartCasual = item.smartCasual === true;
    this.draftPhotoPath = item.photoPath;
    this.animateLocal(()=>{this.editorOpen = true;});
  }
  private async choosePhoto(): Promise<void> {
    try {
      const options = new photoAccessHelper.PhotoSelectOptions();
      options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
      options.maxSelectNumber = 1;
      const picker = new photoAccessHelper.PhotoViewPicker();
      const result = await picker.select(options);
      if (result.photoUris.length > 0) {
        this.pickedPhotoUri = result.photoUris[0];
        this.message = '';
      }
    } catch (_e) {
      this.message = '相册打开失败；请检查模拟器是否安装图库或在真机上尝试';
    }
  }
  private async saveItem(): Promise<void> {
    if (this.busy || !this.store) return;
    const name = this.draftName.trim();
    if (name.length === 0) { this.message = '请先填写衣物名称'; return; }
    if (name.length > 60) { this.message = '名称请控制在 60 字以内'; return; }
    this.busy = true;
    let newPhotoPath: string = '';
    try {
      const now = new Date().toISOString();
      const id = this.editingId || 'garment_' + Date.now().toString();
      const original = this.items.find((item: WardrobeItem) => item.id === id);
      let photoPath = this.draftPhotoPath;
      if (this.pickedPhotoUri) {
        // Unique ID for the photo: a failed edit never overwrites the previous image.
        newPhotoPath = await this.store.importPhoto(this.pickedPhotoUri, id + '_' + Date.now().toString(), this.mode);
        photoPath = newPhotoPath;
      }
      const item: WardrobeItem = {
        id: id, name: name, category: this.draftCategory, warmth: this.draftWarmth,
        color: this.draftColor.trim(), note: this.draftNote.trim(), photoPath: photoPath,
        windproof: this.draftWindproof, rainproof: this.draftRainproof, rainReady: this.draftRainReady,
        smartCasual: this.draftSmartCasual,
        createdAt: original ? original.createdAt : now
      };
      const next = this.editingId ?
        this.items.map((existing: WardrobeItem) => existing.id === id ? item : existing) :
        [item].concat(this.items);
      await this.store.save(this.mode, next);
      this.items = next;
      if (original && original.photoPath && newPhotoPath && original.photoPath !== newPhotoPath) {
        this.store.deletePhoto(original.photoPath);
      }
      this.animateLocal(()=>{this.editorOpen = false;});
      this.showSuccess('衣物已保存（仅存储在本设备）');
    } catch (_e) {
      if (newPhotoPath) this.store.deletePhoto(newPhotoPath);
      this.message = '保存失败，请检查照片格式或设备空间';
    } finally {
      this.busy = false;
    }
  }
  private async removeItem(): Promise<void> {
    if (!this.store || !this.editingId || this.busy) return;
    this.busy = true;
    try {
      const removed = this.items.find((item: WardrobeItem) => item.id === this.editingId);
      const next = this.items.filter((item: WardrobeItem) => item.id !== this.editingId);
      await this.store.save(this.mode, next);
      this.items = next;
      if (removed) this.store.deletePhoto(removed.photoPath);
      this.animateLocal(()=>{this.editorOpen = false;});
      this.deleteConfirm = false;
      this.showSuccess('已删除衣物');
    } catch (_e) {
      this.message = '删除失败，请重试';
    } finally {
      this.busy = false;
    }
  }

  @Builder
  private itemCard(item: WardrobeItem) {
    Column({ space: 9 }) {
      Stack({alignContent:Alignment.Center}) {
        Column({ space: 5 }) {
          Text(wardrobeCategoryLabel(item.category).slice(0,1)).fontSize(22).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY)
          Text('图片不可用时显示类别').fontSize(9).fontColor(UI_COLOR_TEXT_SECONDARY)
        }.justifyContent(FlexAlign.Center).width('100%').height(174).backgroundColor(UI_COLOR_WARDROBE_SURFACE)
        if (item.photoPath) {
          Image(wardrobePhotoUri(item.photoPath)).objectFit(ImageFit.Cover).width('100%').height(174)
        }
      }.width('100%').height(174).borderRadius(16).clip(true)
      Column({space:5}) {
        Text(wardrobeCategoryLabel(item.category))
          .fontSize(9).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY).width('100%')
        Text(item.name).fontSize(UI_FONT_BODY).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).maxLines(2).textOverflow({overflow:TextOverflow.Ellipsis}).width('100%')
        Text(item.warmth + (item.color ? ' · ' + item.color : ''))
          .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).maxLines(2).width('100%')
      }.alignItems(HorizontalAlign.Start).width('100%')
    }.width('100%').padding(10).borderRadius(UI_MAIN_RADIUS)
      .linearGradient({angle:18,colors:[[UI_COLOR_CARD,0.0],['#F7FAF6',1.0]]})
      .border({width:1,color:UI_COLOR_BORDER})
      .shadow({radius:12,color:UI_SHADOW_SOFT_COLOR,offsetY:4})
      .onClick(() => this.editItem(item))
  }

  @Builder
  private itemEditor() {
    Column({ space: 16 }) {
      PageHeader({
        title: this.editingId ? '编辑衣物' : '添加衣物',
        subtitle: '照片和衣物信息仅保存在本设备',
        eyebrow: 'WARDROBE ITEM',
        actionLabel: '返回',
        onAction: () => { this.animateLocal(()=>{this.editorOpen = false;}); this.message = ''; }
      })

      Column({ space: 12 }) {
        Stack({alignContent:Alignment.Center}) {
          Column({ space: 5 }) {
            Text('添加一张衣物照片').fontColor('#728984').fontSize(UI_FONT_BODY)
            Text('统一采用封面裁切；加载失败时保留此占位').fontColor('#94A39F').fontSize(UI_FONT_CAPTION)
          }.justifyContent(FlexAlign.Center).backgroundColor(UI_COLOR_WARDROBE_SURFACE).height(220).width('100%')
          if (this.pickedPhotoUri) {
            Image(this.pickedPhotoUri).objectFit(ImageFit.Cover).height(220).width('100%')
          } else if (this.draftPhotoPath) {
            Image(wardrobePhotoUri(this.draftPhotoPath)).objectFit(ImageFit.Cover).height(220).width('100%')
          }
        }.height(220).width('100%').borderRadius(18).clip(true)
        Button('从相册选择照片').height(44).backgroundColor(UI_COLOR_PRIMARY_SOFT).fontColor(UI_COLOR_PRIMARY_DARK)
          .borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(() => this.choosePhoto())
      }.padding(UI_CARD_PADDING).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')

      Column({ space: 10 }) {
        SectionHeader({ title: '基本信息' })
        Text('衣物名称').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        TextInput({ placeholder: '例如：白色棉质衬衫', text: this.draftName })
          .height(48).onChange((text: string) => this.draftName = text).width('100%')
        Text('分类').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(WARDROBE_CATEGORIES.filter((c: WardrobeCategory) => c.id !== 'all'), (category: WardrobeCategory) => {
            ChoiceChip({ label: category.label, selected: this.draftCategory === category.id, onChoose: () => this.draftCategory = category.id })
          }, (category: WardrobeCategory) => category.id)
        }.width('100%')
        Text('厚度').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(WARDROBE_WARMTH, (warmth: string) => {
            ChoiceChip({ label: warmth, selected: this.draftWarmth === warmth, onChoose: () => this.draftWarmth = warmth })
          }, (warmth: string) => warmth)
        }.width('100%')
      }.padding(UI_CARD_PADDING).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')

      if (this.draftCategory === 'top' || this.draftCategory === 'outer' || this.draftCategory === 'shoes') {
        Column({ space: 10 }) {
          SectionHeader({ title: '功能标签', hint: '只勾选你确认具备的能力' })
          if (this.draftCategory === 'top') {
            Text('场合适配').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            ChoiceChip({ label: '稍正式场合', selected: this.draftSmartCasual, onChoose: () => this.draftSmartCasual = !this.draftSmartCasual })
          }
          if (this.draftCategory === 'outer') {
            Text('天气防护').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            Flex({ wrap: FlexWrap.Wrap }) {
              ChoiceChip({ label: '挡风', selected: this.draftWindproof, onChoose: () => this.draftWindproof = !this.draftWindproof })
              ChoiceChip({ label: '防雨', selected: this.draftRainproof, onChoose: () => this.draftRainproof = !this.draftRainproof })
            }.width('100%')
          }
          if (this.draftCategory === 'shoes') {
            Text('雨天适配').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            ChoiceChip({ label: '适合雨天', selected: this.draftRainReady, onChoose: () => this.draftRainReady = !this.draftRainReady })
          }
        }.padding(UI_CARD_PADDING).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')
      }

      Column({ space: 10 }) {
        SectionHeader({ title: '补充信息', hint: '选填' })
        Text('颜色').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        TextInput({ placeholder: '例如：米白色', text: this.draftColor })
          .height(48).onChange((text: string) => this.draftColor = text).width('100%')
        Text('备注').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        TextInput({ placeholder: '例如：适合日常通勤', text: this.draftNote })
          .height(48).onChange((text: string) => this.draftNote = text).width('100%')
      }.padding(UI_CARD_PADDING).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')

      if (this.message !== '') {
        Text(this.message).fontSize(UI_FONT_AUX).fontColor(this.messageIsError()?UI_COLOR_DANGER:UI_COLOR_PRIMARY_DARK).width('100%')
          .padding({left:11,right:11,top:9,bottom:9}).backgroundColor(this.messageIsError()?UI_COLOR_DANGER_BG:UI_COLOR_PRIMARY_WASH).borderRadius(UI_CONTROL_RADIUS)
      }
      Button(this.busy ? '保存中…' : '保存衣物')
        .height(48).enabled(!this.busy).backgroundColor(UI_COLOR_PRIMARY).borderRadius(UI_CONTROL_RADIUS).width('100%')
        .onClick(() => this.saveItem())

      if (this.editingId) {
        Column({ space: 9 }) {
          if (this.deleteConfirm) {
            Text('确定删除这件衣物及本地照片？此操作不可撤销。').fontColor(UI_COLOR_DANGER).fontSize(UI_FONT_AUX).width('100%')
            Button('确认删除').height(44).enabled(!this.busy).backgroundColor(UI_COLOR_DANGER)
              .width('100%').onClick(() => this.removeItem())
            Button('保留衣物').height(42).backgroundColor('#E9EFED').fontColor('#385953')
              .width('100%').onClick(() => this.deleteConfirm = false)
          } else {
            Button('删除此衣物').height(44).backgroundColor(UI_COLOR_DANGER_BG).fontColor(UI_COLOR_DANGER)
              .width('100%').onClick(() => this.deleteConfirm = true)
          }
        }.padding(UI_CARD_PADDING).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')
      }
    }.width('100%')
      .transition(TransitionEffect.OPACITY.animation({duration:UI_MOTION_PAGE}).combine(TransitionEffect.translate({y:14})))
  }

  build() {
    Column({ space: 16 }) {
      if (this.editorOpen) {
        this.itemEditor()
      } else {
        PageHeader({
          title: '衣柜',
          subtitle: '照片仅存本地 · 可直接参与今天的穿搭匹配',
          eyebrow: 'PERSONAL WARDROBE',
          actionLabel: '＋ 添加',
          onAction: () => this.addItem()
        })

        Stack({alignContent:Alignment.TopEnd}) {
          Column().width(116).height(116).borderRadius(58).backgroundColor(UI_COLOR_WARDROBE_ACCENT).opacity(0.72).blur(18).offset({x:38,y:-38})
          Column().width(64).height(64).borderRadius(32).backgroundColor('#F1D9BC').opacity(0.62).blur(14).offset({x:-222,y:44})
          Row() {
            Column({space:2}) {
              Text(String(this.items.length)).fontSize(34).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_PRIMARY_DARK)
              Text('ITEMS / LOCAL').fontSize(9).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT_SECONDARY)
            }.layoutWeight(1).alignItems(HorizontalAlign.Start)
            Column({space:5}) {
              Text('本地衣柜').fontSize(UI_FONT_BODY).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT)
              Text('照片私密保存 · 可参与今日匹配').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
            }.alignItems(HorizontalAlign.End)
          }.padding({left:18,right:18,top:17,bottom:17}).width('100%')
        }.width('100%').borderRadius(UI_MAIN_RADIUS).clip(true)
          .linearGradient({angle:22,colors:[['#EEF4F0',0.0],['#FBF8F0',1.0]]})
          .border({width:1,color:'#E4E9E4'}).shadow({radius:14,color:UI_SHADOW_SOFT_COLOR,offsetY:4})

        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(WARDROBE_CATEGORIES, (category: WardrobeCategory) => {
            ChoiceChip({ label: category.label, selected: this.filter === category.id, onChoose: () => this.filter = category.id })
          }, (category: WardrobeCategory) => category.id)
        }.width('100%')

        if (this.message !== '') {
          Text(this.message).fontSize(UI_FONT_AUX).fontColor(this.messageIsError()?UI_COLOR_DANGER:UI_COLOR_PRIMARY_DARK)
            .padding({left:12,right:12,top:9,bottom:9}).backgroundColor(this.messageIsError()?UI_COLOR_DANGER_BG:UI_COLOR_PRIMARY_WASH).borderRadius(UI_CONTROL_RADIUS).width('100%')
        }

        if (this.items.length === 0) {
          Column({ space: 12 }) {
            Text('衣柜还是空的').fontSize(20).fontWeight(FontWeight.Bold).fontColor(UI_COLOR_TEXT)
            Text('添加第一件衣物，设置类别、厚度和必要功能标签；“今天”页会用它匹配真实单品。')
              .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).textAlign(TextAlign.Center)
            Button('添加第一件衣物').height(44).backgroundColor(UI_COLOR_PRIMARY).borderRadius(12).onClick(() => this.addItem())
          }.width('100%').padding({ top: 48, bottom: 48, left: 18, right: 18 })
            .backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS)
        } else if (this.filteredItems().length === 0) {
          Column({space:6}) {
            Text('这个分类还是空的').fontSize(UI_FONT_BODY).fontWeight(FontWeight.Medium)
            Text('可以切换分类，或添加一件新的衣物。').fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY)
          }.padding(28).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')
        } else {
          Grid() {
            ForEach(this.filteredItems(), (item: WardrobeItem) => {
              GridItem() { this.itemCard(item) }
            }, (item: WardrobeItem) => item.id)
          }.columnsTemplate('1fr 1fr').columnsGap(12).rowsGap(12).width('100%')
          Text('点击单品可查看详情与编辑 · 所有照片仅保存在本机').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        }
      }
    }.width('100%')
  }
}
