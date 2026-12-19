// First run: bring in a plan file or a Banksalad export, or look at the made-up example.

import { importFile } from './settings.js';
import { startDemo } from '../app.js';

export function render() {
  return `<div class="welcome">
    <h1>우리집 돈 계획</h1>
    <p>매달 들어오고 나가는 돈, 대출 상환, 저축을 한곳에서 계획하고 챙겨요. 데이터는 이 휴대폰에만 저장되고 어디로도 보내지 않아요.</p>
    <label class="btn big">파일 가져오기<input type="file" id="wf" accept=".json,.mpe,.xlsx,application/json" hidden></label>
    <p class="small">계획 파일, 뱅크샐러드나 편한가계부 엑셀</p>
    <button class="btn ghost" id="demo">예시로 둘러보기</button>
  </div>`;
}

export function bind(root, ctx) {
  root.querySelector('#wf').addEventListener('change', (e) => importFile(e.target.files[0], ctx));
  root.querySelector('#demo').addEventListener('click', () => startDemo());
}
