import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('mobile dashboard header reserves two in-flow rows, independent of legacy fixed-height topbar',()=>{
 const css=fs.readFileSync(new URL('../../dashboard-shared/DashboardHeader.css',import.meta.url),'utf8');
 const mobile=css.slice(css.indexOf('/* V19.91.14:'));
 assert.match(mobile,/@media \(max-width:767px\)/);
 assert.match(mobile,/\.sd-root \.sd-topbar\.sd-dashboard-topbar\s*\{[^}]*display:grid;[^}]*grid-template-rows:auto auto;[^}]*height:auto !important;/);
 assert.match(mobile,/\.sd-dashboard-tabs\s*\{[^}]*grid-column:1 \/ -1;grid-row:2;/);
 const component=fs.readFileSync(new URL('../components/ValleyCampaignDialog.jsx',import.meta.url),'utf8');
 assert.ok(component.includes('<tfoot><tr className="vcd-total-day">'));
 assert.ok(!component.includes('vcd-total-page'));
 assert.ok(component.includes('const dayTotals=useMemo(()=>campaignTotals(filtered),[filtered])'));
 assert.ok(component.includes('exportExcel(sorted,dayTotals,'));
});
