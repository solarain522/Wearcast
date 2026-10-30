import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { LocalState } from '../domain/models';
export function blankState():LocalState {
  return {schemaVersion:1,inputRevision:1,profile:null,routine:[],dailyDate:'',dailySegments:null,
    snapshots:[],feedback:[],adjustments:[],weatherCache:[],
    promptSeenDate:'',quickDate:'',quickBlocks:[],todayInputDate:'',todayInput:'schedule',plannerCarryUnits:5,plannerActionCost:0.3};
}
export class LocalStore {
  private context:common.UIAbilityContext;
  constructor(context:common.UIAbilityContext) {this.context=context;}
  private async bucket(mode:string):Promise<preferences.Preferences> {
    return await preferences.getPreferences(this.context,{name:mode==='demo'?'wearcast_demo_v1':'wearcast_live_v1'});
  }
  async load(mode:string):Promise<LocalState> {
    const prefs=await this.bucket(mode);
    const value=await prefs.get('state','');
    if(typeof value!=='string'||value==='')return blankState();
    try {const s=JSON.parse(value) as LocalState;if(s.schemaVersion===1)return s;}catch(_e){}
    return blankState();
  }
  async save(mode:string,s:LocalState):Promise<void> {
    const prefs=await this.bucket(mode);
    const cutoff=Date.now()-30*86400000;
    const newest=s.snapshots.filter(x=>Date.parse(x.createdAt)>=cutoff).slice(-90);
    const ids:string[]=newest.map(x=>x.id);
    const bounded:LocalState={schemaVersion:1,inputRevision:s.inputRevision,profile:s.profile,
      routine:s.routine,dailyDate:s.dailyDate,dailySegments:s.dailySegments,
      snapshots:newest,feedback:s.feedback.filter(f=>ids.includes(f.recommendationId)),
      adjustments:s.adjustments,weatherCache:s.weatherCache.slice(-12),
      promptSeenDate:s.promptSeenDate||'',quickDate:s.quickDate||'',quickBlocks:s.quickBlocks||[],
      todayInputDate:s.todayInputDate||'',todayInput:s.todayInput||'schedule',
      plannerCarryUnits:s.plannerCarryUnits,plannerActionCost:s.plannerActionCost,
      layeredCalibration:s.layeredCalibration};
    await prefs.put('state',JSON.stringify(bounded));
    await prefs.flush();
  }
  async clear():Promise<void> {
    for (const name of ['live','demo']) {
      const prefs=await this.bucket(name);await prefs.clear();await prefs.flush();
    }
  }
}
