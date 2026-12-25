import {RecommendRequest} from './models';
import {adaptV1ToLayered, LayeredAdapterOptions, NORMAL_CARRY_CAPACITY} from './layered-adapter';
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
  // Diagnose a binding carry limit, never substitute a plan that exceeds it.
  const input=adapted.request;
  if(req.profile.carryPreference==='minimal'&&options.carryCapacityUnits===undefined&&
    input.scenes.length>1&&(plan.status==='unavailable'||plan.peakDiscomfort>=2.5)) {
    const normal=planLayeredOutfit({...input,preference:{...input.preference,carryCapacityUnits:NORMAL_CARRY_CAPACITY}});
    if(normal.status!=='unavailable'&&(plan.status==='unavailable'||normal.peakDiscomfort<plan.peakDiscomfort-0.5)) {
      plan.warnings.unshift(plan.status==='unavailable'
        ?'“尽量轻便”限制下未找到全天穿搭；将携带偏好改为“普通”可生成方案'
        :'“尽量轻便”限制了穿脱选择；将携带偏好改为“普通”可降低预计峰值不适度');
    }
  }
  return {inventory,plan,warnings:warnings.concat(plan.warnings)};
}
