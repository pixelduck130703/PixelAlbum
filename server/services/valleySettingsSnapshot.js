'use strict';
// Authenticated, encrypted, shop-scoped read-only configuration backup.
// No Facebook credentials, order data, or database credentials are included.
const crypto=require('node:crypto');
const zlib=require('node:zlib');
const {validateId,normalizeSettings,store}=require('./valleyAdSettings');
const {AdsReportError}=require('./valleyAdReport');
const SNAPSHOT_HEADER='x-pixelalbum-valley-snapshot';
const MAX_AGE=24*60*60*1000,MAX_TOKEN=6000,MAX_PLAIN=128*1024;
const aad=Buffer.from('pixelalbum-valley-settings-snapshot:v1');
function keyFor(secret){
  return typeof secret==='string'&&secret.length?crypto.createHmac('sha256',secret).update(aad).digest():null;
}
function validate(value,shop,now){
  if(!/^\d+$/.test(shop)||value?.shop!==shop||!Number.isSafeInteger(value.verifiedAt)||value.verifiedAt>now||now-value.verifiedAt>MAX_AGE||!Array.isArray(value.settings)||value.settings.length>1024)return null;
  const ids=new Set();
  const settings=value.settings.map(s=>{
    const employeeId=validateId(s.employeeId);
    if(ids.has(employeeId))throw Error('duplicate');
    ids.add(employeeId);
    return {employeeId,...normalizeSettings(s)};
  });
  return {shop,verifiedAt:value.verifiedAt,settings};
}
function sealSnapshot(value,{secret=process.env.JWT_SECRET,shop=String(process.env.PANCAKE_SHOP_ID||'').trim(),now=Date.now()}={}){
  try{
    const key=keyFor(secret),valid=validate(value,shop,now);
    if(!key||!valid)return null;
    const plain=Buffer.from(JSON.stringify(valid));if(plain.length>MAX_PLAIN)return null;
    const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad);
    const data=Buffer.concat([cipher.update(zlib.deflateRawSync(plain)),cipher.final()]);
    const token=['v1',iv.toString('base64url'),data.toString('base64url'),cipher.getAuthTag().toString('base64url')].join('.');
    return token.length<=MAX_TOKEN?token:null;
  }catch{return null;}
}
function openSnapshot(token,{secret=process.env.JWT_SECRET,shop=String(process.env.PANCAKE_SHOP_ID||'').trim(),now=Date.now()}={}){
  try{
    const key=keyFor(secret);
    if(!key||typeof token!=='string'||token.length>MAX_TOKEN||!/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return null;
    const [,i,data,t]=token.split('.');
    const iv=Buffer.from(i,'base64url'),tag=Buffer.from(t,'base64url');
    if(iv.length!==12||tag.length!==16)return null;
    const decipher=crypto.createDecipheriv('aes-256-gcm',key,iv);decipher.setAAD(aad);decipher.setAuthTag(tag);
    const compressed=Buffer.concat([decipher.update(Buffer.from(data,'base64url')),decipher.final()]);
    return validate(JSON.parse(zlib.inflateRawSync(compressed,{maxOutputLength:MAX_PLAIN}).toString('utf8')),shop,now);
  }catch{return null;}
}
function unavailable(){return new AdsReportError('Thiết lập Camp chưa có bản dự phòng hợp lệ. Doanh số Pancake vẫn tiếp tục đồng bộ; thử lại khi kết nối DB sẵn sàng.',503,'ADS_SETTINGS_UNAVAILABLE');}
function createReportSettingsReader({load=()=>store.reportSnapshot(),peek=()=>store.cachedReportSnapshot(),offline=()=>require('../database/featureDb').databaseIsOffline(),secret=()=>process.env.JWT_SECRET,shop=()=>String(process.env.PANCAKE_SHOP_ID||'').trim(),now=Date.now}={}){
  return async function read(req){
    let data,stale=false;
    try{data=await load();stale=offline();}
    catch(error){
      // Connection failure only, never hide an invalid schema/configuration or permission error.
      if(error?.code!=='DATABASE_UNAVAILABLE')throw error;
      stale=true;
    }
    const options={secret:secret(),shop:shop(),now:now()};
    if(stale){
      const good=[];
      for(const candidate of [data,peek()]){
        try{const valid=validate(candidate,options.shop,options.now);if(valid)good.push(valid);}catch{}
      }
      const local=openSnapshot(req?.headers?.[SNAPSHOT_HEADER],options);if(local)good.push(local);
      data=good.sort((a,b)=>b.verifiedAt-a.verifiedAt)[0];
      if(!data)throw unavailable();
    }
    const verified=validate(data,options.shop,options.now);
    if(!verified)throw unavailable();
    return {settings:verified.settings,settingsOffline:stale,settingsVerifiedAt:verified.verifiedAt,
      // Never renew stale data's freshness. Reissue only authoritative reads.
      ...(!stale?{settingsSnapshot:sealSnapshot(verified,options)}:{})};
  };
}
const readReportSettings=createReportSettingsReader();
module.exports={SNAPSHOT_HEADER,MAX_AGE,sealSnapshot,openSnapshot,createReportSettingsReader,readReportSettings};
