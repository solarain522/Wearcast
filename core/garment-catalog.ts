import {LayerRole} from './layered-types';

// Heuristic thresholds for distinguishing short/open cuts, not insulation ratings.
export const LONG_LIMB_COVERAGE=0.7;
export const CLOSED_SHOE_COVERAGE=0.6;

// Baselines are relative heuristics for outfit planning, not measured clo or
// certified product properties. Names and photos never prove rain/wind protection.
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
  group?: string;
  legacy?: boolean;
}
export interface GarmentSubtypeGroup {
  id: string;
  label: string;
  items: GarmentSubtype[];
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
  // TOP — base layers and everyday tops
  {id:'tank',category:'top',label:'背心',warmth:0.60,bulk:0.40,breathability:0.87,coverage:0.00,role:'base',group:'背心与贴身层'},
  {id:'thermal_top',category:'top',label:'保暖内衣上衣',warmth:1.62,bulk:0.62,breathability:0.63,coverage:1,role:'skin',group:'背心与贴身层'},
  {id:'tshirt',category:'top',label:'短袖 T 恤',warmth:0.90,bulk:0.55,breathability:0.84,coverage:0.40,role:'base',group:'日常基础上衣'},
  {id:'long_tee',category:'top',label:'长袖 T 恤',warmth:1.12,bulk:0.68,breathability:0.78,coverage:1.00,role:'base',group:'日常基础上衣'},
  {id:'polo',category:'top',label:'Polo 衫',warmth:1.04,bulk:0.67,breathability:0.76,coverage:0.42,role:'base',group:'日常基础上衣'},
  {id:'shirt',category:'top',label:'衬衫',warmth:1.05,bulk:0.68,breathability:0.74,coverage:1.00,role:'base',group:'日常基础上衣'},
  {id:'blouse',category:'top',label:'薄款女式上衣',warmth:0.92,bulk:0.58,breathability:0.76,coverage:0.78,role:'base',group:'日常基础上衣'},
  {id:'sport_top',category:'top',label:'运动速干上衣',warmth:0.83,bulk:0.52,breathability:0.88,coverage:0.55,role:'base',group:'日常基础上衣'},
  {id:'knit_top',category:'top',label:'针织上衣',warmth:1.48,bulk:1.02,breathability:0.67,coverage:1,role:'mid',group:'针织与保暖上衣'},
  {id:'sweater',category:'top',label:'毛衣',warmth:1.87,bulk:1.30,breathability:0.65,coverage:1,role:'mid',group:'针织与保暖上衣'},
  {id:'turtleneck',category:'top',label:'高领毛衣',warmth:2.02,bulk:1.42,breathability:0.62,coverage:1,role:'mid',group:'针织与保暖上衣'},
  {id:'sweatshirt',category:'top',label:'圆领卫衣',warmth:1.76,bulk:1.22,breathability:0.60,coverage:1,role:'mid',group:'针织与保暖上衣'},
  {id:'hoodie',category:'top',label:'连帽卫衣',warmth:1.91,bulk:1.36,breathability:0.57,coverage:1,role:'mid',group:'针织与保暖上衣'},
  {id:'half_zip_top',category:'top',label:'半拉链运动上衣',warmth:1.38,bulk:0.92,breathability:0.73,coverage:1,role:'mid',group:'针织与保暖上衣'},
  {id:'fleece_top',category:'top',label:'抓绒上衣',warmth:1.95,bulk:1.16,breathability:0.55,coverage:1,role:'mid',group:'针织与保暖上衣'},

