// 더보기 / 설정: links to the other pages, data import and export, plan editing, app info.

import { state, importBanksalad, importLedger, loadBundle, bundle, wipe, save, invalidate } from '../store.js';
import { esc, money, toast, todayStr } from '../util.js';
import { parseBanksalad } from '../banksalad.js';
import { readXlsx } from '../xlsx.js';
import { ledgerSheet, parseLedgerRows } from '../ledger.js';
import { encryptJSON, decryptJSON, isEncrypted } from '../crypt.js';
import { starterPlan } from '../starter.js';
import { sparseMonths } from '../tx.js';
import { SECTIONS } from './edit.js';
import { go, render as rerenderApp, startDemo, VERSION } from '../app.js';
import { persist } from '../db.js';

export async function importFile(file, ctx) {
  if (!file) return;
  try {
    const buf = new Uint8Array(await file.arrayBuffer());
    const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
    if (state.demo) await wipe();
    if (isZip) {
      const sheet = ledgerSheet(await readXlsx(buf));
      if (sheet) {
        const parsed = parseLedgerRows(sheet.rows, { today: todayStr() });
        if (!state.plan) {
          // a first plan from the book's last twelve months
          const to = parsed.range[1];
          const from = `${Number(to.slice(0, 4)) - 1}${to.slice(4)}`;
          state.plan = starterPlan(parsed.tx.filter((t) => t.d > from), null, [from, to]);
          await save(['plan']);
        }
        await importLedger(parsed, file.name);
        toast(`편한가계부 ${parsed.tx.length.toLocaleString()}건 (${parsed.range ? parsed.range.join(' ~ ') : ''}) 가져옴${parsed.future ? `, 날짜가 오늘 뒤인 ${parsed.future}건 뺌` : ''}`);
      } else {
        const parsed = await parseBanksalad(buf, file.name);
        const spanMonths = sparseMonths(parsed.tx);
        if (spanMonths && !confirm(`이 파일은 거래가 ${parsed.tx.length}건뿐이다 (${spanMonths}개월). 그 시기에 뱅크샐러드에 연결된 계좌가 적었던 것으로 보이며, 가져오면 월 평균이 낮아진다. 그래도 가져올까?`)) return;
        if (!state.plan) {
          state.plan = starterPlan(parsed.tx, parsed.snapshot, parsed.range);
          await save(['plan']);
        }
        await importBanksalad(parsed, file.name);
        toast(`뱅크샐러드 ${parsed.tx.length}건 (${parsed.range ? parsed.range.join(' ~ ') : ''}) 가져옴`);
      }
    } else {
      let obj = JSON.parse(new TextDecoder().decode(buf));
      if (isEncrypted(obj)) {
        const pass = prompt('이 파일의 암호');
        if (!pass) return;
        obj = await decryptJSON(obj, pass);
      }
      await loadBundle(obj);
      toast('계획 파일을 가져왔다');
    }
    persist();
    invalidate();
    go('month');
    await rerenderApp();
  } catch (e) {
    console.error(e);
    alert('가져오지 못했다: ' + e.message);
  }
}

