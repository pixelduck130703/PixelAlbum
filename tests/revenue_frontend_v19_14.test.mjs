import test from 'node:test';
import assert from 'node:assert/strict';
import { convertSaleReport } from '../src/features/sale/saleMarketingModel.js';

test('Tab Sale dung Doanh thu truc tiep, KHONG uu tien Doanh so hay Tien hang', () => {
  const report = {
    updatedAt: '2026-11-24T10:00:00.000Z',
    rows: [{ employeeId: 'A', name: 'Sale A', orders: 15, revenueThb: 14174, salesThb: 14959 }],
    employeeDaily: [{ employeeId: 'A', date: '2026-11-24', orders: 15, revenueThb: 14174, salesThb: 14959 }],
  };
  const output = convertSaleReport(report);
  assert.equal(output.measureLabel,'Doanh thu');
  assert.equal(output.rows[0].revenueThb,14174);
  assert.equal(output.employeeDaily[0].revenueThb,14174);
});
test('Khong tu thay bang price neu thieu Doanh thu', () => {
  const report={rows:[{employeeId:'A',name:'A',orders:1,revenueThb:null,salesThb:100}],employeeDaily:[{date:'2026-11-24',employeeId:'A',orders:1,revenueThb:null,salesThb:100}]};
  assert.throws(()=>convertSaleReport(report),/không trả đủ trường Doanh thu/);
});
