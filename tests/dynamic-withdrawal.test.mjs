import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url));
const html = read('index.html').toString('utf8');
const worker = read('sw.js').toString('utf8');
const offline = JSON.parse(read('offline-assets.json').toString('utf8'));
const assets = ['favicon.svg', 'index.html', 'manifest.webmanifest', 'offline-client.js'];

test('every simulation input and currency selector has an associated label', () => {
  for (const id of ['currency','port','wr','years','ret','vol','inf','ess','thr','cut','floor','ceil','trials']) {
    assert.match(html, new RegExp('<label for="' + id + '">'));
    assert.match(html, new RegExp('(?:<input|<select)\\b[^>]*\\bid="' + id + '"'));
  }
});

test('chart has a descriptive text equivalent updated from simulated percentile outputs', () => {
  assert.match(html, /<h2 id="fanChartHeading">/);
  assert.match(html, /<canvas id="fanChart"[^>]*role="img"[^>]*aria-labelledby="fanChartHeading"[^>]*aria-describedby="fanChartSummary"/);
  assert.match(html, /<p id="fanChartSummary"[^>]*aria-live="polite"/);
  assert.ok(html.includes("fanChartSummary').textContent = 'After '"));
  for (const token of ['dyn.medianEnd', 'fix.medianEnd', 'dyn.p10[p.years]', 'dyn.p90[p.years]', 'fix.p10[p.years]', 'fix.p90[p.years]']) assert.ok(html.includes(token));
});

