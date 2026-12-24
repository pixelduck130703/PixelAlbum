import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
const read = path => readFileSync(path,'utf8');
const declarations = rule => Object.fromEntries(rule.nodes.filter(n=>n.type==='decl').map(n=>[n.prop,n.value]));

test('target stays one line and custom rate adds a second column, not a second row',()=>{
  const css=postcss.parse(read('src/features/dashboard-shared/UniformDashboardControls.css'));
  const target=declarations(css.nodes.find(n=>n.selector==='.sd-root .sd-filterbar.sd-local-system-filters .sd-target-link'));
  assert.equal(target['flex-direction'],'row');
  assert.equal(target['flex-wrap'],'nowrap');
  const controls=declarations(css.nodes.find(n=>n.selector==='.sd-root .sd-filterbar .sd-rate-controls'));
  assert.equal(controls.display,'grid');
  assert.equal(controls.height,'var(--pxl-report-control-height)');
  assert.equal(controls['grid-template-columns'],'minmax(0, 1fr)');
  const custom=declarations(css.nodes.find(n=>n.selector==='.sd-root .sd-filterbar .sd-rate-controls.is-custom'));
  assert.equal(custom['grid-template-columns'],'minmax(0, 1.12fr) minmax(0, .88fr)');
  assert.equal(custom.height,undefined);
  const shared=css.nodes.find(n=>n.selector?.includes('.sd-root .sd-filterbar .sd-rate-controls > :is(select, input)')&&n.nodes.some(d=>d.prop==='max-height'));
  assert.equal(declarations(shared).height,'var(--pxl-report-control-height)');
  const header=declarations(css.nodes.find(n=>n.selector==='.sd-root .sd-filterbar .sd-rate-heading'));
  assert.equal(header.height,'14px');
  const short=css.nodes.find(n=>n.type==='atrule'&&n.name==='container'&&n.params==='(max-width: 240px)');
  assert.equal(declarations(short.nodes.find(n=>n.selector==='.sd-root .sd-target-action-short')).display,'inline');
});

test('render actual rate control for every mode; separate custom input, fixed header status, intact target links on both teams',async()=>{
  const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
  try {
    const {default:Field}=await server.ssrLoadModule('/src/features/sales/components/SalesRateField.jsx');
    const render=props=>renderToStaticMarkup(React.createElement(Field,{
      selectedRateMode:'750',customRateInput:'750',hasCustomRate:true,
      onlineRateOffline:false,hasLiveRate:false,exchange:null,...props,
    }));
    for(const mode of ['750','780','online']){
      const normal=render({selectedRateMode:mode});
      assert.match(normal,/class="sd-rate-controls"/);
      assert.doesNotMatch(normal,/sd-custom-rate-input/);
      for(const opt of ['750','780','online','custom'])assert.match(normal,new RegExp(`value="${opt}"`));
    }
    const custom=render({selectedRateMode:'custom',customRateInput:'765.25'});
    assert.match(custom,/class="sd-rate-controls is-custom"/);
    assert.match(custom,/<option value="custom" selected="">Tự nhập<\/option>/);
    assert.match(custom,/class="sd-custom-rate-input" type="number"/);
    assert.match(custom,/value="765.25"/);
    const invalid=render({selectedRateMode:'custom',hasCustomRate:false,customRateInput:''});
    assert.match(invalid,/class="sd-rate-heading".*Tạm 750<\/small><\/div><div class="sd-rate-controls is-custom"/);
    assert.match(invalid,/aria-invalid="true"/);
    const offline=render({selectedRateMode:'online',onlineRateOffline:true,exchange:{unavailable:true}});
    assert.match(offline,/Mất kết nối tỉ giá/);
    assert.match(offline,/Tạm 750<\/small><\/div><div class="sd-rate-controls"/);
    const stale=render({selectedRateMode:'online',hasLiveRate:true,exchange:{stale:true}});
    assert.match(stale,/Tỉ giá cũ<\/small><\/div><div class="sd-rate-controls"/);
    const {default:Sales}=await server.ssrLoadModule('/src/features/sales/SalesDashboard.jsx');
    for(const team of ['marketing','sale']){
      const html=renderToStaticMarkup(React.createElement(MemoryRouter,{},React.createElement(Sales,{team})));
      assert.match(html,/class="sd-field sd-goal-field"/);
      assert.match(html,/class="sd-target-action-full">Quản lý mục tiêu →/);
      assert.match(html,/class="sd-target-action-short" aria-hidden="true">Quản lý →/);
      assert.match(html,/class="sd-rate-controls"/);
      assert.match(html,new RegExp('/targets-dashboard\\?team='+team));
    }
  }finally{await server.close();}
});
