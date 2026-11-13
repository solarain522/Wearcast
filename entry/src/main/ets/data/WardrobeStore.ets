import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { fileIo, fileUri } from '@kit.CoreFileKit';
import { LayerRole, ClothingStatus } from '../domain/layered-types';

// This metadata is independent of weather snapshots and recommendation history.
// Original photos are copied to the app's persistent files directory, never put
// in Preferences or sent to the weather backend.
export interface WardrobeItem {
  id: string;
  name: string;
  category: string;
  warmth: string;
  color: string;
  note: string;
  photoPath: string;
  // Optional: old records without these fields remain valid (not verified).
  windproof?: boolean;
  rainproof?: boolean;
  rainReady?: boolean;
  smartCasual?: boolean;
  // Optional V2 wardrobe metadata; v1 Preferences key and saved photos stay unchanged.
  subtypeId?: string;
  liningId?: string;
  layerRole?: LayerRole;
  status?: ClothingStatus;
  warmthUnits?: number; // relative, NOT measured clo
  bulk?: number;
  carryUnits?: number;
  maxInnerBulk?: number;
  breathability?: number; // 0..1
  armCoverage?: number; // 0..1
  legCoverage?: number; // 0..1
  footCoverage?: number; // 0..1
  createdAt: string;
}

export interface WardrobeCategory {
  id: string;
  label: string;
}
export const WARDROBE_CATEGORIES: WardrobeCategory[] = [
  { id: 'all', label: '全部' },
  { id: 'top', label: '上装' },
  { id: 'outer', label: '外套' },
  { id: 'bottom', label: '下装' },
  { id: 'shoes', label: '鞋履' },
  { id: 'accessory', label: '配饰' }
];
export const WARDROBE_WARMTH: string[] = ['薄款', '适中', '厚款'];

export function wardrobeCategoryLabel(id: string): string {
  const category: WardrobeCategory | undefined = WARDROBE_CATEGORIES.find((c: WardrobeCategory) => c.id === id);
  return category ? category.label : '其他';
}
export function wardrobePhotoUri(path: string): string {
  return path ? fileUri.getUriFromPath(path) : '';
}

export class WardrobeStore {
  private context: common.UIAbilityContext;
  constructor(context: common.UIAbilityContext) {
    this.context = context;
  }
  private async bucket(mode: string): Promise<preferences.Preferences> {
    return await preferences.getPreferences(this.context, {
      name: mode === 'demo' ? 'wearcast_wardrobe_demo_v1' : 'wearcast_wardrobe_live_v1'
    });
  }
  async load(mode: string): Promise<WardrobeItem[]> {
    const prefs = await this.bucket(mode);
    const value = await prefs.get('items', '');
    if (typeof value !== 'string' || value === '') return [];
    try {
      const parsed = JSON.parse(value) as WardrobeItem[];
      if (Array.isArray(parsed)) return parsed;
    } catch (_e) {}
    return [];
  }
  async save(mode: string, items: WardrobeItem[]): Promise<void> {
    const prefs = await this.bucket(mode);
    await prefs.put('items', JSON.stringify(items));
    await prefs.flush();
  }
  // Photo picker grants temporary read access. Copy bytes to filesDir so that
  // cards still load after the app is restarted or media permissions change.
  async importPhoto(sourceUri: string, id: string, mode: string): Promise<string> {
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const targetPath = this.context.filesDir + '/wearcast_' + mode + '_' + safeId + '.jpg';
    const original = await fileIo.open(sourceUri, fileIo.OpenMode.READ_ONLY);
    try {
      const target = await fileIo.open(targetPath, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE);
      try {
        await fileIo.copyFile(original.fd, target.fd);
      } finally {
        fileIo.closeSync(target.fd);
      }
    } finally {
      fileIo.closeSync(original.fd);
    }
    return targetPath;
  }
  deletePhoto(path: string): void {
    if (!path) return;
    // Only remove files created by this module inside its own sandbox.
    if (!path.startsWith(this.context.filesDir + '/wearcast_')) return;
    try { fileIo.unlinkSync(path); } catch (_e) {}
  }
  async clearAll(): Promise<void> {
    for (const mode of ['live', 'demo']) {
      const items = await this.load(mode);
      const prefs = await this.bucket(mode);
      await prefs.clear();
      await prefs.flush();
      items.forEach((item: WardrobeItem) => this.deletePhoto(item.photoPath));
    }
  }
}
