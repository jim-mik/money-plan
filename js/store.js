// App state in memory, saved to IndexedDB on change. One family's data per phone.

import * as db from './db.js';
import { project } from './plan.js';
import { byMonth, fullMonths, filterPerson } from './tx.js';
import { mergeTx } from './banksalad.js';

// tx: Banksalad rows (merged by date range). ledger: the 편한가계부 book (replaced whole on each import).
export const state = { plan: null, tx: [], checks: {}, snapshot: null, imports: [], ledger: [], ledgerInfo: null, demo: false };
const KEYS = ['plan', 'tx', 'checks', 'snapshot', 'imports', 'ledger', 'ledgerInfo', 'demo'];
let cache = {};

export async function load() {
  const [plan, tx, checks, snapshot, imports, ledger, ledgerInfo, demo] = await Promise.all(KEYS.map((k) => db.get(k)));
  Object.assign(state, { plan: plan || null, tx: tx || [], checks: checks || {}, snapshot: snapshot || null, imports: imports || [], ledger: ledger || [], ledgerInfo: ledgerInfo || null, demo: !!demo });
  cache = {};
}

export async function save(keys = ['plan']) {
  cache = {};
  if (state.plan) state.plan.updated = new Date().toISOString();
  await Promise.all(keys.map((k) => db.set(k, state[k])));
}

export function projection() {
  if (!state.plan) return null;
  return (cache.proj ||= project(state.plan));
}

export function monthly() {
  if (!cache.bm) {
    const rules = state.plan?.rules || [];
    cache.bm = byMonth(state.tx, rules);
    const range = state.imports.length ? [state.imports.map((i) => i.from).sort()[0], state.imports.map((i) => i.to).sort().pop()] : null;
    cache.months = fullMonths(state.tx, range);
  }
  return { bm: cache.bm, months: cache.months };
}

// Monthly totals for one source ('bank' or 'ledger') and person ('all', a person id, or 'other').
export function monthlyOf(src, person = 'all') {
  if (src !== 'ledger') return monthly();
  const key = `ledger:${person}`;
  if (!cache[key]) {
    const tx = filterPerson(state.ledger, state.plan?.people || [], person);
    cache[key] = { tx, bm: byMonth(tx, state.plan?.rules || []), months: fullMonths(tx, null) };
  }
  return cache[key];
}

export function invalidate() { cache = {}; }

export async function importLedger(parsed, fileName) {
  state.ledger = parsed.tx;
  state.ledgerInfo = { file: fileName, from: parsed.range?.[0], to: parsed.range?.[1], rows: parsed.tx.length, future: parsed.future || 0, at: new Date().toISOString() };
  await save(['ledger', 'ledgerInfo']);
}

export async function importBanksalad(parsed, fileName) {
  const { tx, range, snapshot } = parsed;
  if (range) state.tx = mergeTx(state.tx, tx, range);
  if (snapshot && (!state.snapshot || (snapshot.asof || '') >= (state.snapshot.asof || ''))) state.snapshot = snapshot;
  state.imports = state.imports.filter((i) => !(range && i.from === range[0] && i.to === range[1]));
  state.imports.push({ file: fileName, from: range?.[0], to: range?.[1], rows: tx.length, at: new Date().toISOString() });
  await save(['tx', 'snapshot', 'imports']);
}

export function bundle() {
  return { kind: 'money-plan-data', schema: 1, exported: new Date().toISOString(), plan: state.plan, tx: state.tx, checks: state.checks, snapshot: state.snapshot, imports: state.imports, ledger: state.ledger, ledgerInfo: state.ledgerInfo };
}

export async function loadBundle(b, { demo = false } = {}) {
  if (!b || (b.kind !== 'money-plan-data' && b.kind !== 'money-plan')) throw new Error('계획 파일이 아닙니다');
  if (b.kind === 'money-plan') { state.plan = b; } else {
    state.plan = b.plan || state.plan;
    if (b.tx) state.tx = b.tx;
    if (b.checks) state.checks = b.checks;
    if (b.snapshot) state.snapshot = b.snapshot;
    if (b.imports) state.imports = b.imports;
    if (b.ledger) { state.ledger = b.ledger; state.ledgerInfo = b.ledgerInfo || null; }
  }
  state.demo = demo;
  await save(KEYS);
}

export async function wipe() {
  await db.clear();
  Object.assign(state, { plan: null, tx: [], checks: {}, snapshot: null, imports: [], ledger: [], ledgerInfo: null, demo: false });
  cache = {};
}

export async function toggleCheck(ym, key) {
  const m = (state.checks[ym] ||= {});
  if (m[key]) delete m[key]; else m[key] = new Date().toISOString().slice(0, 10);
  await db.set('checks', state.checks);
}
