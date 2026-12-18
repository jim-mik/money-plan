// Markdown subset for the guide pages: #/##/### headings, paragraphs, "- " lists (nested by two spaces,
// "[ ]"/"[x]" boxes), tables, "> " notes, **bold**, *italic*, `code`, [text](url), [[page|text]] links,
// and two blocks: ":::cards" (label | value | note) and ":::bars" (label | number | note).

import { esc } from './util.js';

export function inline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?![\w*])/g, '$1<em>$2</em>');
  t = t.replace(/\[\[([\w-]+)\|([^\]]+)\]\]/g, '<a class="wl" href="#/guide/$1">$2</a>');
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  return t;
}

const NUM = /^[-+]?[\d,]+(\.\d+)?%?$/;

function table(rows) {
  const cells = rows.map((r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
  const head = cells[0];
  const body = cells.slice(1).filter((c) => !c.every((x) => /^:?-+:?$/.test(x)));
  let out = '<div class="tw"><table><thead><tr>' + head.map((h) => `<th>${inline(h)}</th>`).join('') + '</tr></thead><tbody>';
  for (const r of body) out += '<tr>' + r.map((c) => `<td${NUM.test(c.replace(/ /g, '')) ? ' class="n"' : ''}>${inline(c)}</td>`).join('') + '</tr>';
  return out + '</tbody></table></div>';
}

function lists(lines) {
  let out = '';
  const stack = [];
  for (const ln of lines) {
    const depth = Math.floor((ln.length - ln.trimStart().length) / 2);
    let text = ln.trim().slice(2);
    while (stack.length > depth + 1) { out += '</li></ul>'; stack.pop(); }
    if (stack.length < depth + 1) { out += '<ul>'; stack.push(depth); } else out += '</li>';
    let box = '';
    const m = text.match(/^\[( |x)\] (.*)$/);
    if (m) { box = m[1] === 'x' ? '<span class="cb done">&#10003;</span>' : '<span class="cb"></span>'; text = m[2]; }
    out += `<li>${box}${inline(text)}`;
  }
  while (stack.length) { out += '</li></ul>'; stack.pop(); }
  return out;
}

function cards(lines) {
  return '<div class="cards">' + lines.map((ln) => {
    const p = ln.split('|').map((x) => x.trim()).concat(['', '']);
    return `<div class="card"><div class="cl">${inline(p[0])}</div><div class="cv">${inline(p[1])}</div><div class="cn">${inline(p[2])}</div></div>`;
  }).join('') + '</div>';
}

function bars(lines) {
  const rows = lines.map((ln) => {
    const p = ln.split('|').map((x) => x.trim()).concat(['', '']);
    return [p[0], Number(p[1].replace(/,/g, '')) || 0, p[2]];
  });
  const top = Math.max(...rows.map((r) => Math.abs(r[1])), 1);
  return '<div class="hbars">' + rows.map(([l, v, n]) => `<div class="hb"><div class="hl">${inline(l)}</div><div class="ht"><div class="hf" style="width:${(100 * Math.abs(v) / top).toFixed(1)}%"></div></div><div class="hv">${v.toLocaleString('ko-KR')}</div><div class="hn">${inline(n)}</div></div>`).join('') + '</div>';
}

export function render(md) {
  const lines = String(md || '').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const s = lines[i].trim();
    if (!s || s.startsWith('<!--')) { i++; continue; }
    if (s.startsWith(':::')) {
      const kind = s.slice(3).trim();
      const block = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') { if (lines[i].trim()) block.push(lines[i].trim()); i++; }
      i++;
      out.push(kind === 'cards' ? cards(block) : bars(block));
    } else if (s.startsWith('#')) {
      const lvl = s.length - s.replace(/^#+/, '').length;
      out.push(`<h${lvl + 1}>${inline(s.slice(lvl).trim())}</h${lvl + 1}>`);
      i++;
    } else if (s.startsWith('|')) {
      const block = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) block.push(lines[i++]);
      out.push(table(block));
    } else if (s.startsWith('- ')) {
      const block = [];
      while (i < lines.length && lines[i].trimStart().startsWith('- ')) block.push(lines[i++]);
      out.push(lists(block));
    } else if (s.startsWith('>')) {
      const block = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) block.push(lines[i++].trim().slice(1).trim());
      out.push(`<div class="note">${block.map(inline).join('<br>')}</div>`);
    } else {
      const block = [];
      while (i < lines.length && lines[i].trim() && !/^(#|\||- |>|:::)/.test(lines[i].trim())) block.push(lines[i++].trim());
      out.push(`<p>${inline(block.join(' '))}</p>`);
    }
  }
  return out.join('\n');
}

// "# Title" first line + "<!-- group: X -->" -> { title, group, body }
export function pageMeta(md) {
  const t = String(md || '').match(/^#\s+(.+)$/m);
  const g = String(md || '').match(/<!--\s*group:\s*(.+?)\s*-->/);
  return { title: t ? t[1].trim() : '', group: g ? g[1] : '' };
}