async function deliver(text, name) {
  const file = new File([text], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function render() {
  const p = state.plan;
  const imp = state.imports || [];
  const range = imp.length ? `${imp.map((i) => i.from).sort()[0]} ~ ${imp.map((i) => i.to).sort().pop()}` : '';
  let h = '<h1>더보기</h1><div class="list">';
  h += '<a class="row link" href="#/assets"><span>자산과 목표</span><span>&gt;</span></a>';
  h += '<a class="row link" href="#/guide"><span>안내 (규칙, 세금, 보험, 만일의 경우)</span><span>&gt;</span></a>';
  h += '</div>';

  h += `<h2>데이터</h2><div class="list">
    <label class="row link"><span>가져오기<br><small>뱅크샐러드 또는 편한가계부 엑셀 (.xlsx), 계획 파일 (.json)</small></span><span>&gt;</span><input type="file" id="imp" accept=".json,.mpe,.xlsx,application/json" hidden></label>
    <button class="row link" data-act="export-enc"><span>암호 걸어 내보내기<br><small>다른 휴대폰으로 보낼 때. 받는 쪽은 가져오기에서 같은 암호를 넣는다</small></span><span>&gt;</span></button>
    <button class="row link" data-act="export-plain"><span>암호 없이 내보내기<br><small>이 휴대폰 백업용, 남에게 보내지 않는다</small></span><span>&gt;</span></button>
  </div>`;
  if (imp.length) h += `<div class="info">뱅크샐러드 거래 ${state.tx.length.toLocaleString()}건, ${esc(range)}. 한 번에 1년씩 받을 수 있고, 기간을 바꿔 여러 번 받아 가져오면 겹치는 기간은 새 파일로 바뀐다.</div>`;
  const li = state.ledgerInfo;
  if (li) h += `<div class="info">편한가계부 ${li.rows.toLocaleString()}건, ${esc(li.from || '')} ~ ${esc(li.to || '')}. 새로 가져오면 통째로 바뀐다.</div>`;

  if (p) {
    h += '<h2>계획 고치기</h2><div class="list">';
    for (const [id, s] of Object.entries(SECTIONS)) h += `<a class="row link" href="#/edit/${id}"><span>${esc(s.title)}${s.hint ? `<br><small>${esc(s.hint)}</small>` : ''}</span><span>&gt;</span></a>`;
    h += '</div>';
  }
  h += `<h2>정보</h2><div class="info">버전 ${VERSION}. 모든 데이터는 이 휴대폰의 브라우저 저장소에만 있다. 앱을 지우거나 브라우저 데이터를 지우면 사라지므로 가끔 내보내기로 백업한다.${p?.updated ? ` 마지막 수정 ${esc(p.updated.slice(0, 10))}.` : ''}</div>
    <div class="list"><button class="row link" data-act="demo"><span>예시 데이터 보기<br><small>지금 데이터는 지워진다</small></span><span>&gt;</span></button>
    <button class="row link danger" data-act="wipe"><span>이 휴대폰의 데이터 모두 지우기</span><span>&gt;</span></button></div>`;
  return h;
}

export function bind(root, ctx) {
  root.querySelector('#imp')?.addEventListener('change', (e) => importFile(e.target.files[0], ctx));
  const stamp = todayStr().replace(/-/g, '');
  root.querySelector('[data-act="export-enc"]')?.addEventListener('click', async () => {
    const a = prompt('암호 (8자 이상). 받는 사람에게는 파일과 다른 방법으로 알려 준다');
    if (!a) return;
    if (a.length < 8) { alert('8자 이상으로 정한다'); return; }
    if (prompt('암호 한 번 더') !== a) { alert('두 암호가 다르다'); return; }
    const text = await encryptJSON(bundle(), a);
    await deliver(text, `우리집돈계획_${stamp}_암호.json`);
  });
  root.querySelector('[data-act="export-plain"]')?.addEventListener('click', async () => {
    if (!confirm('암호 없는 파일에는 대출, 급여, 거래 내역이 그대로 들어 있다. 이 휴대폰 백업용으로만 쓴다. 계속할까?')) return;
    await deliver(JSON.stringify(bundle()), `우리집돈계획_${stamp}.json`);
  });
  root.querySelector('[data-act="demo"]')?.addEventListener('click', async () => {
    if (state.plan && !state.demo && !confirm('지금 데이터를 지우고 예시를 연다. 먼저 내보내기로 백업했나?')) return;
    await wipe();
    await startDemo();
  });
  root.querySelector('[data-act="wipe"]')?.addEventListener('click', async () => {
    if (!confirm('이 휴대폰의 계획과 거래 내역을 모두 지운다. 되돌릴 수 없다.')) return;
    await wipe();
    go('month');
    await rerenderApp();
  });
}