  // OUTER — shells, wind/rain layers, casual jackets and insulation
  {id:'hardshell_jacket',category:'outer',label:'硬壳冲锋衣',warmth:0.95,bulk:1.28,breathability:0.30,coverage:1,role:'shell',innerCapacity:5,group:'冲锋衣与防护外层'},
  {id:'softshell_jacket',category:'outer',label:'软壳冲锋衣',warmth:1.55,bulk:1.38,breathability:0.48,coverage:1,role:'shell',innerCapacity:4.5,group:'冲锋衣与防护外层'},
  {id:'three_in_one_jacket',category:'outer',label:'三合一冲锋衣',warmth:2.48,bulk:2.22,breathability:0.35,coverage:1,role:'shell',innerCapacity:5,group:'冲锋衣与防护外层'},
  {id:'raincoat',category:'outer',label:'雨衣 / 雨披',warmth:0.52,bulk:0.78,breathability:0.18,coverage:1,role:'shell',innerCapacity:5,group:'冲锋衣与防护外层'},
  {id:'windbreaker',category:'outer',label:'轻薄防风衣',warmth:1.00,bulk:0.93,breathability:0.36,coverage:1,role:'shell',innerCapacity:3.5,group:'冲锋衣与防护外层'},
  {id:'sun_protection_jacket',category:'outer',label:'防晒衣',warmth:0.45,bulk:0.45,breathability:0.82,coverage:1,role:'shell',innerCapacity:2.5,group:'冲锋衣与防护外层'},
  {id:'trench',category:'outer',label:'风衣',warmth:1.38,bulk:1.38,breathability:0.44,coverage:1,role:'shell',innerCapacity:3.5,group:'日常夹克与风衣'},
  {id:'light_jacket',category:'outer',label:'休闲薄夹克',warmth:1.20,bulk:1.10,breathability:0.58,coverage:1,role:'insulation',innerCapacity:2.8,group:'日常夹克与风衣'},
  {id:'denim_jacket',category:'outer',label:'牛仔外套',warmth:1.42,bulk:1.38,breathability:0.42,coverage:1,role:'insulation',innerCapacity:2.5,group:'日常夹克与风衣'},
  {id:'leather_jacket',category:'outer',label:'皮夹克 / 皮衣',warmth:1.45,bulk:1.45,breathability:0.30,coverage:1,role:'insulation',innerCapacity:2.5,group:'日常夹克与风衣'},
  {id:'suede_jacket',category:'outer',label:'麂皮 / 绒面夹克',warmth:1.55,bulk:1.48,breathability:0.42,coverage:1,role:'insulation',innerCapacity:2.5,group:'日常夹克与风衣'},
  {id:'blazer',category:'outer',label:'西装外套',warmth:1.38,bulk:1.21,breathability:0.59,coverage:1,role:'mid',innerCapacity:2.2,group:'日常夹克与风衣'},
  {id:'cardigan',category:'outer',label:'开衫外套',warmth:1.48,bulk:1.19,breathability:0.68,coverage:1,role:'mid',innerCapacity:2.2,group:'日常夹克与风衣'},
  {id:'shirt_jacket',category:'outer',label:'衬衫式外套',warmth:1.18,bulk:1.05,breathability:0.60,coverage:1,role:'mid',innerCapacity:2.0,group:'日常夹克与风衣'},
  {id:'track_jacket',category:'outer',label:'运动夹克',warmth:1.05,bulk:0.92,breathability:0.72,coverage:1,role:'insulation',innerCapacity:2.0,group:'日常夹克与风衣'},
  {id:'varsity_jacket',category:'outer',label:'棒球夹克',warmth:1.42,bulk:1.32,breathability:0.48,coverage:1,role:'insulation',innerCapacity:2.4,group:'日常夹克与风衣'},
  {id:'fleece_jacket',category:'outer',label:'抓绒外套',warmth:2.10,bulk:1.33,breathability:0.52,coverage:1,role:'insulation',innerCapacity:2.8,group:'保暖外套与马甲'},
  {id:'fleece_vest',category:'outer',label:'抓绒马甲',warmth:1.35,bulk:0.92,breathability:0.58,coverage:0.48,role:'insulation',innerCapacity:2.4,group:'保暖外套与马甲'},
  {id:'down_vest',category:'outer',label:'羽绒马甲',warmth:1.82,bulk:1.25,breathability:0.38,coverage:0.48,role:'insulation',innerCapacity:2.0,group:'保暖外套与马甲'},
  {id:'padded_vest',category:'outer',label:'棉马甲',warmth:1.68,bulk:1.32,breathability:0.36,coverage:0.48,role:'insulation',innerCapacity:2.0,group:'保暖外套与马甲'},
  {id:'light_down_jacket',category:'outer',label:'轻薄羽绒服',warmth:2.45,bulk:1.62,breathability:0.42,coverage:1,role:'insulation',innerCapacity:2.6,group:'保暖外套与马甲'},
  {id:'down_jacket',category:'outer',label:'常规羽绒服',warmth:3.16,bulk:2.20,breathability:0.40,coverage:1,role:'insulation',innerCapacity:3.2,group:'保暖外套与马甲'},
  {id:'heavy_down_jacket',category:'outer',label:'厚款 / 长款羽绒服',warmth:3.65,bulk:2.72,breathability:0.34,coverage:1,role:'insulation',innerCapacity:3.5,group:'保暖外套与马甲'},
  {id:'padded_jacket',category:'outer',label:'棉服',warmth:2.77,bulk:2.15,breathability:0.38,coverage:1,role:'insulation',innerCapacity:3.2,group:'保暖外套与马甲'},
  {id:'parka',category:'outer',label:'派克大衣',warmth:2.82,bulk:2.32,breathability:0.36,coverage:1,role:'insulation',innerCapacity:3.3,group:'保暖外套与马甲'},
  {id:'ski_jacket',category:'outer',label:'滑雪服上衣',warmth:2.55,bulk:2.05,breathability:0.35,coverage:1,role:'shell',innerCapacity:5,group:'保暖外套与马甲'},
  {id:'wool_coat',category:'outer',label:'毛呢大衣',warmth:2.63,bulk:2.12,breathability:0.47,coverage:1,role:'insulation',innerCapacity:3.0,group:'大衣与长外套'},
  {id:'cashmere_coat',category:'outer',label:'羊绒 / 羊毛大衣',warmth:2.72,bulk:2.05,breathability:0.50,coverage:1,role:'insulation',innerCapacity:3.0,group:'大衣与长外套'},
  {id:'long_coat',category:'outer',label:'长款呢大衣',warmth:2.82,bulk:2.30,breathability:0.45,coverage:1,role:'insulation',innerCapacity:3.1,group:'大衣与长外套'},
  {id:'long_down_coat',category:'outer',label:'长款羽绒大衣',warmth:3.72,bulk:2.90,breathability:0.33,coverage:1,role:'insulation',innerCapacity:3.6,group:'大衣与长外套'},
  // Kept only so previously saved wardrobe records still display their original subtype.
  {id:'rain_jacket',category:'outer',label:'雨衣 / 冲锋衣（旧分类）',warmth:1.15,bulk:1.14,breathability:0.28,coverage:1,role:'shell',innerCapacity:5,group:'旧版标签（兼容历史记录）',legacy:true},

