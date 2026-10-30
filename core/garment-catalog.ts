import {LayerRole} from './layered-types';

// Clothing types are heuristics for relative insulation, not measured clo.
// The subtype includes the typical fabric/construction in its baseline; optional
// linings and thickness refine it. Never infer rain/wind performance here.
export interface GarmentSubtype {
  id: string;
  category: string;
  label: string;
  warmth: number;
  bulk: number;
  breathability: number;
  coverage: number;
  role?: LayerRole;
  innerCapacity?: number;
}
export interface GarmentLining {
  id: string;
  label: string;
  warmthBonus: number;
  bulkBonus: number;
  breathabilityPenalty: number;
}
export interface GarmentDefaults {
  warmth: number;
  bulk: number;
  breathability: number;
  coverage?: number;
  role?: LayerRole;
  innerCapacity?: number;
}
export const GARMENT_SUBTYPES: GarmentSubtype[] = [
  {id:'tank',category:'top',label:'背心',warmth:0.60,bulk:0.40,breathability:0.87,coverage:0.00,role:'base'},
  {id:'tshirt',category:'top',label:'短袖 T 恤',warmth:0.90,bulk:0.55,breathability:0.84,coverage:0.40,role:'base'},
  {id:'long_tee',category:'top',label:'长袖 T 恤',warmth:1.12,bulk:0.68,breathability:0.78,coverage:1.00,role:'base'},
  {id:'polo',category:'top',label:'Polo 衫',warmth:1.04,bulk:0.67,breathability:0.76,coverage:0.42,role:'base'},
  {id:'shirt',category:'top',label:'衬衫',warmth:1.05,bulk:0.68,breathability:0.74,coverage:1.00,role:'base'},
  {id:'blouse',category:'top',label:'薄款女式上衣',warmth:0.92,bulk:0.58,breathability:0.76,coverage:0.78,role:'base'},
  {id:'sport_top',category:'top',label:'运动速干上衣',warmth:0.83,bulk:0.52,breathability:0.88,coverage:0.55,role:'base'},
  {id:'knit_top',category:'top',label:'针织上衣',warmth:1.48,bulk:1.02,breathability:0.67,coverage:1,role:'mid'},
  {id:'sweater',category:'top',label:'毛衣',warmth:1.87,bulk:1.30,breathability:0.65,coverage:1,role:'mid'},
  {id:'sweatshirt',category:'top',label:'卫衣',warmth:1.76,bulk:1.22,breathability:0.60,coverage:1,role:'mid'},
  {id:'hoodie',category:'top',label:'连帽卫衣',warmth:1.91,bulk:1.36,breathability:0.57,coverage:1,role:'mid'},
  {id:'thermal_top',category:'top',label:'保暖内衣上衣',warmth:1.62,bulk:0.62,breathability:0.63,coverage:1,role:'skin'},
  {id:'light_jacket',category:'outer',label:'薄夹克',warmth:1.20,bulk:1.10,breathability:0.58,coverage:1,role:'insulation'},
  {id:'denim_jacket',category:'outer',label:'牛仔外套',warmth:1.42,bulk:1.38,breathability:0.42,coverage:1,role:'insulation'},
  {id:'blazer',category:'outer',label:'西装外套',warmth:1.38,bulk:1.21,breathability:0.59,coverage:1,role:'mid'},
  {id:'cardigan',category:'outer',label:'开衫',warmth:1.48,bulk:1.19,breathability:0.68,coverage:1,role:'mid'},
  {id:'fleece_jacket',category:'outer',label:'抓绒外套',warmth:2.10,bulk:1.33,breathability:0.52,coverage:1,role:'insulation'},
  {id:'windbreaker',category:'outer',label:'防风夹克',warmth:1.00,bulk:0.93,breathability:0.36,coverage:1,role:'shell'},
  {id:'trench',category:'outer',label:'风衣',warmth:1.38,bulk:1.38,breathability:0.44,coverage:1,role:'shell'},
  {id:'rain_jacket',category:'outer',label:'雨衣 / 冲锋衣',warmth:1.15,bulk:1.14,breathability:0.28,coverage:1,role:'shell'},
  {id:'wool_coat',category:'outer',label:'毛呢大衣',warmth:2.63,bulk:2.12,breathability:0.47,coverage:1,role:'insulation'},
  {id:'padded_jacket',category:'outer',label:'棉服',warmth:2.77,bulk:2.15,breathability:0.38,coverage:1,role:'insulation'},
  {id:'down_jacket',category:'outer',label:'羽绒服',warmth:3.16,bulk:2.20,breathability:0.40,coverage:1,role:'insulation'},
  {id:'shorts',category:'bottom',label:'短裤',warmth:0.66,bulk:0.53,breathability:0.84,coverage:0.42,role:'lowerOuter',innerCapacity:0.6},
  {id:'bermuda',category:'bottom',label:'五分裤',warmth:0.76,bulk:0.65,breathability:0.79,coverage:0.57,role:'lowerOuter',innerCapacity:0.8},
  {id:'jeans',category:'bottom',label:'牛仔长裤',warmth:1.51,bulk:1.19,breathability:0.43,coverage:1,role:'lowerOuter',innerCapacity:1.6},
  {id:'dress_pants',category:'bottom',label:'西装裤 / 正装裤',warmth:1.08,bulk:0.93,breathability:0.66,coverage:1,role:'lowerOuter',innerCapacity:1.6},
  {id:'chinos',category:'bottom',label:'休闲棉质长裤',warmth:1.26,bulk:1.02,breathability:0.66,coverage:1,role:'lowerOuter',innerCapacity:2.0},
  {id:'linen_pants',category:'bottom',label:'亚麻长裤',warmth:0.96,bulk:0.86,breathability:0.87,coverage:1,role:'lowerOuter',innerCapacity:1.9},
  {id:'sweatpants',category:'bottom',label:'卫裤 / 棉运动裤',warmth:1.64,bulk:1.19,breathability:0.64,coverage:1,role:'lowerOuter',innerCapacity:2.4},
  {id:'joggers',category:'bottom',label:'束脚运动裤',warmth:1.47,bulk:1.12,breathability:0.67,coverage:1,role:'lowerOuter',innerCapacity:2.3},
  {id:'running_pants',category:'bottom',label:'轻薄运动长裤',warmth:1.04,bulk:0.79,breathability:0.83,coverage:1,role:'lowerOuter',innerCapacity:1.9},
  {id:'cargo',category:'bottom',label:'工装裤',warmth:1.61,bulk:1.37,breathability:0.51,coverage:1,role:'lowerOuter',innerCapacity:2.7},
  {id:'corduroy',category:'bottom',label:'灯芯绒长裤',warmth:1.73,bulk:1.27,breathability:0.53,coverage:1,role:'lowerOuter',innerCapacity:2.0},
  {id:'wide_pants',category:'bottom',label:'阔腿裤',warmth:1.10,bulk:1.08,breathability:0.78,coverage:1,role:'lowerOuter',innerCapacity:2.5},
  {id:'leggings',category:'bottom',label:'打底裤（外穿）',warmth:1.11,bulk:0.64,breathability:0.56,coverage:1,role:'lowerOuter',innerCapacity:0.5},
  {id:'thermal_leggings',category:'bottom',label:'秋裤 / 保暖内搭',warmth:1.39,bulk:0.58,breathability:0.58,coverage:1,role:'lowerBase'},
  {id:'fleece_pants',category:'bottom',label:'抓绒长裤',warmth:2.23,bulk:1.42,breathability:0.48,coverage:1,role:'lowerOuter',innerCapacity:2.4},
  {id:'softshell_pants',category:'bottom',label:'软壳裤',warmth:1.67,bulk:1.26,breathability:0.49,coverage:1,role:'lowerOuter',innerCapacity:2.5},
  {id:'shell_pants',category:'bottom',label:'雨裤 / 硬壳裤',warmth:0.86,bulk:1.03,breathability:0.29,coverage:1,role:'lowerShell',innerCapacity:5},
  {id:'padded_pants',category:'bottom',label:'棉裤 / 滑雪保暖裤',warmth:2.72,bulk:2.00,breathability:0.36,coverage:1,role:'lowerOuter',innerCapacity:3.0},
  {id:'short_skirt',category:'bottom',label:'短裙',warmth:0.61,bulk:0.51,breathability:0.85,coverage:0.40,role:'lowerOuter',innerCapacity:0.6},
  {id:'long_skirt',category:'bottom',label:'长裙',warmth:0.94,bulk:0.87,breathability:0.80,coverage:0.90,role:'lowerOuter',innerCapacity:1.7},
  {id:'sandals',category:'shoes',label:'凉鞋',warmth:0.62,bulk:0.70,breathability:0.90,coverage:0.33,role:'shoes'},
  {id:'canvas_shoes',category:'shoes',label:'帆布鞋',warmth:0.93,bulk:0.90,breathability:0.75,coverage:0.90,role:'shoes'},
  {id:'sneakers',category:'shoes',label:'运动鞋',warmth:1.21,bulk:1.05,breathability:0.68,coverage:0.94,role:'shoes'},
  {id:'leather_shoes',category:'shoes',label:'皮鞋',warmth:1.29,bulk:1.12,breathability:0.41,coverage:0.98,role:'shoes'},
  {id:'boots',category:'shoes',label:'短靴 / 马丁靴',warmth:1.54,bulk:1.34,breathability:0.38,coverage:1,role:'shoes'},
  {id:'winter_boots',category:'shoes',label:'保暖靴',warmth:2.13,bulk:1.63,breathability:0.33,coverage:1,role:'shoes'},
  {id:'rain_boots',category:'shoes',label:'雨靴',warmth:1.15,bulk:1.37,breathability:0.23,coverage:1,role:'shoes'},
  {id:'scarf',category:'accessory',label:'围巾',warmth:0,bulk:0.50,breathability:0.5,coverage:0},
  {id:'hat',category:'accessory',label:'帽子',warmth:0,bulk:0.40,breathability:0.5,coverage:0},
  {id:'gloves',category:'accessory',label:'手套',warmth:0,bulk:0.35,breathability:0.5,coverage:0},
  {id:'socks',category:'accessory',label:'袜子',warmth:0,bulk:0.20,breathability:0.5,coverage:0},
  {id:'umbrella',category:'accessory',label:'雨伞',warmth:0,bulk:0.60,breathability:0.5,coverage:0}
];
export const GARMENT_LININGS: GarmentLining[] = [
  {id:'none',label:'无加绒 / 普通内里',warmthBonus:0,bulkBonus:0,breathabilityPenalty:0},
  {id:'light',label:'薄内衬',warmthBonus:0.22,bulkBonus:0.16,breathabilityPenalty:0.04},
  {id:'fleece',label:'加绒 / 抓绒内里',warmthBonus:0.74,bulkBonus:0.37,breathabilityPenalty:0.12},
  {id:'quilted',label:'夹棉内里',warmthBonus:0.98,bulkBonus:0.55,breathabilityPenalty:0.15}
];
export function findGarmentSubtype(id:string|undefined,category:string):GarmentSubtype|undefined {
  if(!id) return undefined;
  return GARMENT_SUBTYPES.find((x:GarmentSubtype)=>x.id===id&&x.category===category);
}
export function garmentSubtypeLabel(id:string|undefined,category:string):string {
  const t=findGarmentSubtype(id,category);
  return t?t.label:'未细分';
}
export function estimateGarmentDefaults(category:string,subtypeId:string|undefined,
  thickness:string,liningId:string|undefined):GarmentDefaults {
  const subtype=findGarmentSubtype(subtypeId,category);
  const lining=GARMENT_LININGS.find((x:GarmentLining)=>x.id===liningId);
  const legacyWarmth=thickness==='厚款'?2.35:thickness==='薄款'?0.75:1.45;
  const legacyBulk=thickness==='厚款'?1.9:thickness==='薄款'?0.65:1.15;
  const multiplier=thickness==='厚款'?1.27:thickness==='薄款'?0.76:1;
  const bulkMultiplier=thickness==='厚款'?1.25:thickness==='薄款'?0.82:1;
  const withLining=lining??GARMENT_LININGS[0];
  const baseWarmth=subtype?subtype.warmth*multiplier:legacyWarmth;
  const baseBulk=subtype?subtype.bulk*bulkMultiplier:legacyBulk;
  const breathability=subtype?subtype.breathability:0.5;
  return {warmth:Math.max(0,baseWarmth+withLining.warmthBonus),
    bulk:Math.max(0,baseBulk+withLining.bulkBonus),
    breathability:Math.max(0.05,breathability-withLining.breathabilityPenalty),
    coverage:subtype?.coverage,role:subtype?.role,innerCapacity:subtype?.innerCapacity};
}
