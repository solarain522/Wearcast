// Guard the UI boundaries and narrow-screen layout introduced in UI Stage 5.
// These are source contracts; device compilation and visual inspection are still required.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../entry/src/main/ets/' + path, import.meta.url), 'utf8');

test('three tab screens have independent presentation components', () => {
  const index = read('pages/Index.ets');
  for (const [name, file] of [
    ['TodayOverview', 'components/today/TodayOverview.ets'],
    ['ScheduleOverview', 'components/schedule/ScheduleOverview.ets'],
    ['ProfileOverview', 'components/profile/ProfileOverview.ets']
  ]) {
    assert.match(index, new RegExp(name + '\\(\\{'));
    assert.match(read(file), /@Component\s+export struct/);
  }
  assert.doesNotMatch(index, /private today\(\)/);
  assert.doesNotMatch(index, /private schedule\(\)/);
  assert.doesNotMatch(index, /private profile\(\)/);
});

test('secondary screens use a Navigation route stack and guard dirty edits', () => {
  const index = read('pages/Index.ets');
  assert.match(index, /navStack:NavPathStack=new NavPathStack\(\)/);
  assert.match(index, /Navigation\(this\.navStack\)/);
  // HarmonyOS ArkTS forbids explicit `unknown` in Builder signatures (10605008).
  assert.match(index, /private destination\(name:string,_param:Object\)/);
  assert.doesNotMatch(index, /\b(?:any|unknown)\b\s*(?:[),;=]|$)/m);
  for (const route of ['weather', 'editor', 'region']) {
    assert.match(index, new RegExp("name==='" + route + "'"));
    assert.match(index, new RegExp("pushPath\\(\\{name:'" + route + "'\\}\\)"));
  }
  assert.match(index, /onBackPressed\(\(\)=>\{this\.requestCloseEditor\(\);return true;\}\)/);
  assert.match(index, /if\(this\.editorDirty&&!this\.discardPending\)/);
  assert.match(index, /if\(!await this\.persist\(s\)\)\{this\.editorError=/);
  assert.match(index, /this\.editorOpen=false;this\.popDestination\('editor'\)/);
});

test('small-screen outfit and weather layouts do not force four or seven microscopic columns', () => {
  const today = read('components/today/TodayOverview.ets');
  const hero = read('components/today/WeatherHero.ets');
  const dashboard = read('components/weather/WeatherDashboard.ets');
  assert.match(today, /width>=460\?'1fr 1fr 1fr 1fr':'1fr 1fr'/);
  assert.match(today, /columnsTemplate\(this\.outfitGridColumns\)/);
  assert.match(hero, /Column\(\{space:6\}\) \{/);
  assert.match(dashboard, /ScrollDirection\.Horizontal/);
  assert.match(dashboard, /width\(94\)\.height\(100\)/);
  assert.doesNotMatch(dashboard, /columnsTemplate\('1fr 1fr 1fr 1fr 1fr 1fr 1fr'\)/);
});
