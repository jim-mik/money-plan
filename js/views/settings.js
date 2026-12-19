// 더보기 / 설정: links to the other pages, data import and export, plan editing, app info.

import { state, importBanksalad, importLedger, loadBundle, bundle, wipe, save, invalidate, history, planPerson } from '../store.js';
import { esc, money, toast, todayStr, choose, fmt, won2man } from '../util.js';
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
        toast(`편한가계부 ${parsed.tx.length.toLocaleString()}건을 가져왔어요${parsed.future ? ` (날짜가 오늘 뒤인 ${parsed.future}건은 뺐어요)` : ''}`);
      } else {
        const parsed = await parseBanksalad(buf, file.name);
        const spanMonths = sparseMonths(parsed.tx);
        if (spanMonths && !confirm(`이 파일에는 ${spanMonths}개월 동안 거래가 ${parsed.tx.length}건뿐이에요. 그때는 뱅크샐러드에 연결된 계좌가 적었던 것 같아요. 가져오면 한 달 평균이 실제보다 낮게 나와요. 그래도 가져올까요?`)) return;
        const people = state.plan?.people || [];
        let who = '';
        if (people.length) {
          who = await choose('누구의 뱅크샐러드 기록인가요?', people.map((p) => [p.id, p.name]));
          if (who == null) return;
        }
        if (!state.plan) {
          state.plan = starterPlan(parsed.tx, parsed.snapshot, parsed.range);
          await save(['plan']);
        }
        await importBanksalad(parsed, file.name, who);
        toast(`뱅크샐러드 ${parsed.tx.length.toLocaleString()}건을 가져왔어요`);
      }
    } else {
      let obj = JSON.parse(new TextDecoder().decode(buf));
      if (isEncrypted(obj)) {
        const pass = prompt('파일 암호를 넣어 주세요');
        if (!pass) return;
        obj = await decryptJSON(obj, pass);
      }
      await loadBundle(obj);
      toast('계획 파일을 가져왔어요');
    }
    persist();
    invalidate();
    go('month');
    await rerenderApp();
  } catch (e) {
    console.error(e);
    alert('가져오지 못했어요. ' + e.message);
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
    let h = '<h1>더보기</h1><div class="list">';
  h += '<a class="row link" href="#/assets"><span>자산과 목표</span><span>&gt;</span></a>';
  h += '<a class="row link" href="#/guide"><span>안내 <small>규칙, 세금, 보험, 만일의 경우</small></span><span>&gt;</span></a>';
  h += '</div>';

  h += `<h2>데이터</h2><div class="list">
    <label class="row link"><span>가져오기<br><small>뱅크샐러드, 편한가계부 엑셀이나 계획 파일</small></span><span>&gt;</span><input type="file" id="imp" accept=".json,.mpe,.xlsx,application/json" hidden></label>
    <button class="row link" data-act="export-enc"><span>암호 걸어 내보내기<br><small>다른 휴대폰으로 보낼 때 써요. 받는 쪽에서 같은 암호를 넣으면 열려요</small></span><span>&gt;</span></button>
    <button class="row link" data-act="export-plain"><span>암호 없이 내보내기<br><small>이 휴대폰 백업용이에요. 다른 사람에게 보내지 마세요</small></span><span>&gt;</span></button>
  </div>`;
  const hist = history();
  if (hist.rows.length) {
    const ds = hist.rows.map((r) => r.d).sort();
    const st = hist.stats;
    h += `<div class="info">거래 기록 ${hist.rows.length.toLocaleString()}건 (${esc(ds[0])} ~ ${esc(ds[ds.length - 1])})`;
    if (state.tx.length && state.ledger.length) {
      h += `<br>뱅크샐러드와 편한가계부를 하나로 합쳤어요. 겹치는 기간에 같은 거래 ${st.matched.toLocaleString()}건을 찾아 하나로 묶었고 뱅크샐러드에 안 잡히는 현금, 지역화폐 같은 기록은 편한가계부에서 가져왔어요.`;
      if (st.dropped) h += ` 편한가계부에만 있고 짝이 없는 ${st.dropped.toLocaleString()}건은 중복이나 오타로 보고 뺐어요.`;
    }
    h += '</div>';
    if (st.dropped) {
      h += `<details class="more"><summary>뺀 기록 ${st.dropped.toLocaleString()}건 보기</summary><div class="list">`;
      for (const r of st.droppedRows.slice().sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 200)) h += `<div class="row"><span><small>${esc(r.d.slice(2))}</small> ${esc(r.memo || r.c2 || r.c1)} <small>${esc(r.pay)}</small></span><b>${fmt(won2man(r.amt))}</b></div>`;
      h += '</div></details>';
    }
    const byWho = {};
    for (const i of imp) { const k = i.who || ''; const c = byWho[k] || (byWho[k] = [i.from, i.to]); if (i.from < c[0]) c[0] = i.from; if (i.to > c[1]) c[1] = i.to; }
    const name = (id) => (p?.people || []).find((x) => x.id === id)?.name || '';
    if (imp.length) h += `<div class="info">뱅크샐러드: ${Object.entries(byWho).map(([k, c]) => `${name(k) ? name(k) + ' ' : ''}${esc(c[0])} ~ ${esc(c[1])}`).join(', ')}. 다음 달에는 새로 받은 파일만 가져오면 돼요. 겹치는 날짜는 새 파일로 바뀌어요.</div>`;
    if (state.ledgerInfo) h += `<div class="info">편한가계부: ${esc(state.ledgerInfo.from || '')} ~ ${esc(state.ledgerInfo.to || '')}. 다시 가져오면 통째로 바뀌어요.</div>`;
  }

  if (p) {
    h += '<h2>계획 고치기</h2><div class="list">';
    for (const [id, s] of Object.entries(SECTIONS)) h += `<a class="row link" href="#/edit/${id}"><span>${esc(s.title)}${s.hint ? `<br><small>${esc(s.hint)}</small>` : ''}</span><span>&gt;</span></a>`;
    h += '</div>';
  }
  h += `<h2>정보</h2><div class="info">버전 ${VERSION}. 모든 데이터는 이 휴대폰 브라우저에만 저장돼요. 앱이나 브라우저 데이터를 지우면 함께 사라지니 가끔 내보내기로 백업해 두세요.${p?.updated ? ` 마지막 수정 ${esc(p.updated.slice(0, 10))}.` : ''}</div>
    <div class="list"><button class="row link" data-act="demo"><span>예시 데이터 보기<br><small>지금 데이터는 지워져요</small></span><span>&gt;</span></button>
    <button class="row link danger" data-act="wipe"><span>이 휴대폰의 데이터 모두 지우기</span><span>&gt;</span></button></div>`;
  return h;
}

