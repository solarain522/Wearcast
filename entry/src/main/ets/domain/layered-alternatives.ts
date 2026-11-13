import { RecommendRequest, WeatherEnvelope } from './models';
import { LegacyWardrobeItem, LayeredOutfitPlan } from './layered-types';
import { planLayeredHome } from './layered-home';
import { V2PersonalizationState } from './personalization-v2';

export interface V2AlternativeChoice {
  excludedId: string;
  replacementIds: string[];
  description: string;
}
/** The planner must re-optimize the *whole day* with a real item excluded.
 * This is not an arbitrary visual swap that may violate layering/carry rules.
 * Returns at most three distinct, verified feasible alternatives.
 */
export function findV2Alternatives(req: RecommendRequest, items: LegacyWardrobeItem[],
  current: LayeredOutfitPlan, forecast: WeatherEnvelope | null = null,
  personalization?: V2PersonalizationState): V2AlternativeChoice[] {
  if (current.status === 'unavailable' || current.timeline.length === 0) return [];
  const seen = new Set<string>();
  seen.add(current.initialWornIds.slice().sort().join('|'));
  const choices: V2AlternativeChoice[] = [];
  const sourceIds = current.initialWornIds.slice(0, 10);
  for (const id of sourceIds) {
    if (!items.some(item => item.id === id)) continue;
    const remaining = items.filter(item => item.id !== id);
    const result = planLayeredHome(req, remaining, forecast, personalization);
    const plan = result.plan;
    if (!plan || plan.status === 'unavailable' || plan.timeline.length === 0) continue;
    if (plan.wardrobeItemIds.includes(id)) continue;
    const signature = plan.initialWornIds.slice().sort().join('|');
    if (seen.has(signature)) continue;
    seen.add(signature);
    choices.push({excludedId: id, replacementIds: plan.initialWornIds,
      description: '重新计算全天穿搭、穿脱与携带安排'});
    if (choices.length >= 3) break;
  }
  return choices;
}
