import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const indexPath=new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url);

test('home rain hint uses the shared ratio threshold instead of a percent literal',async()=>{
  const source=await readFile(indexPath,'utf8');
  assert.match(source,/RAIN_PROBABILITY/);
  assert.match(source,/maxRain>=RAIN_PROBABILITY/);
  assert.doesNotMatch(source,/maxRain\s*>=\s*60/);
  assert.match(source,/Math\.round\(maxRain\*100\)/);
  assert.match(source,/hint\.includes\('降雨'\)\|\|hint\.includes\('有雨'\)/);
});

test('persistence reports failure and feedback only closes after a successful write',async()=>{
  const source=await readFile(indexPath,'utf8');
  assert.match(source,/private async persist\(next:LocalState\):Promise<boolean>/);
  assert.match(source,/if\(!await this\.persist\(s\)\)return;\s*this\.feedbackOpen=false/);
  assert.match(source,/if\(!await this\.persist\(s\)\)\{this\.editorError=/);
});

test('Stage5 home exposes weather intelligence metrics and seven-day dashboard',async()=>{
  const source=await readFile(indexPath,'utf8');
  assert.match(source,/currentHumidityMetric/);
  assert.match(source,/currentGustMetric/);
  assert.match(source,/currentUvMetric/);
  assert.match(source,/WeatherDashboard/);
  assert.match(source,/readForecast/);
  assert.match(source,/environmentSignalsText/);
});

test('Stage5 weather dashboard wires air quality and sunshine without changing thermal recommendation',async()=>{
  const source=await readFile(indexPath,'utf8');
  const dashboard=await readFile(new URL('../entry/src/main/ets/components/weather/WeatherDashboard.ets',import.meta.url),'utf8');
  const demo=await readFile(new URL('../entry/src/main/ets/data/DemoWeather.ets',import.meta.url),'utf8');
  assert.match(source,/readAirQuality/);
  assert.match(source,/demoAirQuality/);
  assert.match(source,/airQuality:this\.airQuality/);
  assert.match(dashboard,/US AQI/);
  assert.match(dashboard,/PM2\.5/);
  assert.match(dashboard,/不参与保暖档位/);
  assert.match(dashboard,/sunshineDurationSec/);
  assert.match(demo,/sunshineDurationSec/);
});