test('keyboard focus and narrow layout are defined; reduced-motion spinner is supported', () => {
  assert.ok(html.includes(':focus-visible { outline: 3px solid var(--text)'));
  assert.ok(html.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(html.includes('@media (max-width: 430px)'));
  assert.match(html, /class="sr-only" aria-live="polite"/);
});

test('keyboard users can bypass controls and focus the results landmark', () => {
  assert.ok(html.includes('<a class="skip-link" href="#results">Skip to simulation results</a>'));
  assert.ok(html.includes('<main class="results" id="results" tabindex="-1">'));
  assert.ok(html.includes('.skip-link:focus { top: 10px; }'));
  assert.ok(html.includes('main:focus { outline: 3px solid var(--accent)'));
});
test('preserve simulation controls, outcomes, algorithms, and existing routes', () => {
  for (const name of ['simulateOne','runStrategy','drawFan','run','renderTable','buildCandidates','suggest','applyPlan']) assert.ok(html.includes('function ' + name + '('));
  assert.match(html, /<main class="results" id="results" tabindex="-1">/);
  assert.match(html, /id="runBtn"/);
  assert.match(html, /id="suggestBtn"/);
  assert.match(html, /id="pathTable"/);
  assert.match(html, /<link rel="manifest" href="manifest.webmanifest">/);
});

test('generated service worker and offline manifest equal the public asset digest', () => {
  const h = createHash('sha256');
  let bytes = 0;
  for (const path of assets) { const contents = read(path); h.update(path, 'utf8'); h.update(contents); bytes += contents.byteLength; }
  assert.equal(h.digest('hex').slice(0,20), offline.version);
  assert.equal(offline.bytes, bytes);
  assert.equal(offline.files, assets.length);
  assert.equal(offline.pages, 1);
  const first = worker.split(String.fromCharCode(10))[0].replace(/^const CONFIG = /,'').replace(/;$/,'');
  const conf = JSON.parse(first);
  assert.equal(conf.version, offline.version);
  assert.deepEqual(conf.assets, assets);
  assert.deepEqual(conf.pages, ['index.html']);
  assert.equal(conf.spa, false);
});

test('inline simulation JavaScript parses', () => {
  const scriptStart = html.indexOf('<script>');
  const scriptEnd = html.indexOf('</script>', scriptStart);
  assert.ok(scriptStart >= 0 && scriptEnd > scriptStart, 'Expected inline simulation logic');
  const inline = html.slice(scriptStart + 8, scriptEnd);
  assert.doesNotThrow(() => new Function(inline));
});

test('lower-decile sample follows ending-balance percentile even when an extreme crash exists', () => {
  const engine = html.match(/function simulateOne\(p, dynamic, capture\)\{[\s\S]*?\/\/ slim run \(metrics only\) for the optimizer/);
  assert.ok(engine, 'expected simulation and percentile functions');
  let draw = 0;
  const makeEngine = new Function('gauss', 'clamp', engine[0] + '\nreturn {runStrategy};');
  const { runStrategy } = makeEngine(
    () => { const i = draw++; return i === 0 ? -0.5 : i * 0.005; },
    (x, lo, hi) => Math.max(lo, Math.min(hi, x))
  );
  const p = { start: 100, baseWithdraw: 0, years: 1, mean: 0, vol: 1, inf: 0,
    thr: 0.15, cut: 0.1, essShare: 0.6, floorPct: 0.85, ceilPct: 1.1, trials: 100 };
  const result = runStrategy(p, true);
  assert.equal(draw, 100);
  assert.ok(result.sample.path[0].balEnd > 100, 'should not select the absolute worst crash');
  assert.ok(Math.abs(result.sample.path[0].balEnd - result.p10End) < 2, 'sample should be near lower decile');
});

test('stale simulation outputs are announced and recommendations are hidden after input changes', () => {
  assert.match(html, /id="resultsStatus" role="status" aria-live="polite"/);
  assert.match(html, /Inputs changed\. Run Simulation to update the results\./);
  assert.match(html, /Simulation refreshed for /);
  assert.match(html, /suggestPanel'\)\.classList\.remove\('show'\)/);
});

test('resize keeps the last simulated horizon even when slider inputs are stale', () => {
  const runMatch = html.match(/let lastFix=null, lastDyn=null, lastRunYears=null;[\s\S]*?(?=\nfunction renderCards\()/);
  assert.ok(runMatch, 'simulation cache and run handler exist');
  const resizeMatch = html.split('\n').find(line => line.includes("window.addEventListener('resize'"));
  assert.ok(resizeMatch, 'resize handler exists');
  const values = { years: { value: '30' }, trials: { value: '500' } };
  for (const name of ['wr','ess','thr','cut','floor','ceil']) values[name] = { value: '1' };
  for (const name of ['resultsStatus','fanChartSummary']) values[name] = { textContent: '' };
  const drawings = [];
  const stub = { medianEnd: 100, p10: Array(51).fill(10), p90: Array(51).fill(200) };
  const evaluate = new Function('$', 'paramsFor', 'runStrategy', 'renderCards', 'drawFan', 'fmtAbbr', 'renderTable', 'window', 
    runMatch[0] + '\n' + resizeMatch + '\nreturn run;');
  const events = {};
  const run = evaluate(id => values[id], (_strategy, trials) => ({ years: +values.years.value, trials }),
    () => stub, () => {}, (_fix, _dyn, params) => drawings.push(params.years),
    n => String(n), () => {}, { addEventListener: (name, callback) => { events[name] = callback; } });
  run();
  assert.equal(drawings.at(-1), 30);
  values.years.value = '42';
  events.resize();
  assert.equal(drawings.at(-1), 30, 'resizing must not stretch 30-year result to unsimulated 42 years');
  assert.match(values.fanChartSummary.textContent, /After 30 years/);
  run();
  events.resize();
  assert.equal(drawings.at(-1), 42, 'resizing after rerun must use the newly simulated horizon');
});

test('suggestion failures reset the button, announce recovery, hide stale plans and allow retry', () => {
  const match = html.match(/function suggest\(\)\{[\s\S]*?(?=\nfunction renderPlans\()/);
  assert.ok(match);
  const button = {disabled:false, innerHTML:'Suggest'};
  const status = {textContent:''};
  let visible = true, queued, fail = true, rendered = 0;
  const panel = {classList:{remove:()=>{visible=false;}, add:()=>{visible=true;}},scrollIntoView:()=>{}};
  const suggest = new Function('$','setTimeout','buildCandidates','evalStrategy','paramsFor','GOALS','renderPlans',match[0]+'\nreturn suggest;')(
    id=>({suggestBtn:button,suggestStatus:status,suggestPanel:panel})[id],
    fn=>{queued=fn;},()=>{if(fail)throw new Error('synthetic failure');return [{wr:1,ess:1,cut:1,floor:1,ceil:1}];},
    ()=>({}),()=>({}),[{pick:xs=>xs[0]}],()=>{rendered++;});
  suggest(); assert.equal(button.disabled,true); assert.equal(visible,false); assert.match(status.textContent,/Analyzing/);
  queued(); assert.equal(button.disabled,false); assert.equal(visible,false); assert.match(status.textContent,/Please try again/); assert.equal(rendered,0);
  fail=false; suggest(); queued(); assert.equal(button.disabled,false); assert.equal(visible,true); assert.match(status.textContent,/ready/); assert.equal(rendered,1);
});
