import { V2ThermalRecord } from './personalization-v2';

export interface FieldAuditSummary {
  total: number;
  comparable: number;
  skipped: number;
  strongDisagreements: number;
  comfortableReports: number;
  predictedHighReports: number;
  /** Only a descriptive fraction of the *selected* diary records; not a measured recommendation accuracy. */
  disagreementRate: number | null;
  limitations: string[];
}
/** Evaluates explicitly confirmed *actually worn* records with saved prediction.
 * No automatic upload, no PMV/PPD claims, no inferred temperature direction.
 */
export function auditSavedThermalFeedback(records: V2ThermalRecord[]): FieldAuditSummary {
  let comparable = 0, skipped = 0, strongDisagreements = 0;
  let comfortableReports = 0, predictedHighReports = 0;
  const threshold = 2.5; // Engineering review flag, not calibrated risk.
  for (const item of records) {
    if (!item || !Array.isArray(item.wornIds) || item.wornIds.length === 0 ||
      item.predictedDiscomfort === undefined || !Number.isFinite(item.predictedDiscomfort) ||
      item.predictedDiscomfort < 0 || !['tooCold', 'slightlyCold', 'comfortable', 'slightlyHot', 'tooHot'].includes(item.sensation)) {
      skipped++; continue;
    }
    comparable++;
    const predictedHigh = item.predictedDiscomfort >= threshold;
    if (item.sensation === 'comfortable') comfortableReports++;
    if (predictedHigh) predictedHighReports++;
    const reportedVeryUncomfortable = item.sensation === 'tooCold' || item.sensation === 'tooHot';
    if ((predictedHigh && item.sensation === 'comfortable') ||
      (!predictedHigh && reportedVeryUncomfortable)) strongDisagreements++;
  }
  return { total: records.length, comparable, skipped, strongDisagreements,
    comfortableReports, predictedHighReports,
    disagreementRate: comparable > 0 ? Math.round(strongDisagreements / comparable * 1000) / 1000 : null,
    limitations: [
      '仅基于明确确认穿着、保存预测分数的反馈；不代表所有使用者或所有天气',
      '2.5 是工程人工复核阈值，不是经过标定的舒适度界限',
      '没有独立人体试验数据，不能据此宣称算法预测准确率或临床有效性'
    ]};
}
