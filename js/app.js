// App shell: loads data, routes by URL hash, renders a view into #main, bottom tabs.

import { state, load, save, loadBundle, invalidate } from './store.js';
import { esc, toast } from './util.js';
import * as month from './views/month.js';
import * as year from './views/year.js';
import * as loans from './views/loans.js';
import * as spend from './views/spend.js';
import * as assets from './views/assets.js';
import * as guide from './views/guide.js';
import * as settings from './views/settings.js';
import * as edit from './views/edit.js';
import * as welcome from './views/welcome.js';
import { demoPlan, demoTx } from './demo.js';

export const VERSION = '1.5.1';

const TABS = [
  ['month', '이번 달'], ['year', '1년 계획'], ['loans', '대출'], ['spend', '지출'], ['more', '더보기'],
];
const VIEWS = { month, year, loans, spend, assets, guide, settings, edit, more: settings, welcome };

function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, ...rest] = h.split('/');
  return { name: name || 'month', args: rest.map(decodeURIComponent) };
}

export function go(path) { location.hash = '#/' + path; }

const main = () => document.getElementById('main');

export async function render() {
  const r = route();
  let name = r.name;
  if (!state.plan && !['settings', 'more', 'guide', 'edit'].includes(name)) name = 'welcome';
  const view = VIEWS[name] || month;
  const ctx = { args: r.args, route: name, rerender: render, save: async (keys) => { await save(keys); invalidate(); await render(); } };
  try {
    main().innerHTML = (state.demo ? '<div class="demo-bar">예시 데이터를 보고 있어요. 더보기 > 가져오기에서 내 파일을 불러올 수 있어요.</div>' : '') + view.render(ctx);
    view.bind?.(main(), ctx);
  } catch (e) {
    console.error(e);
    main().innerHTML = `<div class="box warn"><b>화면을 그리지 못했어요</b><br>${esc(e.message)}</div>`;
  }
  const tab = ['assets', 'guide', 'settings', 'edit', 'more'].includes(name) ? 'more' : name;
  document.getElementById('tabs').innerHTML = TABS.map(([id, label]) => `<a href="#/${id}" class="${tab === id ? 'on' : ''}">${label}</a>`).join('');
  document.title = state.plan?.name || '우리집 돈 계획';
}

export async function startDemo() {
  await loadBundle({ kind: 'money-plan-data', plan: demoPlan(), tx: demoTx(), checks: {}, snapshot: null, imports: [] }, { demo: true });
  toast('예시 데이터를 불러왔어요');
  go('month');
  await render();
}

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

(async () => {
  await load();
  await render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
