// Explicitly per-browser, per-origin. Never use this credential on other API calls.
export const VALLEY_CONNECTION_KEY='pixelalbum-valley-facebook-connection-v1';
function normalize(raw){
  const token=typeof raw?.token==='string'?raw.token.trim():'';
  const selection=raw?.selection;
  if(!/^\S{8,4096}$/.test(token)||/[^\x21-\x7e]/.test(token))throw new Error('Token Facebook không hợp lệ.');
  if(selection!=='all'&&(!Array.isArray(selection)||!selection.length||selection.length>100||selection.some(s=>typeof s!=='string'||!/^\d{1,30}$/.test(s))))throw new Error('Chọn ít nhất một tài khoản quảng cáo.');
  return {token,selection:selection==='all'?'all':[...new Set(selection)].sort()};
}
export function readValleyConnection(storage){
  try{return normalize(JSON.parse((storage??globalThis.localStorage)?.getItem(VALLEY_CONNECTION_KEY)||'null'));}catch{return null;}
}
export function saveValleyConnection(value,storage){
  const connection=normalize(value);
  storage??=globalThis.localStorage;
  if(!storage)throw new Error('Trình duyệt không cho phép lưu thiết lập.');
  storage.setItem(VALLEY_CONNECTION_KEY,JSON.stringify(connection));
  return connection;
}
export function clearValleyConnection(storage){
  storage??=globalThis.localStorage;
  if(!storage)throw new Error('Trình duyệt không cho phép xóa thiết lập.');
  storage.removeItem(VALLEY_CONNECTION_KEY);
}
export function valleyConnectionHeaders(token,selection){
  return {'X-PixelAlbum-Facebook-Token':token,...(selection?{'X-PixelAlbum-Facebook-Accounts':selection==='all'?'all':selection.join(',')}:{})};
}
