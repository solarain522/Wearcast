import {RecommendRequest} from './models';
import {adaptV1ToLayered, LayeredAdapterOptions} from './layered-adapter';
import {LayeredOutfitPlan, LegacyWardrobeItem} from './layered-types';
import {planLayeredOutfit} from './outfit-planner';
import {prepareWardrobeForV2, WardrobeV2Inventory} from './wardrobe-v2';

export interface WardrobeV2PlanResult {
  inventory: WardrobeV2Inventory;
  plan: LayeredOutfitPlan | null;
  warnings: string[];
}
/** Stage-2 integration entry point. Call after loading the actual WardrobeStore
 * records and weather; the returned plan uses their stable IDs. UI can continue
 * displaying V1 until the V2 timeline is wired in stage 3.
 */
export function planFromLocalWardrobe(req:RecommendRequest,items:LegacyWardrobeItem[],
  options:LayeredAdapterOptions={}):WardrobeV2PlanResult {
  const inventory=prepareWardrobeForV2(items);
  const warnings=inventory.warnings.slice();
  if(!inventory.canPlan) {
    warnings.push('衣柜缺少可用的上装、下装或鞋履；目前只能提供局部穿搭参考');
    return {inventory,plan:null,warnings};
  }
  const adapted=adaptV1ToLayered(req,inventory.records,options);
  warnings.push(...adapted.warnings);
  if(!adapted.request)return {inventory,plan:null,warnings};
  const plan=planLayeredOutfit(adapted.request);
  return {inventory,plan,warnings:warnings.concat(plan.warnings)};
}
