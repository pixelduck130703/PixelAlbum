import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';

test('Facebook account search matches partial ID, act_ ID, case-insensitive and accent-insensitive names, without changing the account list',async()=>{
 const server=await createServer({server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
 try{
  const {filterAdAccounts}=await server.ssrLoadModule('/src/features/sales/components/ValleyAdConnection.jsx');
  const accounts=Object.freeze([
   Object.freeze({id:'946191401383573',name:'Kload.net - SIIM VALLEY 3573'}),
   Object.freeze({id:'1635902738282375',name:'Đỉnh Vũ Ad VALLEY'}),
   Object.freeze({id:'1091954466538226',name:'Trần Hoàng Sơn'}),
   Object.freeze({id:'123456789012345678901',name:null})
  ]);
  const ids=q=>filterAdAccounts(accounts,q).map(a=>a.id);
  assert.deepEqual(ids('VALLEY'),[accounts[0].id,accounts[1].id]);
  assert.deepEqual(ids(' dinh vu '),[accounts[1].id]);
  assert.deepEqual(ids('TRẦN HOÀNG'),[accounts[2].id]);
  assert.deepEqual(ids('3573'),[accounts[0].id]);
  assert.deepEqual(ids('act_1635902738282375'),[accounts[1].id]);
  assert.deepEqual(ids('123456789012345678901'),[accounts[3].id]);
  assert.deepEqual(ids('valley 163590'),[accounts[1].id]);
  assert.deepEqual(ids('không tồn tại'),[]);
  assert.deepEqual(ids('  '),accounts.map(a=>a.id));
  assert.deepEqual(filterAdAccounts(null,'valley'),[]);
 }finally{await server.close();}
});