  // BOTTOM — shorts, trousers, skirts and technical pants
  {id:'shorts',category:'bottom',label:'短裤',warmth:0.66,bulk:0.53,breathability:0.84,coverage:0.42,role:'lowerOuter',innerCapacity:0.6,group:'短裤与夏季下装'},
  {id:'bermuda',category:'bottom',label:'五分裤',warmth:0.76,bulk:0.65,breathability:0.79,coverage:0.57,role:'lowerOuter',innerCapacity:0.8,group:'短裤与夏季下装'},
  {id:'jeans',category:'bottom',label:'牛仔长裤',warmth:1.51,bulk:1.19,breathability:0.43,coverage:1,role:'lowerOuter',innerCapacity:1.6,group:'日常长裤'},
  {id:'dress_pants',category:'bottom',label:'西装裤 / 正装裤',warmth:1.08,bulk:0.93,breathability:0.66,coverage:1,role:'lowerOuter',innerCapacity:1.6,group:'日常长裤'},
  {id:'chinos',category:'bottom',label:'休闲棉质长裤',warmth:1.26,bulk:1.02,breathability:0.66,coverage:1,role:'lowerOuter',innerCapacity:2.0,group:'日常长裤'},
  {id:'linen_pants',category:'bottom',label:'亚麻长裤',warmth:0.96,bulk:0.86,breathability:0.87,coverage:1,role:'lowerOuter',innerCapacity:1.9,group:'日常长裤'},
  {id:'sweatpants',category:'bottom',label:'卫裤 / 棉运动裤',warmth:1.64,bulk:1.19,breathability:0.64,coverage:1,role:'lowerOuter',innerCapacity:2.4,group:'日常长裤'},
  {id:'joggers',category:'bottom',label:'束脚运动裤',warmth:1.47,bulk:1.12,breathability:0.67,coverage:1,role:'lowerOuter',innerCapacity:2.3,group:'日常长裤'},
  {id:'running_pants',category:'bottom',label:'轻薄运动长裤',warmth:1.04,bulk:0.79,breathability:0.83,coverage:1,role:'lowerOuter',innerCapacity:1.9,group:'日常长裤'},
  {id:'cargo',category:'bottom',label:'工装裤',warmth:1.61,bulk:1.37,breathability:0.51,coverage:1,role:'lowerOuter',innerCapacity:2.7,group:'日常长裤'},
  {id:'corduroy',category:'bottom',label:'灯芯绒长裤',warmth:1.73,bulk:1.27,breathability:0.53,coverage:1,role:'lowerOuter',innerCapacity:2.0,group:'日常长裤'},
  {id:'wide_pants',category:'bottom',label:'阔腿裤',warmth:1.10,bulk:1.08,breathability:0.78,coverage:1,role:'lowerOuter',innerCapacity:2.5,group:'日常长裤'},
  {id:'leggings',category:'bottom',label:'打底裤（外穿）',warmth:1.11,bulk:0.64,breathability:0.56,coverage:1,role:'lowerOuter',innerCapacity:0.5,group:'保暖内搭与功能裤'},
  {id:'thermal_leggings',category:'bottom',label:'秋裤 / 保暖内搭',warmth:1.39,bulk:0.58,breathability:0.58,coverage:1,role:'lowerBase',group:'保暖内搭与功能裤'},
  {id:'fleece_pants',category:'bottom',label:'抓绒长裤',warmth:2.23,bulk:1.42,breathability:0.48,coverage:1,role:'lowerOuter',innerCapacity:2.4,group:'保暖内搭与功能裤'},
  {id:'softshell_pants',category:'bottom',label:'软壳裤',warmth:1.67,bulk:1.26,breathability:0.49,coverage:1,role:'lowerOuter',innerCapacity:2.5,group:'保暖内搭与功能裤'},
  {id:'shell_pants',category:'bottom',label:'硬壳裤 / 雨裤',warmth:0.86,bulk:1.03,breathability:0.29,coverage:1,role:'lowerShell',innerCapacity:5,group:'保暖内搭与功能裤'},
  {id:'padded_pants',category:'bottom',label:'棉裤 / 滑雪保暖裤',warmth:2.72,bulk:2.00,breathability:0.36,coverage:1,role:'lowerOuter',innerCapacity:3.0,group:'保暖内搭与功能裤'},
  {id:'ski_pants',category:'bottom',label:'滑雪裤',warmth:2.48,bulk:1.95,breathability:0.34,coverage:1,role:'lowerShell',innerCapacity:5,group:'保暖内搭与功能裤'},
  {id:'short_skirt',category:'bottom',label:'短裙',warmth:0.61,bulk:0.51,breathability:0.85,coverage:0.40,role:'lowerOuter',innerCapacity:0.6,group:'裙装'},
  {id:'long_skirt',category:'bottom',label:'长裙',warmth:0.94,bulk:0.87,breathability:0.80,coverage:0.90,role:'lowerOuter',innerCapacity:1.7,group:'裙装'},
  {id:'pleated_skirt',category:'bottom',label:'百褶裙',warmth:0.88,bulk:0.82,breathability:0.78,coverage:0.78,role:'lowerOuter',innerCapacity:1.4,group:'裙装'},
  {id:'denim_skirt',category:'bottom',label:'牛仔裙',warmth:1.05,bulk:0.92,breathability:0.58,coverage:0.65,role:'lowerOuter',innerCapacity:1.0,group:'裙装'},
  {id:'culottes',category:'bottom',label:'阔腿短裤 / 裙裤',warmth:0.80,bulk:0.78,breathability:0.79,coverage:0.55,role:'lowerOuter',innerCapacity:0.9,group:'裙装'},

