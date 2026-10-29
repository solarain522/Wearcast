import { Feedback, RecommendationSnapshot, SceneAdjustment, Segment, Profile } from './models';
import { RULE_VERSION } from './config';
import { toChinaDate } from './validation';
import { temperatureBand } from './recommend';
export interface CalibrationCandidate { sceneKey: string; delta: -1 | 1; feedbackIds: string[]; dates: string[] }
// Read the original input snapshot, not current weather or a mutable page model.
export function feedbackSceneKey(snapshot:RecommendationSnapshot, segmentId:string):string | null {
  const s:Segment|undefined=snapshot.request.itinerary.segments.find(x=>x.id===segmentId);
  if(!s)return null;
  const indoorBand=s.indoorClimate==='warm'?0:s.indoorClimate==='cool'?2:1;
  let band=indoorBand;
  if(s.environment==='outdoor' || (s.environment==='mixed' && s.outdoorMinutes>0)) {
    const a=Date.parse(s.start),b=Date.parse(s.end);const temps:number[]=[];
    for(let i=0;i<snapshot.request.weather.hourly.length;i++) {
      const h=snapshot.request.weather.hourly[i],t=Date.parse(h.time);
      if(t<b&&t+3600000>a && h.temperatureC!==null) temps.push(h.temperatureC);
    }
    if(!temps.length) return null;
    band=temperatureBand(Math.min(...temps));
  }
  return s.environment+'|'+s.transport+'|'+s.activity+'|'+s.indoorClimate+'|'+band;
}
export function upsertFeedback(items:Feedback[], feedback:Feedback, snapshot:RecommendationSnapshot):Feedback[] {
  if(feedback.recommendationId!==snapshot.id || feedback.sourceMode!==snapshot.response.sourceMode) throw new Error('反馈的原推荐不匹配');
  const seg=snapshot.request.itinerary.segments.find(s=>s.id===feedback.segmentId);
  if(!seg || Date.parse(feedback.recordedAt)<Date.parse(seg.start)) throw new Error('该时段尚未开始或不存在');
  const out=items.filter(f=>!(f.recommendationId===feedback.recommendationId&&f.segmentId===feedback.segmentId));
  out.push(feedback); return out;
}
export function proposeCalibration(feedbacks:Feedback[],snapshots:RecommendationSnapshot[],profile:Profile,adjustments:SceneAdjustment[],now:string):CalibrationCandidate[] {
  const valid: {feedback:Feedback;key:string;date:string}[]=[];
  const earliest=Date.parse(now)-14*86400000;
  for(let i=0;i<feedbacks.length;i++) {
    const f=feedbacks[i];
    if(f.followed!=='yes'||f.sourceMode!=='live'||f.feeling==='comfortable')continue;
    if(Date.parse(f.recordedAt)<earliest||Date.parse(f.recordedAt)>Date.parse(now))continue;
    const s=snapshots.find(s=>s.id===f.recommendationId);
    if(!s || s.request.profile.revision!==profile.revision || s.response.ruleVersion!==RULE_VERSION || s.response.sourceMode!=='live' ||
      s.response.dataStatus!=='fresh' && s.response.dataStatus!=='recentCache' || s.response.status==='unavailable') continue;
    const key=feedbackSceneKey(s,f.segmentId); if(!key)continue;
    valid.push({feedback:f,key,date:toChinaDate(s.request.itinerary.segments.find(x=>x.id===f.segmentId)!.start)});
  }
  const keys: string[]=[];for(let i=0;i<valid.length;i++)if(!keys.includes(valid[i].key)) keys.push(valid[i].key);
  const proposed:CalibrationCandidate[]=[];
  for(let i=0;i<keys.length;i++) {
    const key=keys[i];
    const existing=adjustments.find(a=>a.sceneKey===key && a.profileRevision===profile.revision && a.ruleVersion===RULE_VERSION);
    const consumed=existing?existing.evidenceFeedbackIds:[];
    const rows=valid.filter(v=>v.key===key && !consumed.includes(v.feedback.id)).sort((a,b)=>Date.parse(b.feedback.recordedAt)-Date.parse(a.feedback.recordedAt));
    const distinct:typeof rows=[];
    for(let j=0;j<rows.length;j++)if(!distinct.some(d=>d.date===rows[j].date))distinct.push(rows[j]);
    if(distinct.length<3)continue;
    const last=distinct.slice(0,3);
    const direction=last[0].feedback.feeling;
    if(!last.every(v=>v.feedback.feeling===direction))continue;
    const delta=direction==='cold'?1:-1;
    if(existing && existing.delta+delta>1||existing && existing.delta+delta< -1)continue;
    proposed.push({sceneKey:key,delta:delta as -1|1,feedbackIds:last.map(v=>v.feedback.id),dates:last.map(v=>v.date)});
  }
  return proposed;
}
export function acceptCalibration(candidate:CalibrationCandidate, profile:Profile, old:SceneAdjustment[], now:string):SceneAdjustment[] {
  const existing=old.find(x=>x.sceneKey===candidate.sceneKey&&x.profileRevision===profile.revision&&x.ruleVersion===RULE_VERSION);
  const delta=Math.max(-1,Math.min(1,(existing?existing.delta:0)+candidate.delta)) as -1|0|1;
  const adjustment:SceneAdjustment={sceneKey:candidate.sceneKey,delta,revision:existing?existing.revision+1:1,
    confirmedAt:now,profileRevision:profile.revision,ruleVersion:RULE_VERSION,
    evidenceFeedbackIds:(existing?existing.evidenceFeedbackIds:[]).concat(candidate.feedbackIds)};
  return old.filter(x=>!(x.sceneKey===candidate.sceneKey&&x.profileRevision===profile.revision&&x.ruleVersion===RULE_VERSION)).concat([adjustment]);
}
