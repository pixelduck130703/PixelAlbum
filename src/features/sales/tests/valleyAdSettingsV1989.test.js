import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';
test('real JSX: compact settings form is only in Valley, between filters and metrics', async()=>{
  const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
  try{
    const {default:Sales}=await server.ssrLoadModule('/src/features/sales/SalesDashboard.jsx');
    const render=(props,route)=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[route]},React.createElement(Sales,props)));
    const valley=render({valleyOnly:true},'/mkt-valley');
    const form=valley.indexOf('sd-filterbar sd-valley-ad-settings');
    assert.ok(form>valley.indexOf('sd-filterbar sd-local-system-filters')&&form<valley.indexOf('sd-metrics'));
    const panel=valley.slice(form,valley.indexOf('</form>',form));
    for(const label of ['TÊN NHẬN DIỆN CAMP','KEY TEST','PHÍ (%)','Lưu thiết lập'])assert.ok(panel.includes(label),label);
    assert.match(panel,/aria-label="Phí quảng cáo \(%\)"[^>]*value="3"/);
    assert.match(panel,/aria-label="Tên nhận diện camp"[^>]*disabled=""/);
    assert.doesNotMatch(render({},'/sales-dashboard'),/sd-valley-ad-settings/);
    assert.doesNotMatch(render({team:'sale'},'/sale-dashboard'),/sd-valley-ad-settings/);
  }finally{await server.close();}
});