export function bind(root, ctx) {
  root.querySelector('#imp')?.addEventListener('change', (e) => importFile(e.target.files[0], ctx));
  const stamp = todayStr().replace(/-/g, '');
  root.querySelector('[data-act="export-enc"]')?.addEventListener('click', async () => {
    const a = prompt('암호를 정해 주세요 (8자 이상). 받는 사람에게는 파일과 다른 방법으로 알려 주세요');
    if (!a) return;
    if (a.length < 8) { alert('8자 이상으로 정해 주세요'); return; }
    if (prompt('암호를 한 번 더 넣어 주세요') !== a) { alert('두 암호가 달라요'); return; }
    const text = await encryptJSON(bundle(), a);
    await deliver(text, `우리집돈계획_${stamp}_암호.json`);
  });
  root.querySelector('[data-act="export-plain"]')?.addEventListener('click', async () => {
    if (!confirm('암호 없는 파일에는 대출, 급여, 거래 내역이 그대로 들어 있어요. 이 휴대폰 백업용으로만 써 주세요. 계속할까요?')) return;
    await deliver(JSON.stringify(bundle()), `우리집돈계획_${stamp}.json`);
  });
  root.querySelector('[data-act="demo"]')?.addEventListener('click', async () => {
    if (state.plan && !state.demo && !confirm('지금 데이터를 지우고 예시를 열어요. 내보내기로 백업은 해 두셨나요?')) return;
    await wipe();
    await startDemo();
  });
  root.querySelector('[data-act="wipe"]')?.addEventListener('click', async () => {
    if (!confirm('이 휴대폰의 계획과 거래 기록을 모두 지울까요? 되돌릴 수 없어요.')) return;
    await wipe();
    go('month');
    await rerenderApp();
  });
}