  // SHOES — everyday, formal, sports and weather-specific footwear
  {id:'sandals',category:'shoes',label:'凉鞋',warmth:0.62,bulk:0.70,breathability:0.90,coverage:0.33,role:'shoes',group:'凉鞋与便鞋'},
  {id:'slippers',category:'shoes',label:'拖鞋 / 凉拖',warmth:0.45,bulk:0.45,breathability:0.92,coverage:0.18,role:'shoes',group:'凉鞋与便鞋'},
  {id:'canvas_shoes',category:'shoes',label:'帆布鞋',warmth:0.93,bulk:0.90,breathability:0.75,coverage:0.90,role:'shoes',group:'休闲鞋与运动鞋'},
  {id:'sneakers',category:'shoes',label:'休闲运动鞋',warmth:1.21,bulk:1.05,breathability:0.68,coverage:0.94,role:'shoes',group:'休闲鞋与运动鞋'},
  {id:'high_top_sneakers',category:'shoes',label:'高帮运动鞋',warmth:1.32,bulk:1.15,breathability:0.61,coverage:0.98,role:'shoes',group:'休闲鞋与运动鞋'},
  {id:'running_shoes',category:'shoes',label:'跑步鞋',warmth:1.02,bulk:0.96,breathability:0.82,coverage:0.94,role:'shoes',group:'休闲鞋与运动鞋'},
  {id:'hiking_shoes',category:'shoes',label:'徒步鞋',warmth:1.42,bulk:1.24,breathability:0.52,coverage:0.98,role:'shoes',group:'运动与户外鞋'},
  {id:'trail_shoes',category:'shoes',label:'越野跑鞋',warmth:1.18,bulk:1.08,breathability:0.70,coverage:0.96,role:'shoes',group:'运动与户外鞋'},
  {id:'hiking_boots',category:'shoes',label:'登山靴',warmth:1.78,bulk:1.55,breathability:0.40,coverage:1,role:'shoes',group:'运动与户外鞋'},
  {id:'leather_shoes',category:'shoes',label:'正装皮鞋',warmth:1.29,bulk:1.12,breathability:0.41,coverage:0.98,role:'shoes',group:'通勤与正装鞋'},
  {id:'loafers',category:'shoes',label:'乐福鞋',warmth:1.10,bulk:0.98,breathability:0.48,coverage:0.88,role:'shoes',group:'通勤与正装鞋'},
  {id:'oxford_shoes',category:'shoes',label:'牛津鞋 / 德比鞋',warmth:1.30,bulk:1.12,breathability:0.40,coverage:0.98,role:'shoes',group:'通勤与正装鞋'},
  {id:'flats',category:'shoes',label:'平底鞋 / 单鞋',warmth:0.92,bulk:0.82,breathability:0.56,coverage:0.72,role:'shoes',group:'通勤与正装鞋'},
  {id:'mary_janes',category:'shoes',label:'玛丽珍鞋',warmth:0.98,bulk:0.88,breathability:0.54,coverage:0.76,role:'shoes',group:'通勤与正装鞋'},
  {id:'boots',category:'shoes',label:'短靴 / 马丁靴',warmth:1.54,bulk:1.34,breathability:0.38,coverage:1,role:'shoes',group:'靴子'},
  {id:'knee_high_boots',category:'shoes',label:'长筒靴',warmth:1.78,bulk:1.58,breathability:0.34,coverage:1,role:'shoes',group:'靴子'},
  {id:'winter_boots',category:'shoes',label:'保暖靴',warmth:2.13,bulk:1.63,breathability:0.33,coverage:1,role:'shoes',group:'靴子'},
  {id:'snow_boots',category:'shoes',label:'雪地靴',warmth:2.48,bulk:1.82,breathability:0.28,coverage:1,role:'shoes',group:'靴子'},
  {id:'rain_boots',category:'shoes',label:'雨靴',warmth:1.15,bulk:1.37,breathability:0.23,coverage:1,role:'shoes',group:'靴子'},

