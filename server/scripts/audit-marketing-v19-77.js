'use strict';
const path = require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env'),quiet:true});
const {getEmployees,getSaleReport,monthRange} = require('../services/pancakeSales');
const fold = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase().trim();
async function main() {
  const now = new Date();
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
  const today = parts.year+'-'+parts.month+'-'+parts.day;
  const month = process.argv[2] || today.slice(0,7);
  const query = process.argv.slice(3).join(' ');
  const {first,end} = monthRange(month,now);
  if(first>end) throw new Error('Chọn tháng hiện tại hoặc trước.');
  const roster = await getEmployees();
  const report = await getSaleReport(first,end,'marketer','','1','inserted_at',now);
  const ids=new Set(roster.map(x=>x.id));
  const rows=report.rows.filter(x=>x.employeeId!=='__unassigned__');
  const extra=rows.filter(x=>!ids.has(x.employeeId));
  const unresolved=extra.filter(x=>x.name.startsWith('Nhân viên ngoài danh sách ('));
  console.log('Khoảng ngày:',first,end);
  console.log('Danh sách Pancake /users:',roster.length);
  console.log('Phòng ban Marketing/MKT theo /users:',roster.filter(x=>x.isMarketing).length);
  console.log('Nhân viên có phát sinh báo cáo Marketing:',rows.length);
  console.log('ID báo cáo không có trong /users:',extra.length,'| Chưa có tên:',unresolved.length);
  console.table(extra.map(({employeeId,name,orders,salesThb})=>({id:employeeId,name,orders,salesThb})));
  if(query) {
    const people=new Map(roster.map(p=>[p.id,{id:p.id,name:p.name,source:'/users'}]));
    for(const row of rows) if(!people.has(row.employeeId))people.set(row.employeeId,{id:row.employeeId,name:row.name,source:'analytics/sale'});
    const found=[...people.values()].filter(p=>fold(p.name).includes(fold(query))||fold(p.id).includes(fold(query)));
    console.log('Kết quả tìm:',query,found.length);
    console.table(found.map(p=>{const row=rows.find(r=>r.employeeId===p.id);return {...p,orders:row?row.orders:0,salesThb:row?row.salesThb:0};}));
    if(!found.length) console.log('Không tìm thấy trong danh sách và báo cáo của shop này. Kiểm tra shop/quyền API hoặc đối chiếu ID Pancake.');
  }
  console.log('PASS: chỉ đọc Pancake; không kết nối hoặc ghi CSDL.');
}
main().catch(error=>{console.error('FAIL: '+(error?.name || 'Error')+' — kiểm tra cấu hình API Pancake và khoảng ngày. Không in API key.');process.exitCode=1;});
