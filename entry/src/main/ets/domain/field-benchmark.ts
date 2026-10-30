/** Wearcast V2.4: locally evaluated observational benchmark.
 * Thermal sensation labels are ordinal self-reports, not physiological measurements.
 * This module never trains or mutates the user profile and has no I/O.
 */
import {assessComfort} from './comfort';
import {BodyRegion, LayerGarment, PlanScene, PlannerPreference} from './layered-types';

export type FieldSensation = 'tooCold' | 'slightlyCold' | 'comfortable' | 'slightlyHot' | 'tooHot';
export type BenchmarkSplit = 'development' | 'holdout';
export type BenchmarkDataKind = 'synthetic' | 'field';
export type RatedRegion = BodyRegion | 'overall';

export interface FieldObservation {
  id: string; // opaque record ID; do not use personally identifying content
  participantId: string; // pseudonymous; different participants should not share IDs
  split: BenchmarkSplit; // assign BY PARTICIPANT before seeing results
  scene: PlanScene; // observed conditions, not forecast or planner output
  garments: LayerGarment[]; // snapshots of garments as actually worn on this occasion
  wornIds: string[]; // actual worn IDs, not recommended IDs
  preference: PlannerPreference; // snapshot available BEFORE this observation
  feedback: { region: RatedRegion; sensation: FieldSensation };
  explicitLocalEvaluationConsent?: boolean; // required for real human observations
}
export interface FieldBenchmarkDataset {
  schemaVersion: 1;
  dataKind: BenchmarkDataKind;
  records: FieldObservation[];
}
export interface FieldPrediction {
  id: string;
  participantId: string;
  region: RatedRegion;
  actual: FieldSensation;
  predicted: FieldSensation;
  signedWarmthBalance: number; // experimental, uncalibrated relative units
  dataCompleteness: 'medium' | 'low'; // not accuracy or confidence probability
}
export interface BenchmarkMetrics {
  count: number;
  participants: number;
  ordinalMAE: number;
  neutralBaselineMAE: number;
  participantMacroMAE: number;
  exactAgreement: number; // fraction in [0,1]
  withinOneCategory: number;
  severeColdMisses: number;
  severeHotMisses: number;
  confusion: number[][]; // rows: actual cold->hot; columns: predicted cold->hot
  byRegion: {region:RatedRegion; count:number; ordinalMAE:number}[];
}
export interface FieldSplitReport {
  records: number;
  evaluated: number;
  excludedLowCompleteness: number;
  metrics: BenchmarkMetrics | null;
  predictions: FieldPrediction[];
}
export interface FieldBenchmarkReport {
  schemaVersion: 1;
  dataKind: BenchmarkDataKind;
  development: FieldSplitReport;
  holdout: FieldSplitReport;
  warnings: string[];
  limitations: string[];
}

const labels:FieldSensation[]=['tooCold','slightlyCold','comfortable','slightlyHot','tooHot'];
const regions:RatedRegion[]=['overall','torso','arms','legs','feet'];
const idPattern=/^[a-zA-Z0-9_-]{1,64}$/;
const round=(n:number):number=>Math.round(n*1000)/1000;
const finite=(x:unknown):x is number=>typeof x==='number' && Number.isFinite(x);

/** Fixed V2.4 exploratory mapping. No part is fit to the supplied dataset.
 * +/-0.6 and +/-1.6 are arbitrary relative-unit cutoffs, NOT validated thresholds.
 */
