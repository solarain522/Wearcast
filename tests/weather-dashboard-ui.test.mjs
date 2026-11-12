// Weather UI Stage 6 source / chart-logic checks. They are not ArkUI rendering tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = (name) => readFileSync(new URL('../entry/src/main/ets/components/weather/' + name, import.meta.url), 'utf8');
const dashboard = read('WeatherDashboard.ets');
const chart = read('WeatherTrendChart.ets');

function chartLogic() {
  const start = chart.indexOf('  private primaryValue(');
  const end = chart.indexOf('  build() {', start);
  assert.ok(start > 0 && end > start);
  const source = 'export class Trend {' + chart.slice(start, end) + '}';
  const output = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS
  }}).outputText;
  const exports = {};
  Function('exports', output)(exports);
  return new exports.Trend();
}

const sample = [
  { time: '2026-11-12T00:00:00+08:00', temperatureC: 12,
    apparentTemperatureC: 10, windSpeedMs: 2, windGustMs: 5,
    precipitationProbability: 0, precipitationMm: 0 },
  { time: '2026-11-12T01:00:00+08:00', temperatureC: null,
    apparentTemperatureC: null, windSpeedMs: null, windGustMs: null,
    precipitationProbability: null, precipitationMm: null },
  { time: '2026-11-12T02:00:00+08:00', temperatureC: 19,
    apparentTemperatureC: 21, windSpeedMs: 7, windGustMs: 12,
    precipitationProbability: 0.75, precipitationMm: 2.3 }
];

test('the dashboard puts trends first, supports four modes and exact-hour inspection', () => {
  assert.match(dashboard, /WeatherTrendChart\(\{ hours: this\.hourly\(\), mode: this\.chartMode, focusIndex: this\.focusHourIndex \}\)/);
  for (const [index, text] of [[0, '综合'], [1, '体感'], [2, '降水'], [3, '风']]) {
    assert.ok(dashboard.includes(`this.modeButton(${index}, '${text}')`));
  }
  assert.match(dashboard, /Slider\(\{[\s\S]*step: 1[\s\S]*\}\)/);
  assert.match(dashboard, /Math\.round\(value\)/);
  assert.match(dashboard, /@State private detailsOpen: boolean = false/);
  assert.match(dashboard, /@State private airOpen: boolean = false/);
  assert.match(dashboard, /if \(this\.detailsOpen\)/);
  assert.match(dashboard, /if \(this\.airOpen\)/);
  assert.doesNotMatch(dashboard, /private hourlyGrid\(/);
});

test('chart explicitly distinguishes hourly precipitation amounts from probability', () => {
  const view = chartLogic();
  view.hours = sample;
  view.mode = 0;
  assert.equal(view.primaryValue(sample[0]), 12);
  assert.equal(view.primaryValue(sample[1]), null);
  assert.equal(view.secondaryValue(sample[2]), null);
  assert.equal(view.minValue(), 10);
  assert.equal(view.maxValue(view.minValue()), 21);
  view.mode = 1;
  assert.equal(view.primaryValue(sample[0]), 10);
  assert.equal(view.secondaryValue(sample[0]), 12);
  view.mode = 2;
  assert.equal(view.primaryValue(sample[0]), 0); // confirmed zero is NOT missing
  assert.equal(view.primaryValue(sample[1]), null);
  assert.equal(view.primaryValue(sample[2]), 75); // fraction to percentage for display
  assert.equal(view.minValue(), 0);
  assert.equal(view.maxValue(0), 100);
  assert.equal(view.hasPrimaryData(), true);
  view.mode = 3;
  assert.equal(view.primaryValue(sample[2]), 7);
  assert.equal(view.secondaryValue(sample[2]), 12);
  assert.equal(view.maxValue(0), 14);
});

test('the weather trend handles empty data, null gaps and responsive chart width', () => {
  assert.match(chart, /if \(v === null\) \{ drawing = false; continue; \}/);
  assert.match(chart, /if \(mm === null \|\| mm <= 0\) \{ continue; \}/);
  assert.match(chart, /\.onAreaChange\(/);
  assert.match(chart, /@Prop @Watch\('refreshChart'\)/);
  assert.match(chart, /ctx\.clearRect\(0, 0, w, h\)/);
  assert.match(chart, /ctx\.setLineDash\(\[\]\)/);
  const view = chartLogic();
  view.hours = [];
  assert.equal(view.hasPrimaryData(), false);
  for (let mode = 0; mode < 4; mode++) {
    view.mode = mode;
    const low = view.minValue();
    assert.ok(view.maxValue(low) > low);
  }
  assert.doesNotMatch(chart, /:\s*(?:any|unknown)\b/);
});

test('weather and air metrics remain opt-in, with model and clothing advice preserved', () => {
  assert.match(dashboard, /sunshineDurationSec/);
  assert.match(dashboard, /this\.airAverage\('pm25'\)/);
  assert.match(dashboard, /this\.clothingTrend\(this\.selected\(\)\)/);
  assert.match(dashboard, /防水包覆鞋，留意湿滑/);
  assert.match(dashboard, /准备雨具/);
  assert.match(dashboard, /缺少逐小时预报/);
  assert.match(dashboard, /演示数据/);
  assert.match(dashboard, /\.onClick\(\(\) => this\.onBack\(\)\)/);
  assert.doesNotMatch(dashboard, /:\s*(?:any|unknown)\b/);
});
