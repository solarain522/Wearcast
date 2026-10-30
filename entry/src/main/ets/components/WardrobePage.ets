import { common } from '@kit.AbilityKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import {
  WardrobeStore, WardrobeItem, WardrobeCategory,
  WARDROBE_CATEGORIES, WARDROBE_WARMTH,
  wardrobeCategoryLabel, wardrobePhotoUri
} from '../data/WardrobeStore';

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
    this.editorOpen = true;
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
    this.editorOpen = true;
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
      Text(wardrobeCategoryLabel(item.category) + ' · ' + item.warmth + (item.color ? ' · ' + item.color : ''))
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
      Button('从相册选择照片').backgroundColor('#E5F0ED').fontColor('#24665F')
        .width('100%').onClick(() => this.choosePhoto())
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
            .onClick(() => this.draftCategory = category.id)
        }, (category: WardrobeCategory) => category.id)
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
        .enabled(!this.busy).backgroundColor('#28766F').width('100%')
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