export function labelFromWarmthBalance(balance:number):FieldSensation {
  if(!finite(balance)) throw new Error('Nonfinite warmth balance');
  if(balance<=-1.6) return 'tooCold';
  if(balance<=-0.6) return 'slightlyCold';
  if(balance<0.6) return 'comfortable';
  if(balance<1.6) return 'slightlyHot';
  return 'tooHot';
}
function balanceForRegion(c:ReturnType<typeof assessComfort>,region:RatedRegion):number {
  // The four signed local balances must originate from the same model calculation
  // as the loss score, not from a square-loss (which has lost direction).
  const balance=c.regionalWarmthBalance;
  if(region==='overall') return round(balance.torso*0.50+balance.arms*0.20+
    balance.legs*0.23+balance.feet*0.07);
  return balance[region];
}
function validateRecord(r:FieldObservation,kind:BenchmarkDataKind):void {
  if(!r||!idPattern.test(r.id)||!idPattern.test(r.participantId))
    throw new Error('Record and participant IDs must be pseudonymous simple identifiers');
  if(r.split!=='development'&&r.split!=='holdout') throw new Error('Invalid evaluation split');
  if(kind==='field'&&r.explicitLocalEvaluationConsent!==true)
    throw new Error(`Record ${r.id}: explicit local evaluation consent required`);
  if(!regions.includes(r.feedback?.region)||!labels.includes(r.feedback?.sensation))
    throw new Error(`Record ${r.id}: invalid sensation or body region`);
  const s=r.scene;
  if(!s||!idPattern.test(s.id)||!Number.isFinite(Date.parse(s.start))||
    !Number.isFinite(Date.parse(s.end))||Date.parse(s.end)<=Date.parse(s.start)||
    Date.parse(s.end)-Date.parse(s.start)>24*3600*1000||
    (s.environment!=='indoor'&&s.environment!=='outdoor')||
    !['light','sedentary','moderate'].includes(s.activity)||
    !['none','public','private'].includes(s.changeOpportunity)||
    !['casual','smartCasual'].includes(s.dressCode)) throw new Error(`Record ${r.id}: invalid scene`);
  if(s.temperatureC!==null&&(!finite(s.temperatureC)||s.temperatureC < -80||s.temperatureC>65))
    throw new Error(`Record ${r.id}: invalid temperature`);
  if(s.windSpeedMs!==null&&(!finite(s.windSpeedMs)||s.windSpeedMs<0||s.windSpeedMs>100))
    throw new Error(`Record ${r.id}: invalid wind speed`);
  if(s.precipitationProbability!==null&&(!finite(s.precipitationProbability)||s.precipitationProbability<0||s.precipitationProbability>1))
    throw new Error(`Record ${r.id}: invalid precipitation probability`);
  if(s.relativeHumidityPct!==undefined&&(!finite(s.relativeHumidityPct)||s.relativeHumidityPct<0||s.relativeHumidityPct>100))
    throw new Error(`Record ${r.id}: invalid humidity`);
  if(s.metabolicRateMet!==undefined&&(!finite(s.metabolicRateMet)||s.metabolicRateMet<0.8||s.metabolicRateMet>8))
    throw new Error(`Record ${r.id}: invalid activity rate`);
  if(s.solarExposure!==undefined&&!['shade','partial','direct'].includes(s.solarExposure))
    throw new Error(`Record ${r.id}: invalid solar exposure`);
  const p=r.preference;
  if(!p||!['neutral','coldSensitive','heatSensitive'].includes(p.thermalBias)||
    !finite(p.carryCapacityUnits)||p.carryCapacityUnits<0||!finite(p.actionCost)||p.actionCost<0)
    throw new Error(`Record ${r.id}: invalid preference snapshot`);
  if(p.calibration!==undefined&&(!finite(p.calibration.overallOffset)||
    !finite(p.calibration.samples)||!Number.isInteger(p.calibration.samples)||
    !p.calibration.regionalOffset||
    (['torso','arms','legs','feet'] as BodyRegion[]).some(z=>!finite(p.calibration!.regionalOffset[z]))))
    throw new Error(`Record ${r.id}: invalid personalization snapshot`);
  if(!Array.isArray(r.garments)||!Array.isArray(r.wornIds)||r.garments.length===0||r.wornIds.length===0)
    throw new Error(`Record ${r.id}: missing actual garments`);
  const ids=new Set<string>();
  for(const g of r.garments) {
    if(!g||!idPattern.test(g.id)||ids.has(g.id)||
      !['upper','lower','feet'].includes(g.zone)||
      !finite(g.warmth)||g.warmth<0||!finite(g.bulk)||g.bulk<0||
      !finite(g.maxInnerBulk)||g.maxInnerBulk<0||
      !finite(g.carryUnits)||g.carryUnits<0||
      !finite(g.breathability)||g.breathability<0||g.breathability>1||
      (['armCoverage','legCoverage','footCoverage'] as const).some(x=>g[x]!==undefined&&
        (!finite(g[x])||g[x]! < 0||g[x]! > 1)))
      throw new Error(`Record ${r.id}: invalid or duplicated garment`);
    ids.add(g.id);
  }
  if(new Set(r.wornIds).size!==r.wornIds.length||r.wornIds.some(id=>!ids.has(id)))
    throw new Error(`Record ${r.id}: actual worn garments are unknown or duplicated`);
}
function evaluateSplit(records:FieldObservation[]):FieldSplitReport {
  const predictions:FieldPrediction[]=[];
  let excluded=0;
  for(const r of records) {
    const worn=r.wornIds.map(id=>r.garments.find(g=>g.id===id)!);
    const c=assessComfort(r.scene,r.preference,worn);
    // Missing weather or garment coverage must not silently become scientific evidence.
    if(c.confidence!=='medium') {excluded++;continue;}
    const balance=balanceForRegion(c,r.feedback.region);
    predictions.push({id:r.id,participantId:r.participantId,region:r.feedback.region,
      actual:r.feedback.sensation,predicted:labelFromWarmthBalance(balance),
      signedWarmthBalance:balance,dataCompleteness:c.confidence});
  }
  return {records:records.length,evaluated:predictions.length,
    excludedLowCompleteness:excluded,metrics:metricFor(predictions),predictions};
}
function metricFor(items:FieldPrediction[]):BenchmarkMetrics|null {
  if(!items.length) return null;
  const n=items.length;
  const confusion=labels.map(()=>labels.map(()=>0));
  const byPerson=new Map<string,number[]>();
  let err=0,baseline=0,exact=0,within=0,coldMiss=0,hotMiss=0;
  for(const x of items) {
    const a=labels.indexOf(x.actual),p=labels.indexOf(x.predicted);
    confusion[a][p]++;
    const d=Math.abs(a-p);
    err+=d;baseline+=Math.abs(a-2);
    if(d===0) exact++;
    if(d<=1) within++;
    if(a===0&&p!==0) coldMiss++;
    if(a===4&&p!==4) hotMiss++;
    byPerson.set(x.participantId,[...(byPerson.get(x.participantId)??[]),d]);
  }
  const macro=Array.from(byPerson.values()).reduce((sum,errors)=>sum+
    errors.reduce((a,b)=>a+b,0)/errors.length,0)/byPerson.size;
  return {count:n,participants:byPerson.size,ordinalMAE:round(err/n),
    neutralBaselineMAE:round(baseline/n),participantMacroMAE:round(macro),
    exactAgreement:round(exact/n),withinOneCategory:round(within/n),
    severeColdMisses:coldMiss,severeHotMisses:hotMiss,confusion,
    byRegion:regions.map(region=>{
      const subset=items.filter(x=>x.region===region);
      return {region,count:subset.length,ordinalMAE:subset.length?
        round(subset.reduce((sum,x)=>sum+Math.abs(labels.indexOf(x.actual)-
          labels.indexOf(x.predicted)),0)/subset.length):0};
    }).filter(x=>x.count>0)};
}
/** Evaluation is deterministic and read-only. Assign holdout IDs before model work.
 * A person's records may not straddle development/holdout, even across dates.
 */
