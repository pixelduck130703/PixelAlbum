'use strict';
const {createDbReadCache}=require('./dbReadCache');
const TABLE='pixelalbum_private.valley_ad_settings';
class SettingsError extends Error {
  constructor(message,status=400){super(message);this.status=status;}
}
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id)&&id!=='__unassigned__';
function validateId(id){if(!validId(id))throw new SettingsError('Mã nhân viên không hợp lệ.');return id;}
function normalizeKey(value){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'D').trim().toUpperCase();
}
function normalizeSettings(raw){
  if(typeof raw?.campaignAliases!=='string'||raw.campaignAliases.length>160||typeof raw.testKey!=='string'||raw.testKey.length>32)throw new SettingsError('Tên nhận diện hoặc Key Test không hợp lệ.');
  const aliases=[...new Set(raw.campaignAliases.split(',').map(normalizeKey).filter(Boolean))];
  const testKey=normalizeKey(raw.testKey);
  if(!aliases.length||aliases.length>10||aliases.some(x=>!(/^[A-Z0-9_-]{1,32}$/).test(x))||!(/^[A-Z0-9_-]{1,32}$/).test(testKey)||aliases.join(', ').length>160)throw new SettingsError('Nhập tên nhận diện và Key Test; dùng chữ, số, dấu - hoặc _. Nhiều tên cách nhau bằng dấu phẩy.');
  if(aliases.includes(testKey))throw new SettingsError('Key Test phải khác tên nhận diện.');
  const value=raw.feePercent;
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>100||Math.abs(value*100-Math.round(value*100))>1e-7)throw new SettingsError('Phí phải từ 0 đến 100%, tối đa 2 chữ số thập phân.');
  return {campaignAliases:aliases.join(', '),testKey,feePercent:Math.round(value*100)/100};
}
const defaultSettings=()=>({campaignAliases:'',testKey:'XZ',feePercent:3});
function createValleyAdSettingsStore(pool,getShop=()=>process.env.PANCAKE_SHOP_ID,cacheOptions){
  const cache=createDbReadCache({ttlMs:5*60*1000,maxEntries:256,...cacheOptions});
  function shopId(){
    const shop=String(getShop()||'').trim();
    if(!/^\d+$/.test(shop))throw new SettingsError('Chưa cấu hình shop Pancake.',503);
    return shop;
  }
  function scope(employeeId){validateId(employeeId);const shop=shopId();return {shop,key:JSON.stringify([shop,employeeId])};}
  async function reportSnapshot(options){
    const shop=shopId();
    return cache.read(JSON.stringify([shop,null]),async()=>{
      const {rows}=await pool.query(`SELECT employee_id,campaign_aliases,test_key,fee_basis_points FROM ${TABLE} WHERE shop_id=$1`,[shop]);
      const settings=rows.map(row=>({employeeId:validateId(row.employee_id),...normalizeSettings({campaignAliases:row.campaign_aliases,testKey:row.test_key,feePercent:Number(row.fee_basis_points)/100})}));
      return {shop,verifiedAt:(cacheOptions?.now||Date.now)(),settings};
    },options);
  }
  return {
    async listConfigured(options){return (await reportSnapshot(options)).settings;},
    reportSnapshot,
    cachedReportSnapshot(){return cache.peek(JSON.stringify([shopId(),null]));},
    async load(employeeId,options){
      const {shop,key}=scope(employeeId);
      return cache.read(key,async()=>{
        const {rows}=await pool.query(`SELECT campaign_aliases,test_key,fee_basis_points FROM ${TABLE} WHERE shop_id=$1 AND employee_id=$2`,[shop,employeeId]);
        if(!rows.length)return {configured:false,settings:defaultSettings()};
        const row=rows[0];
        return {configured:true,settings:normalizeSettings({campaignAliases:row.campaign_aliases,testKey:row.test_key,feePercent:Number(row.fee_basis_points)/100})};
      },options);
    },
    async save(employeeId,raw){
      const {shop,key}=scope(employeeId);
      const settings=normalizeSettings(raw);
      await pool.query(`INSERT INTO ${TABLE} (shop_id,employee_id,campaign_aliases,test_key,fee_basis_points)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(shop_id,employee_id) DO UPDATE
        SET campaign_aliases=EXCLUDED.campaign_aliases,test_key=EXCLUDED.test_key,fee_basis_points=EXCLUDED.fee_basis_points,updated_at=NOW()`,
        [shop,employeeId,settings.campaignAliases,settings.testKey,Math.round(settings.feePercent*100)]);
      cache.invalidate(key);
      cache.invalidate(JSON.stringify([shop,null]));
      return {configured:true,settings};
    }
  };
}
let instance;
function supabaseStore(){
  const db=require('../database/featureDb');
  if(db.provider!=='supabase')throw new SettingsError('Chưa cấu hình Supabase cho thiết lập Facebook.',503);
  return instance??=createValleyAdSettingsStore(db.pool);
}
const store={listConfigured:()=>supabaseStore().listConfigured({force:require('../database/featureDb').shouldProbeDatabase()}),reportSnapshot:()=>supabaseStore().reportSnapshot({force:require('../database/featureDb').shouldProbeDatabase()}),cachedReportSnapshot:()=>supabaseStore().cachedReportSnapshot(),load:(id)=>supabaseStore().load(id,{force:require('../database/featureDb').shouldProbeDatabase()}),save:(...args)=>supabaseStore().save(...args)};

// Verify the employee actually appears in the selected month's VALLEY
// marketer report before allowing a write. Never trust the client name.
async function verifyValleyEmployee(employeeId,month,dependencies){
  validateId(employeeId);
  const {getWarehouses,getSaleReport,monthRange}=dependencies||require('./pancakeSales');
  const {first,end,today}=monthRange(month);
  if(first>today)throw new SettingsError('Chọn tháng có hoạt động của nhân viên.');
  const warehouses=await getWarehouses();
  const matches=warehouses.filter(w=>String(w.name).trim().toUpperCase()==='VALLEY');
  if(matches.length!==1||!validId(matches[0].id)||warehouses.filter(w=>w.id===matches[0].id).length!==1)throw new SettingsError('Không xác định được kho VALLEY.',503);
  const report=await getSaleReport(first,end,'marketer',matches[0].id,'1','inserted_at');
  if(!report.rows.some(r=>r.employeeId===employeeId&&(r.orders>0||(Number.isFinite(r.salesThb)&&r.salesThb!==0))))throw new SettingsError('Nhân viên không có hoạt động Marketing tại VALLEY trong tháng đã chọn.',403);
}
module.exports={SettingsError,validateId,normalizeSettings,defaultSettings,createValleyAdSettingsStore,store,verifyValleyEmployee};
