import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const jsx=readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');
const css=readFileSync(new URL('../components/ValleyCampaignDialog.css',import.meta.url),'utf8');
test('idle bulk selection exposes clear action without a count label; running batch keeps progress and stop',()=>{
  assert.match(jsx,/className="vcd-clear-selection"[^>]*onClick=\{clearSelection\}>Bỏ chọn<\/button>/);
  assert.match(jsx,/function clearSelection\(\)\{setSelection\(\{scope:selectionScope,connection,ids:\[\],anchor:null\}\);\}/);
  assert.doesNotMatch(jsx,/Camp đã chọn/);
  assert.match(jsx,/\{bulk\?<><span className="vcd-selection-count" role="status">/);
  assert.match(jsx,/className="vcd-bulk-stop"/);
});
test('keyword close glyph consists of symmetric strokes centered on a 22px square button',()=>{
  assert.match(jsx,/className="vcd-chip-remove" aria-label=\{[^}]*Xóa từ khóa/);
  assert.match(css,/\.vcd-chip-remove\{[^}]*width:22px;height:22px/);
  assert.match(css,/left:50%;top:50%;width:10px;height:1.5px/);
  assert.match(css,/translate\(-50%,-50%\) rotate\(45deg\)/);
  assert.match(css,/translate\(-50%,-50%\) rotate\(-45deg\)/);
});
