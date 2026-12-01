import {findGarmentSubtype, GARMENT_LININGS} from './garment-catalog';
import {upgradeWardrobe} from './layering';
import {LayerGarment, LayerRole, LegacyWardrobeItem, Zone} from './layered-types';

// This bridge is deliberately independent of ArkUI/Preferences. Existing records
// remain schema-v1 JSON; extra v2 fields are OPTIONAL and never fabricated as
// verified weather protection. Photos are neither read nor transferred to V2.
export interface WardrobeRoleChoice { id: LayerRole; label: string; category: string; }
export const WARDROBE_ROLE_CHOICES: WardrobeRoleChoice[] = [
  {id:'skin',label:'贴身打底',category:'top'},
  {id:'base',label:'基础上衣',category:'top'},
  {id:'mid',label:'中间保暖层',category:'top'},
  {id:'insulation',label:'外层保暖',category:'top'},
  {id:'mid',label:'中间层',category:'outer'},
  {id:'insulation',label:'保暖外套',category:'outer'},
  {id:'shell',label:'外部防护层',category:'outer'},
  {id:'lowerBase',label:'裤装内搭',category:'bottom'},
  {id:'lowerOuter',label:'外穿下装',category:'bottom'},
  {id:'lowerShell',label:'下装外壳',category:'bottom'},
  {id:'shoes',label:'鞋履',category:'shoes'}
];
export interface WardrobeV2Inventory {
  garments: LayerGarment[];
  /** Validated non-accessory records, used when building a V2 PlanRequest. */
  records: LegacyWardrobeItem[];
  readyCount: number;
  skippedCount: number;
  missingZones: Zone[];
  canPlan: boolean;
  warnings: string[];
}
function numeric(value:number|undefined,min:number,max:number):boolean {
  return value===undefined || (typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max);
}
function safeNumber(value:number|undefined,min:number,max:number,id:string,key:string,warnings:string[]):number|undefined {
  if(numeric(value,min,max))return value;
  warnings.push(id+' 的 '+key+' 参数越界，已改用默认估算');
  return undefined;
}
export function prepareWardrobeForV2(items:LegacyWardrobeItem[]):WardrobeV2Inventory {
  const records:LegacyWardrobeItem[]=[];
  const warnings:string[]=[];
  const ids=new Set<string>();
  let skippedCount=0;
  for(const raw of items) {
    if(!raw || typeof raw.id!=='string'||raw.id.trim()===''||ids.has(raw.id)||
      typeof raw.name!=='string'||raw.name.trim()===''||
      !['top','outer','bottom','shoes','accessory'].includes(raw.category)) {
      skippedCount++;
      warnings.push('跳过一条缺少名称、ID、类别或 ID 重复的衣柜记录');
      continue;
    }
    ids.add(raw.id);
    if(raw.category==='accessory') {
      skippedCount++;
      continue; // Accessories are stored safely, but V2 has no accessory comfort model yet.
    }
    const explicitSubtype=raw.subtypeId && findGarmentSubtype(raw.subtypeId,raw.category)?raw.subtypeId:undefined;
    // Older records often have only a free-text name. Recover common insulated
    // lower-body types without asking users to re-enter an already saved garment.
    const inferredSubtype=raw.category==='bottom'?
      (/羽绒裤|羽绒长裤/.test(raw.name)?'down_pants':
       /棉裤|滑雪保暖裤/.test(raw.name)?'padded_pants':undefined):undefined;
    const subtype=explicitSubtype??inferredSubtype;
    if(raw.subtypeId && !explicitSubtype)warnings.push(raw.name+' 的衣物细分类无效，已尝试按名称识别');
    if(!explicitSubtype && inferredSubtype) {
      const label=findGarmentSubtype(inferredSubtype,raw.category)?.label??inferredSubtype;
      warnings.push(raw.name+' 已按名称识别为'+label);
    }
    const validLining=raw.liningId && GARMENT_LININGS.some(l=>l.id===raw.liningId)?raw.liningId:undefined;
    if(raw.liningId&&!validLining)warnings.push(raw.name+' 的内衬种类无效，已按无内衬估算');
    const role=raw.layerRole && WARDROBE_ROLE_CHOICES.some(r=>r.category===raw.category&&r.id===raw.layerRole)?
      raw.layerRole:undefined;
    if(raw.layerRole&&!role)warnings.push(raw.name+' 的穿衣层级与类别不匹配，已自动判断');
    const warmth=['薄款','适中','厚款'].includes(raw.warmth)?raw.warmth:'适中';
    records.push({
      id:raw.id,name:raw.name,category:raw.category,warmth,
      subtypeId:subtype,liningId:validLining,layerRole:role,
      windproof:raw.windproof===true,rainproof:raw.rainproof===true,
      rainReady:raw.rainReady===true,smartCasual:raw.smartCasual===true,
      status:raw.status==='unavailable'?'unavailable':'ready',
      warmthUnits:safeNumber(raw.warmthUnits,0,12,raw.name,'相对保暖量',warnings),
      bulk:safeNumber(raw.bulk,0,12,raw.name,'衣物体积',warnings),
      carryUnits:safeNumber(raw.carryUnits,0,20,raw.name,'携带体积',warnings),
      maxInnerBulk:safeNumber(raw.maxInnerBulk,0,20,raw.name,'容纳厚度',warnings),
      breathability:safeNumber(raw.breathability,0,1,raw.name,'透气参数',warnings),
      armCoverage:safeNumber(raw.armCoverage,0,1,raw.name,'手臂覆盖',warnings),
      legCoverage:safeNumber(raw.legCoverage,0,1,raw.name,'腿部覆盖',warnings),
      footCoverage:safeNumber(raw.footCoverage,0,1,raw.name,'脚部覆盖',warnings)
    });
  }
  const garments=upgradeWardrobe(records);
  const ready=garments.filter(g=>g.status==='ready');
  const missingZones:Zone[]=[];
  for(const zone of ['upper','lower','feet'] as Zone[]) {
    if(!ready.some(g=>g.zone===zone))missingZones.push(zone);
  }
  const hasLowerOuter=ready.some(g=>g.zone==='lower'&&
    (g.role==='lowerOuter'||g.role==='lowerShell'));
  if(ready.some(g=>g.zone==='lower'&&g.role==='lowerBase')&&!hasLowerOuter) {
    if(!missingZones.includes('lower'))missingZones.push('lower');
    warnings.push('衣柜缺少可外穿下装：秋裤或保暖内搭不能单独作为完整裤装');
  }
  return {records,garments,readyCount:ready.length,skippedCount,missingZones,
    canPlan:missingZones.length===0,warnings};
}
