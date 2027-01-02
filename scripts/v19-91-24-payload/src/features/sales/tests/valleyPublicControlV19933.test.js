import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const cmp=readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');
const dialog=readFileSync(new URL('../components/ValleyAdConnection.jsx',import.meta.url),'utf8');
test('campaign controls depend on a current Facebook report, not admin login',()=>{
  assert.doesNotMatch(cmp,/adminToken|hasAdminSession|getAdminToken/);
  assert.match(cmp,/const canControl=Boolean\(connection&&report\)/);
  assert.match(cmp,/state.dataKey===dataKey&&state.connection===connection/);
  assert.match(cmp,/onBudget=\{canControl&&!controlLocked/);
  assert.match(cmp,/connectionRef.current!==selected.connection\|\|requestKeyRef.current!==selected.requestKey/);
  assert.match(cmp,/headers:valleyConnectionHeaders\(selected.connection.token,selected.connection.selection\)/);
  assert.match(cmp,/scopeRef.current===job.scope&&connectionRef.current===job.connection/);
});
test('Facebook setup uses neutral Vietnamese and explains token permission for control',()=>{
 assert.doesNotMatch(dialog,/Anh có thể/);
 assert.match(dialog,/Có thể đóng cửa sổ để xem doanh số trước/);
 assert.match(dialog,/bật\/tắt Camp hoặc chỉnh ngân sách cần thêm quyền ads_management/);
});
