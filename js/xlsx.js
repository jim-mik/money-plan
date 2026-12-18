// Minimal .xlsx reader, enough for bank and aggregator exports: unzips with the browser's
// DecompressionStream (also in Node 18+), reads shared strings, inline strings, numbers and booleans,
// and turns date-formatted numbers into 'YYYY-MM-DD' / 'HH:MM:SS' strings. No formulas, no styles beyond dates.

const td = new TextDecoder('utf-8');

function u16(b, o) { return b[o] | (b[o + 1] << 8); }
function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Returns Map(name -> async () => Uint8Array)
export function unzip(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
    if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('엑셀(xlsx) 파일이 아닙니다');
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const files = new Map();
  for (let k = 0; k < count; k++) {
    if (u32(b, p) !== 0x02014b50) throw new Error('압축 목록을 읽지 못했습니다');
    const method = u16(b, p + 10);
    const csize = u32(b, p + 20);
    const nlen = u16(b, p + 28), xlen = u16(b, p + 30), clen = u16(b, p + 32);
    const lho = u32(b, p + 42);
    const name = td.decode(b.subarray(p + 46, p + 46 + nlen));
    files.set(name, async () => {
      const start = lho + 30 + u16(b, lho + 26) + u16(b, lho + 28);
      const data = b.subarray(start, start + csize);
      if (method === 0) return data;
      if (method === 8) return inflateRaw(data);
      throw new Error(`지원하지 않는 압축 방식 (${method})`);
    });
    p += 46 + nlen + xlen + clen;
  }
  return files;
}

export function unescapeXml(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e];
  });
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? unescapeXml(m[1]) : null;
}

// Text of all <t> inside a fragment, skipping phonetic runs (<rPh>).
function textOf(frag) {
  const clean = frag.replace(/<(\w+:)?rPh\b[\s\S]*?<\/(\w+:)?rPh>/g, '');
  let out = '';
  for (const m of clean.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)) out += m[1];
  return unescapeXml(out);
}

const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
function isDateFormat(code) {
  const c = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  return /[ymdhs]/i.test(c) && !/^[#0.,%\s]*$/.test(c);
}

function serialToStr(v, code) {
  const ms = Math.round(v * 86400000);
  const d = new Date(Date.UTC(1899, 11, 30) + ms);
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  const hasTime = /h|s/i.test(code || '');
  if (v < 1 && hasTime) return time;
  if (hasTime && v % 1 !== 0) return `${date} ${time}`;
  return date;
}

function colIndex(ref) {
  const m = ref.match(/^([A-Z]+)/);
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// -> { sheets: [{ name, rows: [[value, ...], ...] }] }; row i is spreadsheet row i+1 (empty rows kept as []).
export async function readXlsx(buf) {
  const files = unzip(buf);
  const read = async (n) => (files.has(n) ? td.decode(await files.get(n)()) : null);

  const wb = await read('xl/workbook.xml');
  if (!wb) throw new Error('엑셀 통합 문서가 없습니다');
  const rels = (await read('xl/_rels/workbook.xml.rels')) || '';
  const relMap = {};
  for (const m of rels.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) relMap[attr(m[0], 'Id')] = attr(m[0], 'Target');

  const shared = [];
  const sst = await read('xl/sharedStrings.xml');
  if (sst) for (const m of sst.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g)) shared.push(textOf(m[1]));

  // style index -> date format code (or null)
  const styleDate = [];
  const styles = await read('xl/styles.xml');
  if (styles) {
    const fmts = {};
    for (const m of styles.matchAll(/<(?:\w+:)?numFmt\b[^>]*>/g)) fmts[attr(m[0], 'numFmtId')] = attr(m[0], 'formatCode');
    const xfs = styles.match(/<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/);
    if (xfs) {
      for (const m of xfs[1].matchAll(/<(?:\w+:)?xf\b[^>]*>/g)) {
        const id = Number(attr(m[0], 'numFmtId') || 0);
        const code = fmts[id];
        if (code != null) styleDate.push(isDateFormat(code) ? code : null);
        else styleDate.push(DATE_IDS.has(id) ? (id >= 18 && id <= 21) || id >= 45 ? 'h:mm:ss' : 'yyyy-mm-dd' : null);
      }
    }
  }

  const sheets = [];
  for (const m of wb.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)) {
    const name = attr(m[0], 'name');
    const rid = attr(m[0], 'r:id');
    let target = relMap[rid] || '';
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    const xml = await read(target);
    const rows = [];
    if (xml) {
      for (const r of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
        const rn = Number(attr(r[0].slice(0, r[0].indexOf('>') + 1), 'r')) || rows.length + 1;
        const row = [];
        for (const c of (r[2] || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
          const head = '<c' + c[1] + '>';
          const ref = attr(head, 'r');
          const t = attr(head, 't');
          const s = Number(attr(head, 's') || 0);
          const body = c[2] || '';
          const vm = body.match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/);
          let v = null;
          if (t === 's') v = vm ? shared[Number(vm[1])] ?? '' : '';
          else if (t === 'inlineStr') v = textOf(body);
          else if (t === 'str' || t === 'e') v = vm ? unescapeXml(vm[1]) : '';
          else if (t === 'b') v = vm ? vm[1] === '1' : null;
          else if (t === 'd') v = vm ? vm[1].slice(0, 10) : null;
          else if (vm) {
            const num = Number(vm[1]);
            v = styleDate[s] ? serialToStr(num, styleDate[s]) : num;
          }
          const ci = ref ? colIndex(ref) : row.length;
          row[ci] = v;
        }
        rows[rn - 1] = row;
      }
    }
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    sheets.push({ name, rows });
  }
  return { sheets };
}
