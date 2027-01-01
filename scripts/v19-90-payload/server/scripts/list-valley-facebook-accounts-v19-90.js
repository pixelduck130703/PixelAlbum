'use strict';
// Run from any directory. Reads server/.env without printing keys or raw API errors.
require('dotenv').config({path:require('node:path').resolve(__dirname,'../.env'),quiet:true});
const {service}=require('../services/valleyAdReport');
service.listAccounts().then(accounts=>{
  console.table(accounts.map(a=>({ID:a.id,TEN:a.name,TIEN:a.currency,MUI_GIO:a.timezoneName,TRANG_THAI:a.accountStatus})));
  console.log('Chọn đúng ID tài khoản VALLEY, phân cách bằng dấu phẩy trong FACEBOOK_AD_ACCOUNT_IDS.');
}).catch(error=>{console.error('FAIL:',error.message);process.exitCode=1;});
