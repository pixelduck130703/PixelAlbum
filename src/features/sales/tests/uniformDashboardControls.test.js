import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../../../',import.meta.url));
const read = name => fs.readFileSync(path.join(root,name),'utf8');

test('shared sizing loads last and uses one exact 48px height for top-level controls and actions',()=>{
  const app=read('src/App.jsx');
  const cssPath='src/features/dashboard-shared/UniformDashboardControls.css';
  assert.ok(app.indexOf('UniformDashboardControls.css')>app.indexOf('LiquidGlassV1938Dropdowns.css'));
  const rules=postcss.parse(read(cssPath));
  const base=rules.nodes.find(node=>node.selector==='.sd-root');
  assert.equal(base.nodes.find(node=>node.prop==='--pxl-report-control-height').value,'48px');
  const exact=[];
  rules.walkRules(rule=>{
    const declarations=Object.fromEntries(rule.nodes.filter(n=>n.type==='decl').map(n=>[n.prop,n]));
    if(declarations.height?.value==='var(--pxl-report-control-height)' && declarations['min-height']?.important && declarations['max-height']?.important){
      assert.equal(declarations['min-height'].value,declarations.height.value);
      assert.equal(declarations['max-height'].value,declarations.height.value);
      assert.equal(declarations['border-radius'].value,'var(--pxl-report-control-radius)');
      exact.push(rule.selector);
    }
  });
  const selectors=exact.join('\n');
  for(const item of ['.sd-filterbar','.sd-ranking-filters','.wh-filters','.sd-goals-toolbar','.sd-target-toolbar','.sd-employee-trigger','.sd-ranking-picker > summary','.sd-month > input','.sd-month > button','.sd-target-link','.rp-edit-date','.sd-personal-heading-actions','.sd-status','.sd-primary','.sd-ranking-view-toggle','.wh-toolbar']) assert.ok(selectors.includes(item),item);
  assert.doesNotMatch(selectors,/\.sd-table|\.sd-employee-menu|\.rp-dialog|\.sd-revenue-actions/);
  assert.equal(exact.length,2);
});

test('actual JSX renders all intended filter/action classes on Marketing/Sale, warehouse and goals',async()=>{
  const server=await createServer({root,server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
  try{
    const {default:Sales}=await server.ssrLoadModule('/src/features/sales/SalesDashboard.jsx');
    const {default:Warehouse}=await server.ssrLoadModule('/src/features/warehouse/WarehouseDashboard.jsx');
    const {default:Goals}=await server.ssrLoadModule('/src/features/goals/GoalsDashboard.jsx');
    const render=(Component,props,url)=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[url]},React.createElement(Component,props)));
    for(const team of ['marketing','sale']){
      const html=render(Sales,{team},'/sales-dashboard');
      for(const cls of ['sd-filterbar sd-local-system-filters','sd-personal-heading-actions','sd-target-link','sd-month','sd-rate-group','sd-ranking-filters sd-local-system-filters','sd-ranking-heading-actions','sd-ranking-view-toggle','sd-ranking-picker','sd-employee-trigger','rp-field']) assert.ok(html.includes(cls),team+': '+cls);
      assert.match(html,/class="sd-target-link" title=/);
    }
    const wh=render(Warehouse,{},'/warehouse-dashboard');
    assert.match(wh,/wh-filters sd-local-system-filters/);
    assert.match(wh,/wh-toolbar/);
    for(const team of ['marketing','sale']){
      const html=render(Goals,{},'/targets-dashboard?team='+team);
      assert.match(html,/sd-goals-toolbar/);
      assert.match(html,/sd-target-toolbar sd-local-system-filters/);
    }
  }finally{await server.close();}
});
