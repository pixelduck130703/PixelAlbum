// Opaque server-encrypted settings backup. Never used to authorize a write.
export const VALLEY_SETTINGS_BACKUP_KEY='pixelalbum-valley-settings-backup-v1';
const MAX_AGE=24*60*60*1000;
const validToken=value=>typeof value==='string'&&value.length<=6000&&/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
const validTime=(value,now)=>Number.isSafeInteger(value)&&value<=now+60000&&now-value<=MAX_AGE;
function read(storage,now){
  try{
    const data=JSON.parse((storage??globalThis.localStorage)?.getItem(VALLEY_SETTINGS_BACKUP_KEY)||'null');
    return validToken(data?.token)&&validTime(data.verifiedAt,now)?data:null;
  }catch{return null;}
}
export function valleySettingsBackupHeaders(storage,now=Date.now()){
  const data=read(storage,now);
  return data?{'X-PixelAlbum-Valley-Snapshot':data.token}:{};
}
export function rememberValleySettingsBackup(data,storage,now=Date.now()){
  try{
    if(data?.settingsOffline!==false||!validToken(data.settingsSnapshot)||!validTime(data.settingsVerifiedAt,now))return;
    const previous=read(storage,now);
    if(previous&&previous.verifiedAt>=data.settingsVerifiedAt)return;
    (storage??globalThis.localStorage)?.setItem(VALLEY_SETTINGS_BACKUP_KEY,JSON.stringify({token:data.settingsSnapshot,verifiedAt:data.settingsVerifiedAt}));
  }catch{/* storage is optional; backend memory fallback remains */}
}