export function evaluateFieldBenchmark(dataset:FieldBenchmarkDataset):FieldBenchmarkReport {
  if(!dataset||dataset.schemaVersion!==1||!['synthetic','field'].includes(dataset.dataKind)||
    !Array.isArray(dataset.records)) throw new Error('Invalid dataset header');
  if(dataset.records.length>50000) throw new Error('Dataset exceeds local evaluator limit');
  const ids=new Set<string>();
  const perPerson=new Map<string,BenchmarkSplit>();
  for(const r of dataset.records) {
    validateRecord(r,dataset.dataKind);
    if(ids.has(r.id)) throw new Error(`Duplicate observation ID: ${r.id}`);
    ids.add(r.id);
    const previous=perPerson.get(r.participantId);
    if(previous!==undefined&&previous!==r.split)
      throw new Error(`Participant leakage across splits: ${r.participantId}`);
    perPerson.set(r.participantId,r.split);
  }
  const development=evaluateSplit(dataset.records.filter(r=>r.split==='development'));
  const holdout=evaluateSplit(dataset.records.filter(r=>r.split==='holdout'));
  const warnings:string[]=[];
  if(dataset.dataKind==='synthetic') warnings.push('演示数据为合成标签，结果不得视为人体实测有效性证据');
  if(holdout.metrics===null) warnings.push('没有可评估的独立留出集：不能报告泛化性能');
  if(holdout.metrics&&holdout.metrics.participants<5)
    warnings.push('留出集少于5名独立参与者，个体差异无法可靠评估');
  if(holdout.metrics&&holdout.metrics.count<30)
    warnings.push('留出集有效记录不足30条，指标波动可能很大');
  if(development.excludedLowCompleteness+holdout.excludedLowCompleteness>0)
    warnings.push('部分记录因温度、风、湿度或衣物覆盖信息不完整而被排除；可能产生选择偏差');
  if(dataset.records.some(r=>r.preference.calibration!==undefined))
    warnings.push('存在个性化参数快照：应确认其生成时间早于观察，且未使用留出集反馈调参');
  return {schemaVersion:1,dataKind:dataset.dataKind,development,holdout,warnings,
    limitations:[
      '只有真实独立采集且提前冻结留出集的记录，才可用于探索模型泛化表现',
      '五级体感预测由任意固定经验阈值映射，尚未根据独立人体实验校准',
      '报告是观察性误差分析，不证明穿搭方案的因果舒适改善或绝对安全',
      '仅分析实际穿着的衣物；不评价用户是否遵循建议、穿脱成本或整日最优性',
      '记录缺失或非随机参与可能产生偏差；不能把示例数据当作实际成绩'
    ]};
}
