import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
test('saved token is populated in a password field on reopen; check is enabled without pasting; no token in closed control',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try{
  const {default:Connection,ConnectionDialog}=await server.ssrLoadModule('/src/features/sales/components/ValleyAdConnection.jsx');
  const connection={token:'mock-saved-token',selection:'all'};
  const modal=renderToStaticMarkup(React.createElement(ConnectionDialog,{connection}));
  assert.match(modal,/<input id="sd-valley-token" type="password"[^>]*value="mock-saved-token"/);
  assert.match(modal,/aria-label="Hiện token"/);
  assert.match(modal,/<button type="button" class="sd-secondary">Kiểm tra kết nối<\/button>/);
  const empty=renderToStaticMarkup(React.createElement(ConnectionDialog,{connection:null}));
  assert.match(empty,/<input id="sd-valley-token" type="password"[^>]*value=""/);
  assert.match(empty,/<button type="button" class="sd-secondary" disabled="">Kiểm tra kết nối<\/button>/);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(Connection,{connection})),/mock-saved-token|<dialog/);
 }finally{await server.close();}
});