  // ACCESSORIES
  {id:'scarf',category:'accessory',label:'围巾',warmth:0,bulk:0.50,breathability:0.5,coverage:0,group:'头颈与手部'},
  {id:'neck_warmer',category:'accessory',label:'脖套 / 围脖',warmth:0,bulk:0.42,breathability:0.5,coverage:0,group:'头颈与手部'},
  {id:'hat',category:'accessory',label:'帽子',warmth:0,bulk:0.40,breathability:0.5,coverage:0,group:'头颈与手部'},
  {id:'cap',category:'accessory',label:'棒球帽',warmth:0,bulk:0.30,breathability:0.6,coverage:0,group:'头颈与手部'},
  {id:'beanie',category:'accessory',label:'针织帽',warmth:0,bulk:0.38,breathability:0.45,coverage:0,group:'头颈与手部'},
  {id:'earmuffs',category:'accessory',label:'耳罩',warmth:0,bulk:0.30,breathability:0.5,coverage:0,group:'头颈与手部'},
  {id:'gloves',category:'accessory',label:'手套',warmth:0,bulk:0.35,breathability:0.5,coverage:0,group:'头颈与手部'},
  {id:'socks',category:'accessory',label:'袜子',warmth:0,bulk:0.20,breathability:0.5,coverage:0,group:'袜类与随身配件'},
  {id:'umbrella',category:'accessory',label:'雨伞',warmth:0,bulk:0.60,breathability:0.5,coverage:0,group:'袜类与随身配件'}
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

/** High-confidence name aliases for common garment names. Explicit subtype
 * selections always win; ambiguous names are deliberately left unclassified. */
export function inferGarmentSubtype(category:string,name:string):string|undefined {
  const value=name.replace(/\s+/g,'').toLowerCase();
  if(category==='top') {
    // Prefer a specific garment name to its sleeve length (e.g. 长袖毛衣).
    if(/保暖内衣|保暖打底|秋衣|发热衣/.test(value)) return 'thermal_top';
    if(value.includes('高领毛衣')) return 'turtleneck';
    if(value.includes('毛衣')) return 'sweater';
    if(value.includes('连帽卫衣')) return 'hoodie';
    if(value.includes('卫衣')) return 'sweatshirt';
    if(value.includes('衬衫')) return 'shirt';
    // “厚长袖” alone could be a sweatshirt; don't downgrade it to a tee.
    if(value==='长袖'||/长袖(t恤|上衣|打底|t-shirt|tee)$/.test(value)) return 'long_tee';
    if(/短袖(t恤|上衣|打底|t-shirt|tee)?$/.test(value)) return 'tshirt';
    return undefined;
  }
  if(category!=='bottom') return undefined;
  const aliases:{id:string;terms:string[]}[]=[
    {id:'padded_pants',terms:['滑雪保暖裤','夹棉裤','羽绒裤','棉裤','paddedpants','insulatedpants']},
    {id:'thermal_leggings',terms:['保暖打底裤','保暖内搭','秋裤','thermalleggings','longjohns']},
    {id:'fleece_pants',terms:['抓绒裤','加绒裤','fleecepants']},
    {id:'softshell_pants',terms:['软壳裤','softshellpants']},
    {id:'shell_pants',terms:['硬壳裤','雨裤','rainpants','hardshellpants']},
    {id:'ski_pants',terms:['滑雪裤','skipants']},
    {id:'shorts',terms:['短裤','shorts']},
    {id:'jeans',terms:['牛仔裤','jeans']},
    {id:'corduroy',terms:['灯芯绒裤','corduroypants']},
    {id:'sweatpants',terms:['棉运动裤','卫裤','运动裤','sweatpants','joggers']},
    {id:'chinos',terms:['休闲棉质长裤','卡其裤','chinos']}
  ];
  for(const entry of aliases) {
    if(entry.terms.some(term=>value.includes(term))&&findGarmentSubtype(entry.id,category)) return entry.id;
  }
  return undefined;
}
export function garmentSubtypeLabel(id:string|undefined,category:string):string {
  const t=findGarmentSubtype(id,category);
  return t?t.label:'未细分';
}
export function garmentSubtypeGroups(category:string):GarmentSubtypeGroup[] {
  const groups:GarmentSubtypeGroup[]=[];
  for(const subtype of GARMENT_SUBTYPES.filter((x:GarmentSubtype)=>x.category===category)) {
    const label=subtype.group || '其他';
    const existing=groups.find((g:GarmentSubtypeGroup)=>g.id===label);
    if(existing) existing.items.push(subtype);
    else groups.push({id:label,label,items:[subtype]});
  }
  return groups;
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
