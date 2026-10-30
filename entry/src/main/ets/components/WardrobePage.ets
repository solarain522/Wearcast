import { common } from '@kit.AbilityKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import {
  WardrobeStore, WardrobeItem, WardrobeCategory,
  WARDROBE_CATEGORIES, WARDROBE_WARMTH,
  wardrobeCategoryLabel, wardrobePhotoUri
} from '../data/WardrobeStore';
import { LayerRole } from '../domain/layered-types';
import {GarmentVisionClient, GarmentVisionSuggestion} from '../data/GarmentVisionClient';
import {GARMENT_SUBTYPES, GARMENT_LININGS, GarmentSubtype, GarmentLining,
  findGarmentSubtype, garmentSubtypeLabel, estimateGarmentDefaults} from '../domain/garment-catalog';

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
  @State private draftSubtypeId: string = '';
  @State private draftLiningId: string = '';
  @State private draftColor: string = '';
  @State private draftNote: string = '';
  @State private draftWindproof: boolean = false;
  @State private draftRainproof: boolean = false;
  @State private draftRainReady: boolean = false;
  @State private draftSmartCasual: boolean = false;
  @State private draftRole: string = '';
  @State private draftStatus: string = 'ready';
  @State private advancedOpen: boolean = false;
  @State private draftWarmthUnits: string = '';
  @State private draftBulk: string = '';
  @State private draftInnerBulk: string = '';
  @State private draftCarryUnits: string = '';
  @State private draftBreathability: string = '';
  @State private draftCoverage: string = '';
  @State private draftPhotoPath: string = '';
  @State private pickedPhotoUri: string = '';
  @State private busy: boolean = false;
  @State private deleteConfirm: boolean = false;
  @State private message: string = '';
  @State private aiBusy: boolean = false;
  @State private aiSummary: string = '';
  @State private aiUncertain: string = '';
  @State private aiConfidence: string = '';
  private vision: GarmentVisionClient = new GarmentVisionClient();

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
  private resetEditor(): void {
    this.editingId = '';
    this.draftName = '';
    this.draftCategory = 'top';
    this.draftWarmth = '适中';
    this.draftSubtypeId = '';
    this.draftLiningId = '';
    this.draftColor = '';
    this.draftNote = '';
    this.draftWindproof = false;
    this.draftRainproof = false;
    this.draftRainReady = false;
    this.draftSmartCasual = false;
    this.draftRole = '';this.draftStatus = 'ready';this.advancedOpen = false;
    this.draftWarmthUnits='';this.draftBulk='';this.draftInnerBulk='';
    this.draftCarryUnits='';this.draftBreathability='';this.draftCoverage='';
    this.draftPhotoPath = '';
    this.pickedPhotoUri = '';
    this.deleteConfirm = false;
    this.message = '';
    this.aiBusy = false;
    this.aiSummary = '';
    this.aiUncertain = '';
    this.aiConfidence = '';
  }
  private addItem(): void {
    this.resetEditor();
    this.editorOpen = true;
  }
  private editItem(item: WardrobeItem): void {
    this.resetEditor();
    this.editingId = item.id;
    this.draftName = item.name;
    this.draftCategory = item.category;
    this.draftWarmth = item.warmth;
    this.draftSubtypeId = findGarmentSubtype(item.subtypeId,item.category)?.id || '';
    this.draftLiningId = GARMENT_LININGS.some((x:GarmentLining)=>x.id===item.liningId)?
      item.liningId || '':'';
    this.draftColor = item.color;
    this.draftNote = item.note;
    this.draftWindproof = item.windproof === true;
    this.draftRainproof = item.rainproof === true;
    this.draftRainReady = item.rainReady === true;
    this.draftSmartCasual = item.smartCasual === true;
    this.draftRole=item.layerRole || '';
    this.draftStatus=item.status || 'ready';
    this.draftWarmthUnits=item.warmthUnits===undefined?'':String(item.warmthUnits);
    this.draftBulk=item.bulk===undefined?'':String(item.bulk);
    this.draftInnerBulk=item.maxInnerBulk===undefined?'':String(item.maxInnerBulk);
    this.draftCarryUnits=item.carryUnits===undefined?'':String(item.carryUnits);
    this.draftBreathability=item.breathability===undefined?'':String(item.breathability);
    const cover=item.category==='top'||item.category==='outer'?item.armCoverage:
      item.category==='bottom'?item.legCoverage:item.footCoverage;
    this.draftCoverage=cover===undefined?'':String(cover);
    this.advancedOpen=this.draftRole!==''||this.draftWarmthUnits!==''||this.draftBulk!=='';
    this.draftPhotoPath = item.photoPath;
    this.editorOpen = true;
  }
  private async choosePhoto(recognize: boolean): Promise<void> {
    try {
      const options = new photoAccessHelper.PhotoSelectOptions();
      options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
      options.maxSelectNumber = 1;
      const picker = new photoAccessHelper.PhotoViewPicker();
      const result = await picker.select(options);
      if (result.photoUris.length > 0) {
        this.pickedPhotoUri = result.photoUris[0];
        this.aiSummary = '';
        this.aiUncertain = '';
        this.message = '';
        if (recognize) await this.analyzePhoto();
      }
    } catch (_e) {
      this.message = '相册打开失败；请检查模拟器是否安装图库或在真机上尝试';
    }
  }
  private async analyzePhoto(): Promise<void> {
    if (this.aiBusy || !this.store || (!this.pickedPhotoUri && !this.draftPhotoPath)) return;
    this.aiBusy = true;
    this.aiSummary = '';
    this.aiUncertain = '';
    let temporaryPath: string = '';
    try {
      if (this.pickedPhotoUri) {
        temporaryPath = await this.store.importPhoto(this.pickedPhotoUri,
          'vision_tmp_' + Date.now().toString(), this.mode);
      }
      const result: GarmentVisionSuggestion = await this.vision.analyze(temporaryPath || this.draftPhotoPath);
      if (!result.isClothing || result.category === 'unknown') {
        this.message = 'AI 未识别出单件衣物，请手动选择分类';
        return;
      }
      // Auto-populate suggestions only. Persisted data changes only on Save.
      this.draftCategory = result.category;
      this.draftSubtypeId = findGarmentSubtype(result.subtypeId,result.category)?.id || '';
      this.draftName = result.name || this.draftName;
      this.draftColor = result.color || this.draftColor;
      if (result.thickness === '薄款' || result.thickness === '适中' || result.thickness === '厚款')
        this.draftWarmth = result.thickness;
      this.draftLiningId = GARMENT_LININGS.some((lining:GarmentLining)=>lining.id===result.liningId)?
        result.liningId:'';
      // Never claim waterproofness, wind resistance, or measured insulation from a photo.
      this.draftRole = '';
      this.draftWarmthUnits = '';
      this.draftBulk = '';
      this.draftInnerBulk = '';
      this.draftCarryUnits = '';
      this.draftBreathability = '';
      this.draftCoverage = '';
      this.aiConfidence = result.confidence === 'high' ? '较高' : result.confidence === 'medium' ? '中等' : '较低';
      this.aiSummary = (result.evidence || '根据照片填写了可见属性') +
        (result.materialHint ? '；疑似面料：' + result.materialHint : '');
      this.aiUncertain = result.uncertainFields.join('、');
      this.message = '识别完成，请检查衣物类别、厚度及内衬后再保存';
    } catch (e) {
      this.message = (e as Error).message || '识别未完成，请手动填写';
    } finally {
      if (temporaryPath && this.store !== null) this.store.deletePhoto(temporaryPath);
      this.aiBusy = false;
    }
  }
  private availableRoles(): string[] {
    if(this.draftCategory==='top')return ['skin','base','mid','insulation'];
    if(this.draftCategory==='outer')return ['mid','insulation','shell'];
    if(this.draftCategory==='bottom')return ['lowerBase','lowerOuter','lowerShell'];
    if(this.draftCategory==='shoes')return ['shoes'];
    return [];
  }
  private roleLabel(role:string):string {
    if(role==='skin')return '贴身层';if(role==='base')return '基础内层';
    if(role==='mid')return '中间层';if(role==='insulation')return '保暖外层';
    if(role==='shell')return '防护外壳';if(role==='lowerBase')return '打底裤';
    if(role==='lowerOuter')return '外裤';if(role==='lowerShell')return '防护裤';
    return '鞋履';
  }
  private optionalNumber(value:string):number|undefined {
    return value.trim()===''?undefined:Number(value);
  }
  private async saveItem(): Promise<void> {
    if (this.busy || this.aiBusy || !this.store) return;
    const name = this.draftName.trim();
    if (name.length === 0) { this.message = '请先填写衣物名称'; return; }
    if (name.length > 60) { this.message = '名称请控制在 60 字以内'; return; }
    const numbers=[this.draftWarmthUnits,this.draftBulk,this.draftInnerBulk,this.draftCarryUnits,
      this.draftBreathability,this.draftCoverage];
    if(numbers.some(v=>v.trim()!==''&&(!Number.isFinite(Number(v))||Number(v)<0))) {
      this.message='分层参数需填写非负数字，或留空使用默认值';return;
    }
    if(this.draftBreathability!==''&&Number(this.draftBreathability)>1 ||
      this.draftCoverage!==''&&Number(this.draftCoverage)>1) {
      this.message='透气度与覆盖比例须在 0～1 之间';return;
    }
    if(this.draftWarmthUnits!==''&&Number(this.draftWarmthUnits)>10 ||
      [this.draftBulk,this.draftInnerBulk,this.draftCarryUnits].some(v=>v!==''&&Number(v)>20)) {
      this.message='相对保暖值上限 10，其他体积参数上限 20';return;
    }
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
        subtypeId:this.draftSubtypeId || undefined,liningId:this.draftLiningId || undefined,
        color: this.draftColor.trim(), note: this.draftNote.trim(), photoPath: photoPath,
        windproof: this.draftWindproof, rainproof: this.draftRainproof, rainReady: this.draftRainReady,
        smartCasual: this.draftSmartCasual,
        layerRole:this.draftRole?this.draftRole as LayerRole:undefined,
        status:this.draftStatus==='unavailable'?'unavailable':'ready',
        warmthUnits:this.optionalNumber(this.draftWarmthUnits),
        bulk:this.optionalNumber(this.draftBulk),
        maxInnerBulk:this.optionalNumber(this.draftInnerBulk),
        carryUnits:this.optionalNumber(this.draftCarryUnits),
        breathability:this.optionalNumber(this.draftBreathability),
        armCoverage:this.draftCategory==='top'||this.draftCategory==='outer'?
          this.optionalNumber(this.draftCoverage):undefined,
        legCoverage:this.draftCategory==='bottom'?this.optionalNumber(this.draftCoverage):undefined,
        footCoverage:this.draftCategory==='shoes'?this.optionalNumber(this.draftCoverage):undefined,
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
      this.editorOpen = false;
      this.message = '衣物已保存（仅存储在本设备）';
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
      this.editorOpen = false;
      this.deleteConfirm = false;
      this.message = '已删除衣物';
    } catch (_e) {
      this.message = '删除失败，请重试';
    } finally {
      this.busy = false;
    }
  }

  @Builder
  private itemCard(item: WardrobeItem) {
    Column({ space: 7 }) {
      if (item.photoPath) {
        Image(wardrobePhotoUri(item.photoPath))
          .objectFit(ImageFit.Cover).width('100%').height(148).borderRadius(10)
      } else {
        Column() {
          Text('衣物照片').fontSize(14).fontColor('#78928E')
        }.justifyContent(FlexAlign.Center).width('100%').height(148)
          .backgroundColor('#EAF1F0').borderRadius(10)
      }
      Text(item.name).fontSize(15).fontWeight(FontWeight.Medium).maxLines(2).width('100%')
      Text(wardrobeCategoryLabel(item.category) + ' · ' +
        (item.subtypeId?garmentSubtypeLabel(item.subtypeId,item.category)+' · ':'') +
        item.warmth + (item.liningId&&item.liningId!=='none' ?
        ' · '+(GARMENT_LININGS.find((x:GarmentLining)=>x.id===item.liningId)?.label || '') : '') +
        (item.color ? ' · ' + item.color : '') +
        (item.status==='unavailable'?' · 暂不可穿':''))
        .fontSize(12).fontColor('#667479').maxLines(2).width('100%')
    }.width('100%').padding(9).borderRadius(14).backgroundColor('#FFFFFF')
      .onClick(() => this.editItem(item))
  }
  @Builder
  private itemEditor() {
    Column({ space: 12 }) {
      Text(this.editingId ? '编辑衣物' : '添加衣物').fontSize(21).fontWeight(FontWeight.Bold).width('100%')
      if (this.pickedPhotoUri) {
        Image(this.pickedPhotoUri).objectFit(ImageFit.Contain).height(155).width('100%')
      } else if (this.draftPhotoPath) {
        Image(wardrobePhotoUri(this.draftPhotoPath)).objectFit(ImageFit.Contain).height(155).width('100%')
      } else {
        Column() {
          Text('添加一张衣物照片').fontColor('#728984').fontSize(14)
        }.justifyContent(FlexAlign.Center).backgroundColor('#ECF3F1')
          .height(110).width('100%').borderRadius(12)
      }
      Text('AI 识别需将所选照片发送到你的 Wearcast 服务端及视觉模型提供商。照片不会保存在服务端；需要先部署并启用该服务。')
        .fontSize(12).fontColor('#667479').width('100%')
      Button(this.aiBusy ? '正在识别照片…' : '选择照片并使用 AI 识别')
        .backgroundColor('#28766F').fontColor('#FFFFFF')
        .width('100%').enabled(!this.aiBusy && !this.busy)
        .onClick(() => this.choosePhoto(true))
      Button('仅选择照片，不上传 AI 服务').backgroundColor('#E5F0ED').fontColor('#24665F')
        .width('100%').enabled(!this.aiBusy && !this.busy)
        .onClick(() => this.choosePhoto(false))
      if (this.pickedPhotoUri || this.draftPhotoPath) {
        Button(this.aiBusy ? '识别中…' : '重新识别当前照片').fontSize(13)
          .backgroundColor('#E5F0ED').fontColor('#24665F')
          .width('100%').enabled(!this.aiBusy && !this.busy)
          .onClick(() => this.analyzePhoto())
      }
      if (this.aiSummary !== '') {
        Text('AI 识别依据（' + this.aiConfidence + '）：' + this.aiSummary)
          .fontSize(12).fontColor('#476B63').width('100%')
      }
      if (this.aiUncertain !== '') {
        Text('请优先核实：' + this.aiUncertain)
          .fontSize(12).fontColor('#9B5837').width('100%')
      }
      Text('衣物名称').fontWeight(FontWeight.Medium).width('100%')
      TextInput({ placeholder: '例如：白色棉质衬衫', text: this.draftName })
        .onChange((text: string) => this.draftName = text).width('100%')
      Text('分类').fontWeight(FontWeight.Medium).width('100%')
      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(WARDROBE_CATEGORIES.filter((c: WardrobeCategory) => c.id !== 'all'), (category: WardrobeCategory) => {
          Button(category.label)
            .fontSize(13).fontColor(this.draftCategory === category.id ? '#FFFFFF' : '#255D59')
            .backgroundColor(this.draftCategory === category.id ? '#28766F' : '#E8F1EF')
            .margin({ right: 8, bottom: 7 })
            .onClick(() => {this.draftCategory = category.id;this.draftSubtypeId='';
              this.draftLiningId='';this.draftRole='';this.draftCoverage='';})
        }, (category: WardrobeCategory) => category.id)
      }.width('100%')
      Text('具体种类（选择后自动调整保暖估算）').fontWeight(FontWeight.Medium).width('100%')
      Flex({ wrap: FlexWrap.Wrap }) {
        Button('不确定 / 沿用通用估算')
          .fontSize(12).fontColor(this.draftSubtypeId===''?'#FFFFFF':'#255D59')
          .backgroundColor(this.draftSubtypeId===''?'#28766F':'#E8F1EF')
          .margin({right:7,bottom:7}).onClick(()=>this.draftSubtypeId='')
        ForEach(GARMENT_SUBTYPES.filter((subtype:GarmentSubtype)=>subtype.category===this.draftCategory),
          (subtype:GarmentSubtype)=>{
          Button(subtype.label)
            .fontSize(12).fontColor(this.draftSubtypeId===subtype.id?'#FFFFFF':'#255D59')
            .backgroundColor(this.draftSubtypeId===subtype.id?'#28766F':'#E8F1EF')
            .margin({right:7,bottom:7})
            .onClick(()=>{this.draftSubtypeId=subtype.id;this.draftRole='';this.draftCoverage='';})
        }, (subtype:GarmentSubtype)=>subtype.id)
      }.width('100%')
      Text('厚度').fontWeight(FontWeight.Medium).width('100%')
      Row() {
        ForEach(WARDROBE_WARMTH, (warmth: string) => {
          Button(warmth)
            .fontSize(13).fontColor(this.draftWarmth === warmth ? '#FFFFFF' : '#255D59')
            .backgroundColor(this.draftWarmth === warmth ? '#28766F' : '#E8F1EF')
            .margin({ right: 8 })
            .onClick(() => this.draftWarmth = warmth)
        }, (warmth: string) => warmth)
      }
      if (this.draftCategory!=='accessory') {
        Text('内衬 / 加绒（在基础款式上额外计算）').fontWeight(FontWeight.Medium).width('100%')
        Flex({wrap:FlexWrap.Wrap}) {
          Button('未知 / 待确认').fontSize(12)
            .fontColor(this.draftLiningId===''?'#FFFFFF':'#255D59')
            .backgroundColor(this.draftLiningId===''?'#28766F':'#E8F1EF')
            .margin({right:7,bottom:7}).onClick(()=>this.draftLiningId='')
          ForEach(GARMENT_LININGS,(lining:GarmentLining)=>{
            Button(lining.label).fontSize(12)
              .fontColor(this.draftLiningId===lining.id?'#FFFFFF':'#255D59')
              .backgroundColor(this.draftLiningId===lining.id?'#28766F':'#E8F1EF')
              .margin({right:7,bottom:7}).onClick(()=>this.draftLiningId=lining.id)
          },(lining:GarmentLining)=>lining.id)
        }.width('100%')
        Text('当前相对保暖值约 '+(this.draftWarmthUnits.trim()!=='' ?
          this.draftWarmthUnits : estimateGarmentDefaults(this.draftCategory,this.draftSubtypeId,
          this.draftWarmth,this.draftLiningId).warmth.toFixed(2))+
          (this.draftWarmthUnits.trim()!==''?'（进阶手动设定）':'（自动估算；内衬未知时按无额外保暖处理）')).fontSize(12).fontColor('#56746D').width('100%')
      } else {
        Text('配饰目前仅参与衣柜管理，暂未进入 V2.3 保暖优化。')
          .fontSize(12).fontColor('#6B7977').width('100%')
      }
      if (this.draftCategory === 'top') {
        Text('着装要求（自行确认）').fontWeight(FontWeight.Medium).width('100%')
        Button(this.draftSmartCasual ? '✓ 适合稍正式场合' : '适合稍正式场合')
          .backgroundColor(this.draftSmartCasual ? '#28766F' : '#E8F1EF')
          .fontColor(this.draftSmartCasual ? '#FFFFFF' : '#255D59')
          .onClick(() => this.draftSmartCasual = !this.draftSmartCasual)
      }
      if (this.draftCategory === 'outer') {
        Text('功能标签（仅在确认衣物具有该功能时开启）').fontWeight(FontWeight.Medium).width('100%')
        Row({ space: 8 }) {
          Button(this.draftWindproof ? '✓ 挡风' : '挡风')
            .backgroundColor(this.draftWindproof ? '#28766F' : '#E8F1EF')
            .fontColor(this.draftWindproof ? '#FFFFFF' : '#255D59')
            .onClick(() => this.draftWindproof = !this.draftWindproof)
          Button(this.draftRainproof ? '✓ 防雨' : '防雨')
            .backgroundColor(this.draftRainproof ? '#28766F' : '#E8F1EF')
            .fontColor(this.draftRainproof ? '#FFFFFF' : '#255D59')
            .onClick(() => this.draftRainproof = !this.draftRainproof)
        }.width('100%')
      }
      if (this.draftCategory === 'shoes') {
        Text('雨天适用性（请根据防滑、防水等实际情况判断）').fontWeight(FontWeight.Medium).width('100%')
        Button(this.draftRainReady ? '✓ 适合雨天' : '适合雨天')
          .backgroundColor(this.draftRainReady ? '#28766F' : '#E8F1EF')
          .fontColor(this.draftRainReady ? '#FFFFFF' : '#255D59')
          .onClick(() => this.draftRainReady = !this.draftRainReady)
      }
      Text('今天是否可穿？').fontWeight(FontWeight.Medium).width('100%')
      Row({space:8}) {
        Button('可穿').fontColor(this.draftStatus==='ready'?'#FFFFFF':'#255D59')
          .backgroundColor(this.draftStatus==='ready'?'#28766F':'#E8F1EF')
          .onClick(()=>this.draftStatus='ready')
        Button('待洗 / 不可穿').fontColor(this.draftStatus==='unavailable'?'#FFFFFF':'#255D59')
          .backgroundColor(this.draftStatus==='unavailable'?'#28766F':'#E8F1EF')
          .onClick(()=>this.draftStatus='unavailable')
      }
      Button(this.advancedOpen?'收起分层参数':'设置叠穿层级与保暖参数（进阶，可跳过）')
        .backgroundColor('#E8F1EF').fontColor('#255D59').width('100%')
        .onClick(()=>this.advancedOpen=!this.advancedOpen)
      if(this.advancedOpen) {
        Text('叠穿角色 · 自动推断也可以，手动标注会更准确').fontSize(13).width('100%')
        Flex({wrap:FlexWrap.Wrap}) {
          Button('自动').fontSize(12).fontColor(this.draftRole===''?'#FFFFFF':'#255D59')
            .backgroundColor(this.draftRole===''?'#28766F':'#E8F1EF')
            .margin({right:7,bottom:6}).onClick(()=>this.draftRole='')
          ForEach(this.availableRoles(),(role:string)=>{
            Button(this.roleLabel(role)).fontSize(12)
              .fontColor(this.draftRole===role?'#FFFFFF':'#255D59')
              .backgroundColor(this.draftRole===role?'#28766F':'#E8F1EF')
              .margin({right:7,bottom:6}).onClick(()=>this.draftRole=role)
          },(role:string)=>role)
        }.width('100%')
        Text('以下为算法内部的相对数值；留空根据具体款式、厚度和内衬推断，手动填写覆盖默认值；无需测量物理 clo。')
          .fontSize(12).fontColor('#6B7977').width('100%')
        Text('相对保暖值（越大越暖）').fontSize(12).width('100%')
        TextInput({text:this.draftWarmthUnits,placeholder:'选填，例如 1.45'})
          .type(InputType.Normal).onChange(v=>this.draftWarmthUnits=v)
        Text('厚度 / 体积权重').fontSize(12).width('100%')
        TextInput({text:this.draftBulk,placeholder:'选填，例如 1.15'})
          .type(InputType.Normal).onChange(v=>this.draftBulk=v)
        Text('可容纳内层厚度上限').fontSize(12).width('100%')
        TextInput({text:this.draftInnerBulk,placeholder:'选填，例如 3.8'})
          .type(InputType.Normal).onChange(v=>this.draftInnerBulk=v)
        Text('脱下后占用的携带容量').fontSize(12).width('100%')
        TextInput({text:this.draftCarryUnits,placeholder:'选填，例如 1.2'})
          .type(InputType.Normal).onChange(v=>this.draftCarryUnits=v)
        Text('透气度（0～1）').fontSize(12).width('100%')
        TextInput({text:this.draftBreathability,placeholder:'选填，例如 0.5'})
          .type(InputType.Normal).onChange(v=>this.draftBreathability=v)
        if(this.draftCategory==='top'||this.draftCategory==='outer'||this.draftCategory==='bottom'||this.draftCategory==='shoes') {
          Text(this.draftCategory==='bottom'?'腿部覆盖比例（0 短裤，1 长裤）':
            this.draftCategory==='shoes'?'足部覆盖比例（0 露趾，1 包覆）':'袖长覆盖比例（0 无袖，0.4 短袖，1 长袖）')
            .fontSize(12).width('100%')
          TextInput({text:this.draftCoverage,placeholder:'选填，0～1'})
            .type(InputType.Normal).onChange(v=>this.draftCoverage=v)
        }
      }
      Text('颜色（选填）').fontWeight(FontWeight.Medium).width('100%')
      TextInput({ placeholder: '例如：米白色', text: this.draftColor })
        .onChange((text: string) => this.draftColor = text).width('100%')
      Text('备注（选填）').fontWeight(FontWeight.Medium).width('100%')
      TextInput({ placeholder: '例如：适合日常通勤', text: this.draftNote })
        .onChange((text: string) => this.draftNote = text).width('100%')
      if (this.message !== '') {
        Text(this.message).fontSize(12).fontColor('#9B4637').width('100%')
      }
      Button(this.busy ? '保存中…' : '保存衣物')
        .enabled(!this.busy && !this.aiBusy).backgroundColor('#28766F').width('100%')
        .onClick(() => this.saveItem())
      if (this.editingId) {
        if (this.deleteConfirm) {
          Text('确定删除这件衣物及本地照片？此操作不可撤销。').fontColor('#9B4637').fontSize(13)
          Button('确认删除').enabled(!this.busy).backgroundColor('#A8493B')
            .width('100%').onClick(() => this.removeItem())
          Button('保留衣物').backgroundColor('#E9EFED').fontColor('#385953')
            .width('100%').onClick(() => this.deleteConfirm = false)
        } else {
          Button('删除此衣物').backgroundColor('#F2E8E6').fontColor('#9B4637')
            .width('100%').onClick(() => this.deleteConfirm = true)
        }
      }
      Button('返回衣柜').enabled(!this.busy).fontColor('#385953').backgroundColor('#E7EDEC')
        .width('100%').onClick(() => { this.editorOpen = false; this.message = ''; })
    }.width('100%')
  }
  build() {
    Column({ space: 14 }) {
      if (this.editorOpen) {
        this.itemEditor()
      } else {
        Row() {
          Text('我的衣柜').fontSize(24).fontWeight(FontWeight.Bold)
          Blank()
          Button('＋ 添加').fontSize(13).backgroundColor('#28766F')
            .onClick(() => this.addItem())
        }.width('100%')
        Text('已录入 ' + this.items.length + ' 件衣物 · 图片和信息仅保存在本机')
          .fontSize(12).fontColor('#667479').width('100%')
        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(WARDROBE_CATEGORIES, (category: WardrobeCategory) => {
            Button(category.label)
              .fontSize(13).fontColor(this.filter === category.id ? '#FFFFFF' : '#255D59')
              .backgroundColor(this.filter === category.id ? '#28766F' : '#E8F1EF')
              .margin({ right: 7, bottom: 7 })
              .onClick(() => this.filter = category.id)
          }, (category: WardrobeCategory) => category.id)
        }.width('100%')
        if (this.message !== '') {
          Text(this.message).fontSize(13).fontColor('#286B61').width('100%')
        }
        if (this.items.length === 0) {
          Column({ space: 12 }) {
            Text('衣柜还是空的').fontSize(20).fontWeight(FontWeight.Bold)
            Text('添加第一件衣物，上传照片并设置类别、厚度；以后可用于生成真实衣物搭配。')
              .fontSize(14).fontColor('#667479').textAlign(TextAlign.Center)
            Button('添加第一件衣物').backgroundColor('#28766F').onClick(() => this.addItem())
          }.width('100%').padding({ top: 48, bottom: 48, left: 18, right: 18 })
            .backgroundColor('#FFFFFF').borderRadius(14)
        } else if (this.filteredItems().length === 0) {
          Text('该分类暂无衣物，可以切换分类或添加衣物。')
            .fontSize(14).fontColor('#667479').padding(25).width('100%')
        } else {
          Grid() {
            ForEach(this.filteredItems(), (item: WardrobeItem) => {
              GridItem() { this.itemCard(item) }
            }, (item: WardrobeItem) => item.id)
          }.columnsTemplate('1fr 1fr').columnsGap(12).rowsGap(12).width('100%')
          Text('点击衣物卡片可编辑或删除。').fontSize(12).fontColor('#667479').width('100%')
        }
      }
    }.width('100%')
  }
}
