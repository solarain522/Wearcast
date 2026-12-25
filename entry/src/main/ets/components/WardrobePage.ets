import { common } from '@kit.AbilityKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import {
  WardrobeStore, WardrobeItem, WardrobeCategory,
  WARDROBE_CATEGORIES, WARDROBE_WARMTH,
  wardrobeCategoryLabel, wardrobePhotoUri
} from '../data/WardrobeStore';
import { ChoiceChip } from './common/ChoiceChip';
import { GarmentCompareCard } from './GarmentCompareCard';
import { GarmentVisionClient, GarmentVisionSuggestion } from '../data/GarmentVisionClient';
import { GarmentComparison } from '../domain/layered-types';
import { PageHeader } from './common/PageHeader';
import { SectionHeader } from './common/SectionHeader';
import { GARMENT_SUBTYPES, GARMENT_LININGS, GarmentSubtype, GarmentLining, garmentSubtypeLabel, garmentSubtypeGroups, GarmentSubtypeGroup, inferGarmentSubtype } from '../domain/garment-catalog';
import { WARDROBE_ROLE_CHOICES, WardrobeRoleChoice, prepareWardrobeForV2 } from '../domain/wardrobe-v2';
import { LayerRole } from '../domain/layered-types';
import {
  UI_COLOR_PRIMARY, UI_COLOR_PRIMARY_DARK, UI_COLOR_PRIMARY_SOFT, UI_COLOR_PRIMARY_WASH, UI_COLOR_TEXT, UI_COLOR_TEXT_SECONDARY,
  UI_COLOR_CARD, UI_COLOR_BORDER, UI_COLOR_WARDROBE_SURFACE, UI_COLOR_DANGER, UI_COLOR_DANGER_BG,
  UI_CARD_PADDING, UI_CARD_RADIUS, UI_MAIN_RADIUS, UI_CONTROL_RADIUS, UI_FONT_BODY, UI_FONT_AUX, UI_FONT_CAPTION,
  UI_MOTION_MEDIUM, UI_MOTION_PAGE, UI_SHADOW_SOFT_COLOR, UI_COLOR_WARDROBE_ACCENT
} from '../ui/UiTokens';

@Component
export struct WardrobePage {
  @Prop @Watch('reloadForMode') mode: string = 'live';
  @Prop comparisonCount: number = 0;
  onComparisonRecord: (c: GarmentComparison) => void = (_c: GarmentComparison) => {};
  onComparisonUndo: () => void = () => {};
  onItemsChanged: (items: WardrobeItem[]) => void = (_items: WardrobeItem[]) => {};
  private store: WardrobeStore | null = null;
  private loadSequence: number = 0;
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
  @State private draftSubtypeId: string = '';
  @State private draftLiningId: string = 'none';
  @State private draftRoleId: string = '';
  @State private draftStatus: string = 'ready';
  @State private showV2Advanced: boolean = false;
  @State private draftWarmthUnits: string = '';
  @State private draftBulk: string = '';
  @State private draftCarryUnits: string = '';
  @State private draftMaxInnerBulk: string = '';
  @State private draftBreathability: string = '';
  @State private draftArmCoverage: string = '';
  @State private draftLegCoverage: string = '';
  @State private draftFootCoverage: string = '';
  @State private draftPhotoPath: string = '';
  @State private pickedPhotoUri: string = '';
  @State private visionBusy: boolean = false;
  @State private visionSuggestion: GarmentVisionSuggestion | null = null;
  @State private busy: boolean = false;
  @State private deleteConfirm: boolean = false;
  @State private message: string = '';

