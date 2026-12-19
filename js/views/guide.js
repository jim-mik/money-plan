// 안내: the family's own guide pages (rules, tax, insurance ...) that come inside the plan file.

import { state } from '../store.js';
import { esc } from '../util.js';
import { render as md } from '../md.js';

export function render({ args }) {
  const pages = state.plan?.pages || [];
  if (!pages.length) return '<h1>안내</h1><div class="info">계획 파일에 안내 페이지가 없어요.</div>';
  const id = args[0];
  const page = pages.find((p) => p.id === id);
  if (page) {
    const i = pages.indexOf(page);
    const prev = pages[i - 1], next = pages[i + 1];
    return `<div class="crumb"><a href="#/guide">안내</a></div><article class="page">${md(page.md)}</article>
      <div class="pn">${prev ? `<a href="#/guide/${esc(prev.id)}">&lt; ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a href="#/guide/${esc(next.id)}">${esc(next.title)} &gt;</a>` : ''}</div>`;
  }
  const groups = new Map();
  for (const p of pages) {
    const g = p.group || '안내';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(p);
  }
  let h = '<h1>안내</h1>';
  for (const [g, ps] of groups) {
    h += `<h2>${esc(g)}</h2><div class="list">` + ps.map((p) => `<a class="row link" href="#/guide/${esc(p.id)}"><span>${esc(p.title)}</span><span>&gt;</span></a>`).join('') + '</div>';
  }
  return h;
}
