import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import {
  V2PersonalizationState, emptyV2Personalization, normalizeV2Personalization
} from '../domain/personalization-v2';

/** Independent per-mode Preferences bucket. Never rewrites V1 feedback or wardrobe photos. */
export class PersonalizationStore {
  private context: common.UIAbilityContext;
  constructor(context: common.UIAbilityContext) { this.context = context; }
  private async bucket(mode: string): Promise<preferences.Preferences> {
    return await preferences.getPreferences(this.context, {
      name: mode === 'demo' ? 'wearcast_personal_v2_demo' : 'wearcast_personal_v2_live'
    });
  }
  async load(mode: string): Promise<V2PersonalizationState> {
    const pref = await this.bucket(mode);
    const raw = await pref.get('history', '');
    if (typeof raw !== 'string' || !raw) return emptyV2Personalization();
    try { return normalizeV2Personalization(JSON.parse(raw) as V2PersonalizationState); }
    catch (_e) { return emptyV2Personalization(); }
  }
  async save(mode: string, value: V2PersonalizationState): Promise<void> {
    const pref = await this.bucket(mode);
    await pref.put('history', JSON.stringify(normalizeV2Personalization(value)));
    await pref.flush();
  }
  async clearAll(): Promise<void> {
    for (const mode of ['live', 'demo']) {
      const pref = await this.bucket(mode);
      await pref.clear();
      await pref.flush();
    }
  }
}