  private reloadForMode(): void { this.loadItems(); }
  aboutToAppear(): void {
    this.store = new WardrobeStore(this.getUIContext().getHostContext() as common.UIAbilityContext);
    this.loadItems();
  }
  private async loadItems(): Promise<void> {
    if (!this.store) return;
    const ticket = ++this.loadSequence;
    const mode = this.mode;
    try {
      const loaded = await this.store.load(mode);
      if (ticket !== this.loadSequence || mode !== this.mode) return;
      this.items = loaded;
      this.onItemsChanged(loaded);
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
  private setDraftCategory(category: string): void {
    if (this.draftCategory === category) return;
    this.draftCategory = category;
    // A subtype/role from a different category must not be silently reused.
    this.draftSubtypeId = '';
    this.draftLiningId = 'none';
    this.draftRoleId = '';
    this.draftWarmthUnits = '';
    this.draftBulk = '';
    this.draftCarryUnits = '';
    this.draftMaxInnerBulk = '';
    this.draftBreathability = '';
    this.draftWindproof = false;
    this.draftRainproof = false;
    this.draftRainReady = false;
    this.draftSmartCasual = false;
    this.draftArmCoverage = '';
    this.draftLegCoverage = '';
    this.draftFootCoverage = '';
  }
  private draftNumber(value: string): number | undefined {
    return value.trim() === '' ? undefined : Number(value.trim());
  }
  private numericValid(value: string, maximum: number): boolean {
    if (value.trim() === '') return true;
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= maximum;
  }
  private advancedValid(): boolean {
    if (!this.numericValid(this.draftWarmthUnits, 12) || !this.numericValid(this.draftBulk, 12) ||
      !this.numericValid(this.draftCarryUnits, 20) || !this.numericValid(this.draftMaxInnerBulk, 20) ||
      !this.numericValid(this.draftBreathability, 1) || !this.numericValid(this.draftArmCoverage, 1) ||
      !this.numericValid(this.draftLegCoverage, 1) || !this.numericValid(this.draftFootCoverage, 1)) {
      this.message = '高级参数超出范围：保暖和体积 0–12，携带及容纳 0–20，透气和覆盖 0–1';
      return false;
    }
    return true;
  }
  private displayNumber(value: number | undefined): string {
    return value === undefined ? '' : String(value);
  }
  private itemSubtypeId(item: WardrobeItem): string | undefined {
    return item.subtypeId || inferGarmentSubtype(item.category, item.name);
  }
  private v2ReadinessText(): string {
    const report = prepareWardrobeForV2(this.items);
    if (report.canPlan) return '衣柜已具备完整搭配所需种类 · '+report.readyCount+' 件可用衣物';
    const missing = report.missingZones.map((z: string) => z === 'upper' ? '上装' : z === 'lower' ? '下装' : '鞋履');
    return '想获得完整搭配，还需添加可用的'+missing.join('、')+'；目前仍可查看局部建议';
  }
  private resetEditor(): void {
    this.editingId = '';
    this.draftName = '';
    this.draftCategory = 'top';
    this.draftWarmth = '适中';
    this.draftSubtypeId = '';
    this.draftLiningId = 'none';
    this.draftRoleId = '';
    this.draftStatus = 'ready';
    this.showV2Advanced = false;
    this.draftWarmthUnits = '';
    this.draftBulk = '';
    this.draftCarryUnits = '';
    this.draftMaxInnerBulk = '';
    this.draftBreathability = '';
    this.draftArmCoverage = '';
    this.draftLegCoverage = '';
    this.draftFootCoverage = '';
    this.draftColor = '';
    this.draftNote = '';
    this.draftWindproof = false;
    this.draftRainproof = false;
    this.draftRainReady = false;
    this.draftSmartCasual = false;
    this.draftPhotoPath = '';
    this.pickedPhotoUri = '';
    this.visionSuggestion = null;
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
    this.draftSubtypeId = item.subtypeId || '';
    this.draftLiningId = item.liningId || 'none';
    this.draftRoleId = item.layerRole || '';
    this.draftStatus = item.status === 'unavailable' ? 'unavailable' : 'ready';
    this.draftWarmthUnits = this.displayNumber(item.warmthUnits);
    this.draftBulk = this.displayNumber(item.bulk);
    this.draftCarryUnits = this.displayNumber(item.carryUnits);
    this.draftMaxInnerBulk = this.displayNumber(item.maxInnerBulk);
    this.draftBreathability = this.displayNumber(item.breathability);
    this.draftArmCoverage = this.displayNumber(item.armCoverage);
    this.draftLegCoverage = this.displayNumber(item.legCoverage);
    this.draftFootCoverage = this.displayNumber(item.footCoverage);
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
        this.visionSuggestion = null;
        this.message = '';
      }
    } catch (_e) {
      this.message = '相册打开失败；请检查模拟器是否安装图库或在真机上尝试';
    }
  }
  private async recognizePhoto(): Promise<void> {
    const photo = this.pickedPhotoUri || this.draftPhotoPath;
    if (!photo || this.visionBusy) { this.message = '请先选择衣物照片'; return; }
    this.visionBusy = true;
    this.visionSuggestion = null;
    try {
      // Photos are transmitted ONLY following this explicit button click.
      const client = new GarmentVisionClient();
      const result = await client.recognize(photo);
      this.visionSuggestion = result;
      this.message = '识别完成。请核对结果，点击采纳后还需手动保存衣物';
    } catch (e) {
      this.message = e instanceof Error ? e.message : 'AI 识别失败，请手动填写';
    } finally { this.visionBusy = false; }
  }
  private acceptVision(): void {
    if (this.visionSuggestion === null) return;
    const result = this.visionSuggestion;
    if (result.category !== this.draftCategory) this.setDraftCategory(result.category);
    this.draftName = result.name;
    this.draftColor = result.color;
    this.draftWarmth = WARDROBE_WARMTH.includes(result.warmth) ? result.warmth : '适中';
    if (result.subtypeId && GARMENT_SUBTYPES.some((item:GarmentSubtype) =>
      item.id === result.subtypeId && item.category === result.category)) {
      this.draftSubtypeId = result.subtypeId;
    }
    const visualParts = [
      result.materialAppearance ? '外观材质：' + result.materialAppearance : '',
      result.sleeveLength ? '袖长：' + result.sleeveLength : '',
      result.neckline ? '领型：' + result.neckline : '',
      result.pattern ? '图案：' + result.pattern : '',
      result.fit ? '版型：' + result.fit : '',
      result.garmentLength ? '衣长：' + result.garmentLength : ''
    ].filter((value: string) => value !== '');
    const noteParts = [this.draftNote.trim(), result.note, visualParts.join('；')].filter((value: string) => value !== '');
    this.draftNote = noteParts.join('；').slice(0, 140);
    if (result.warmthUnits !== undefined) this.draftWarmthUnits = String(result.warmthUnits);
    if (result.bulk !== undefined) this.draftBulk = String(result.bulk);
    if (result.breathability !== undefined) this.draftBreathability = String(result.breathability);
    if (result.armCoverage !== undefined) this.draftArmCoverage = String(result.armCoverage);
    if (result.legCoverage !== undefined) this.draftLegCoverage = String(result.legCoverage);
    if (result.footCoverage !== undefined) this.draftFootCoverage = String(result.footCoverage);
    this.showV2Advanced = visualParts.length > 0 || result.warmthUnits !== undefined ||
      result.bulk !== undefined || result.breathability !== undefined ||
      result.armCoverage !== undefined || result.legCoverage !== undefined || result.footCoverage !== undefined;
    // Never infer windproof / rainproof / shoe rain readiness from a photo.
    this.visionSuggestion = null;
    this.message = 'AI 信息已填入表单，请核对后手动保存';
  }
  private async saveItem(): Promise<void> {
    if (this.busy || !this.store) return;
    const name = this.draftName.trim();
    if (name.length === 0) { this.message = '请先填写衣物名称'; return; }
    if (name.length > 60) { this.message = '名称请控制在 60 字以内'; return; }
    if (!this.advancedValid()) return;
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
        // ArkTS does not support object spreads; supported fields are listed explicitly.
        id: id, name: name, category: this.draftCategory, warmth: this.draftWarmth,
        color: this.draftColor.trim(), note: this.draftNote.trim(), photoPath: photoPath,
        windproof: this.draftWindproof, rainproof: this.draftRainproof, rainReady: this.draftRainReady,
        smartCasual: this.draftSmartCasual,
        subtypeId: this.draftSubtypeId || inferGarmentSubtype(this.draftCategory, name),
        liningId: this.draftCategory === 'shoes' || this.draftCategory === 'accessory' ? undefined : this.draftLiningId,
        layerRole: this.draftRoleId === '' ? undefined : this.draftRoleId as LayerRole,
        status: this.draftStatus === 'unavailable' ? 'unavailable' : 'ready',
        warmthUnits: this.draftNumber(this.draftWarmthUnits), bulk: this.draftNumber(this.draftBulk),
        carryUnits: this.draftNumber(this.draftCarryUnits), maxInnerBulk: this.draftNumber(this.draftMaxInnerBulk),
        breathability: this.draftNumber(this.draftBreathability),
        armCoverage: this.draftNumber(this.draftArmCoverage),
        legCoverage: this.draftNumber(this.draftLegCoverage),
        footCoverage: this.draftNumber(this.draftFootCoverage),
        createdAt: original ? original.createdAt : now
      };
      const next = this.editingId ?
        this.items.map((existing: WardrobeItem) => existing.id === id ? item : existing) :
        [item].concat(this.items);
      await this.store.save(this.mode, next);
      this.items = next;
      this.onItemsChanged(next);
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
      this.onItemsChanged(next);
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
          Text('暂无照片').fontSize(12).fontColor(UI_COLOR_TEXT_SECONDARY)
        }.justifyContent(FlexAlign.Center).width('100%').height(174).backgroundColor(UI_COLOR_WARDROBE_SURFACE)
        if (item.photoPath) {
          Image(wardrobePhotoUri(item.photoPath)).objectFit(ImageFit.Cover).width('100%').height(174)
        }
      }.width('100%').height(174).borderRadius(16).clip(true)
      Column({space:5}) {
        Text(wardrobeCategoryLabel(item.category))
          .fontSize(12).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_PRIMARY).width('100%')
        Text(item.name).fontSize(UI_FONT_BODY).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT).maxLines(2).textOverflow({overflow:TextOverflow.Ellipsis}).width('100%')
        Text(item.warmth + (this.itemSubtypeId(item) ? ' · ' + garmentSubtypeLabel(this.itemSubtypeId(item)!, item.category) : '') + (item.color ? ' · ' + item.color : '') + (item.status === 'unavailable' ? ' · 暂不可用' : ''))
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
        subtitle: '照片默认保存在本机，AI 识别需主动上传',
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
        Text('AI 识别为自愿使用：只有点击下方按钮才会把这张照片发往你的服务器及第三方视觉模型。')
          .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Button(this.visionBusy ? '正在识别照片…' : 'AI 识别这件衣物（可选）')
          .enabled(!this.visionBusy && (this.pickedPhotoUri !== '' || this.draftPhotoPath !== ''))
          .opacity(!this.visionBusy && (this.pickedPhotoUri !== '' || this.draftPhotoPath !== '') ? 1 : 0.45)
          .height(42).fontSize(UI_FONT_AUX).backgroundColor('#E7EFE9').fontColor(UI_COLOR_PRIMARY_DARK)
          .borderRadius(UI_CONTROL_RADIUS).width('100%').onClick(() => this.recognizePhoto())
        if (this.visionSuggestion !== null) {
          Column({space:8}) {
            Text('识别预览 · 尚未保存').fontSize(UI_FONT_AUX).fontWeight(FontWeight.Bold)
              .fontColor(UI_COLOR_PRIMARY_DARK).width('100%')
            Text(this.visionSuggestion.name + ' · ' + wardrobeCategoryLabel(this.visionSuggestion.category) +
              ' · ' + this.visionSuggestion.warmth + (this.visionSuggestion.color ? ' · ' + this.visionSuggestion.color : ''))
              .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT).width('100%')
            Text([
              this.visionSuggestion.materialAppearance ? '外观材质：' + this.visionSuggestion.materialAppearance : '',
              this.visionSuggestion.sleeveLength ? '袖长：' + this.visionSuggestion.sleeveLength : '',
              this.visionSuggestion.neckline ? '领型：' + this.visionSuggestion.neckline : '',
              this.visionSuggestion.pattern ? '图案：' + this.visionSuggestion.pattern : '',
              this.visionSuggestion.fit ? '版型：' + this.visionSuggestion.fit : '',
              this.visionSuggestion.garmentLength ? '衣长：' + this.visionSuggestion.garmentLength : ''
            ].filter((value: string) => value !== '').join(' · ') || '暂无更多可靠的外观特征')
              .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            Text([
              this.visionSuggestion.warmthUnits !== undefined ? '相对保暖量 ' + this.visionSuggestion.warmthUnits : '',
              this.visionSuggestion.bulk !== undefined ? '体积 ' + this.visionSuggestion.bulk : '',
              this.visionSuggestion.breathability !== undefined ? '透气 ' + this.visionSuggestion.breathability : '',
              this.visionSuggestion.armCoverage !== undefined ? '手臂覆盖 ' + this.visionSuggestion.armCoverage : '',
              this.visionSuggestion.legCoverage !== undefined ? '腿部覆盖 ' + this.visionSuggestion.legCoverage : '',
              this.visionSuggestion.footCoverage !== undefined ? '足部覆盖 ' + this.visionSuggestion.footCoverage : ''
            ].filter((value: string) => value !== '').join(' · ') || '暂未给出可靠数值估计')
              .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            Text('带数值的属性属于粗略估计，需核对；照片无法确认真实面料成分、防风或防雨性能。')
              .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
            Row({space:10}) {
              Button('采纳到表单').layoutWeight(1).height(40).backgroundColor(UI_COLOR_PRIMARY)
                .borderRadius(12).onClick(() => this.acceptVision())
              Button('不采用').layoutWeight(1).height(40).backgroundColor('#F0F2EE')
                .fontColor(UI_COLOR_PRIMARY_DARK).borderRadius(12)
                .onClick(() => this.visionSuggestion = null)
            }.width('100%')
          }.padding(12).backgroundColor('#F5F8F4').borderRadius(14).width('100%')
        }
      }.padding(UI_CARD_PADDING).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')

      Column({ space: 10 }) {
        SectionHeader({ title: '基本信息' })
        Text('衣物名称').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        TextInput({ placeholder: '例如：白色棉质衬衫', text: this.draftName })
          .height(48).onChange((text: string) => this.draftName = text).width('100%')
        Text('分类').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(WARDROBE_CATEGORIES.filter((c: WardrobeCategory) => c.id !== 'all'), (category: WardrobeCategory) => {
            ChoiceChip({ label: category.label, selected: this.draftCategory === category.id, onChoose: () => this.setDraftCategory(category.id) })
          }, (category: WardrobeCategory) => category.id)
        }.width('100%')
        Text('厚度').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(WARDROBE_WARMTH, (warmth: string) => {
            ChoiceChip({ label: warmth, selected: this.draftWarmth === warmth, onChoose: () => this.draftWarmth = warmth })
          }, (warmth: string) => warmth)
        }.width('100%')
      }.padding(UI_CARD_PADDING).backgroundColor(UI_COLOR_CARD).borderRadius(UI_MAIN_RADIUS).width('100%')

      Column({ space: 10 }) {
        SectionHeader({ title: '分层穿搭属性', hint: '选填；不修改原照片与已有衣物记录' })
        Text('具体款式 · 让算法估计保暖、厚度和覆盖范围')
          .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Column({ space: 8 }) {
          ChoiceChip({ label: '暂不细分', selected: this.draftSubtypeId === '', onChoose: () => this.draftSubtypeId = '' })
          ForEach(garmentSubtypeGroups(this.draftCategory), (group: GarmentSubtypeGroup) => {
            Column({ space: 5 }) {
              Text(group.label).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
              Flex({ wrap: FlexWrap.Wrap }) {
                ForEach(group.items.filter((subtype: GarmentSubtype) => subtype.legacy !== true),
                  (subtype: GarmentSubtype) => {
                    ChoiceChip({ label: subtype.label, selected: this.draftSubtypeId === subtype.id,
                      onChoose: () => this.draftSubtypeId = subtype.id })
                  }, (subtype: GarmentSubtype) => subtype.id)
              }.width('100%')
            }.width('100%')
          }, (group: GarmentSubtypeGroup) => group.id)
        }.width('100%')
        if (this.draftCategory !== 'shoes' && this.draftCategory !== 'accessory') {
          Text('内衬 / 加绒').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(GARMENT_LININGS, (lining: GarmentLining) => {
              ChoiceChip({ label: lining.label, selected: this.draftLiningId === lining.id,
                onChoose: () => this.draftLiningId = lining.id })
            }, (lining: GarmentLining) => lining.id)
          }.width('100%')
        }
        Text('可用状态').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ChoiceChip({ label: '可参与推荐', selected: this.draftStatus === 'ready',
            onChoose: () => this.draftStatus = 'ready' })
          ChoiceChip({ label: '暂不可用 / 洗涤中', selected: this.draftStatus === 'unavailable',
            onChoose: () => this.draftStatus = 'unavailable' })
        }.width('100%')
        if (this.draftCategory !== 'accessory') {
          Text('穿衣层级（不确定就选自动判断）').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Flex({ wrap: FlexWrap.Wrap }) {
            ChoiceChip({ label: '自动判断', selected: this.draftRoleId === '', onChoose: () => this.draftRoleId = '' })
            ForEach(WARDROBE_ROLE_CHOICES.filter((choice: WardrobeRoleChoice) => choice.category === this.draftCategory), (choice: WardrobeRoleChoice) => {
              ChoiceChip({ label: choice.label, selected: this.draftRoleId === choice.id,
                onChoose: () => this.draftRoleId = choice.id })
            }, (choice: WardrobeRoleChoice) => choice.id + '-' + choice.category)
          }.width('100%')
        }
        Button(this.showV2Advanced ? '收起高级参数' : '展开高级参数（可全部留空）')
          .height(42).fontColor(UI_COLOR_PRIMARY_DARK).backgroundColor(UI_COLOR_PRIMARY_SOFT)
          .borderRadius(UI_CONTROL_RADIUS).width('100%')
          .onClick(() => this.showV2Advanced = !this.showV2Advanced)
        if (this.draftCategory === 'accessory' && this.draftSubtypeId === 'umbrella') {
          Text('雨伞只计入携带清单和收纳空间，不计入保暖。')
            .fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          if (this.showV2Advanced) {
            Text('携带体积（0–20）').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
            TextInput({ placeholder: '留空自动估算', text: this.draftCarryUnits })
              .height(44).onChange((value: string) => this.draftCarryUnits = value).width('100%')
          }
        }
        if (this.showV2Advanced && this.draftCategory !== 'accessory') {
          Text('以下为相对估计量，不是 clo 或实测指标；手动保暖量会按上装、下装、鞋履换算为对应模型刻度。留空由款式和厚度自动估计。')
            .fontSize(UI_FONT_AUX).fontColor(UI_COLOR_TEXT_SECONDARY).width('100%')
          Text('相对保暖量（0–12）').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          TextInput({ placeholder: '留空自动估算', text: this.draftWarmthUnits })
            .height(44).onChange((value: string) => this.draftWarmthUnits = value).width('100%')
          Text('衣物体积（0–12）').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          TextInput({ placeholder: '留空自动估算', text: this.draftBulk })
            .height(44).onChange((value: string) => this.draftBulk = value).width('100%')
          Text('携带体积（0–20）').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          TextInput({ placeholder: '留空自动估算', text: this.draftCarryUnits })
            .height(44).onChange((value: string) => this.draftCarryUnits = value).width('100%')
          Text('可容纳内层体积（0–20）').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          TextInput({ placeholder: '留空自动估算', text: this.draftMaxInnerBulk })
            .height(44).onChange((value: string) => this.draftMaxInnerBulk = value).width('100%')
          Text('相对透气参数（0–1）').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          TextInput({ placeholder: '留空自动估算', text: this.draftBreathability })
            .height(44).onChange((value: string) => this.draftBreathability = value).width('100%')
          Text('手臂覆盖比例（0–1）').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          TextInput({ placeholder: '留空自动估算', text: this.draftArmCoverage })
            .height(44).onChange((value: string) => this.draftArmCoverage = value).width('100%')
          Text('腿部覆盖比例（0–1）').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          TextInput({ placeholder: '留空自动估算', text: this.draftLegCoverage })
            .height(44).onChange((value: string) => this.draftLegCoverage = value).width('100%')
          Text('脚部覆盖比例（0–1）').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
          TextInput({ placeholder: '留空自动估算', text: this.draftFootCoverage })
            .height(44).onChange((value: string) => this.draftFootCoverage = value).width('100%')
        }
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
              Text('件衣物').fontSize(12).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT_SECONDARY)
            }.layoutWeight(1).alignItems(HorizontalAlign.Start)
            Column({space:5}) {
              Text('本地衣柜').fontSize(UI_FONT_BODY).fontWeight(FontWeight.Medium).fontColor(UI_COLOR_TEXT)
              Text('照片私密保存 · 可参与今日匹配').fontSize(UI_FONT_CAPTION).fontColor(UI_COLOR_TEXT_SECONDARY)
            }.alignItems(HorizontalAlign.End)
          }.padding({left:18,right:18,top:17,bottom:17}).width('100%')
        }.width('100%').borderRadius(UI_MAIN_RADIUS).clip(true)
          .linearGradient({angle:22,colors:[['#EEF4F0',0.0],['#FBF8F0',1.0]]})
          .border({width:1,color:'#E4E9E4'}).shadow({radius:14,color:UI_SHADOW_SOFT_COLOR,offsetY:4})

        Text(this.v2ReadinessText()).fontSize(UI_FONT_AUX).fontColor(UI_COLOR_PRIMARY_DARK)
          .padding({left:12,right:12,top:10,bottom:10}).backgroundColor(UI_COLOR_PRIMARY_WASH)
          .borderRadius(UI_CONTROL_RADIUS).width('100%')

        GarmentCompareCard({items:this.items,compareCount:this.comparisonCount,
          onRecord:(c:GarmentComparison)=>this.onComparisonRecord(c),
          onUndo:()=>this.onComparisonUndo()})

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
