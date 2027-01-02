import {useEffect,useState,useRef} from 'react';
import api from '../../../services/api';
import {startVisibleRefresh} from '../../dashboard-shared/visibleRefresh';
import {valleySettingsBackupHeaders} from '../models/valleySettingsBackup';
import './ValleyAdSettings.css';

const endpoint='/sales/valley-ad-settings';
const initialDraft=()=>({campaignAliases:'',testKey:'XZ',feePercent:'3'});
const fromSettings=value=>({...value,feePercent:String(value.feePercent)});
function parseResponse(data,id){
  const s=data?.settings;
  if(data?.success!==true||data.employeeId!==id||typeof data.configured!=='boolean'||typeof data.canEdit!=='boolean'||typeof s?.campaignAliases!=='string'||typeof s.testKey!=='string'||!Number.isFinite(s.feePercent)||s.feePercent<0||s.feePercent>100)throw new Error('Dữ liệu thiết lập không hợp lệ.');
  return data;
}
const errorText=error=>error?.response?.data?.message||'Chưa tải hoặc lưu được thiết lập Facebook. Vui lòng thử lại.';

export default function ValleyAdSettings({employeeId,lookupMonth,onSaved}){
  const [draft,setDraft]=useState(initialDraft);
  const [baseline,setBaseline]=useState(null);
  const [status,setStatus]=useState('idle');
  const [canEdit,setCanEdit]=useState(false);
  const [message,setMessage]=useState('');
  const [retry,setRetry]=useState(0);
  const [settingsOffline,setSettingsOffline]=useState(false);
  const alive=useRef(false);
  const saveInFlight=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;}},[]);
  useEffect(()=>{
    setCanEdit(false);setMessage('');
    if(!employeeId){setStatus('idle');return;}
    const controller=new AbortController();
    setStatus('loading');
    api.get(endpoint,{params:{employeeId},headers:valleySettingsBackupHeaders(),signal:controller.signal,timeout:15000}).then(({data})=>{
      if(controller.signal.aborted)return;
      const result=parseResponse(data,employeeId);
      const values=fromSettings(result.settings);
      setDraft(values);setBaseline(result.configured?values:null);setCanEdit(result.canEdit);setSettingsOffline(result.settingsOffline===true);setStatus('ready');
    }).catch(error=>{
      if(!controller.signal.aborted){setMessage(error?.response?.status===404?'Backend chưa cập nhật thiết lập Facebook.':errorText(error));setStatus('load-error');}
    });
    return()=>controller.abort();
  },[employeeId,retry]);

  useEffect(()=>{if(!employeeId||(!settingsOffline&&status!=='load-error'))return;return startVisibleRefresh(()=>setRetry(n=>n+1));},[employeeId,settingsOffline,status]);
  const editable=Boolean(employeeId&&canEdit&&!settingsOffline&&status==='ready');
  const busy=status==='loading'||status==='saving';
  const feeText=draft.feePercent.trim().replace(',','.');
  const fee=Number(feeText);
  const validFee=/^\d{1,3}(?:\.\d{1,2})?$/.test(feeText)&&Number.isFinite(fee)&&fee>=0&&fee<=100;
  const dirty=!baseline||Object.keys(draft).some(k=>draft[k]!==baseline[k]);
  const valid=Boolean(draft.campaignAliases.trim()&&draft.testKey.trim()&&validFee);
  function change(field,value){
    setDraft(previous=>({...previous,[field]:value}));setMessage('');
  }
  async function save(event){
    event.preventDefault();
    if(!editable||!valid||!dirty||saveInFlight.current)return;
    saveInFlight.current=true;
    setStatus('saving');setMessage('');
    try{
      const {data}=await api.put(endpoint,{employeeId,month:lookupMonth,campaignAliases:draft.campaignAliases,testKey:draft.testKey,feePercent:fee},{timeout:60000});
      if(!alive.current)return;
      const result=parseResponse(data,employeeId);
      if(!result.configured)throw new Error('Chưa xác nhận lưu thiết lập.');
      const values=fromSettings(result.settings);
      setDraft(values);setBaseline(values);setMessage('Đã lưu thiết lập.');onSaved?.();
    }catch(error){
      if(alive.current)setMessage(errorText(error));
    }finally{
      saveInFlight.current=false;
      if(alive.current)setStatus('ready');
    }
  }
  return <form className="sd-filterbar sd-valley-ad-settings" aria-label="Thiết lập Facebook Ads" onSubmit={save}>
    <label className="sd-field"><span>TÊN NHẬN DIỆN CAMP</span><input aria-label="Tên nhận diện camp" type="text" maxLength={160} autoComplete="off" spellCheck={false} placeholder="VD: HUNG, QANH" value={draft.campaignAliases} disabled={!editable} onChange={e=>change('campaignAliases',e.target.value)}/></label>
    <label className="sd-field"><span>KEY TEST</span><input aria-label="Key Test" type="text" maxLength={32} autoComplete="off" spellCheck={false} value={draft.testKey} disabled={!editable} onChange={e=>change('testKey',e.target.value)}/></label>
    <label className="sd-field"><span>PHÍ (%)</span><input aria-label="Phí quảng cáo (%)" aria-invalid={editable&&!validFee} inputMode="decimal" type="text" maxLength={6} value={draft.feePercent} disabled={!editable} onChange={e=>change('feePercent',e.target.value)}/></label>
    {status==='load-error'?<button className="sd-primary sd-valley-ad-save" type="button" onClick={()=>setRetry(n=>n+1)}>Thử lại</button>:<button className="sd-primary sd-valley-ad-save" type="submit" disabled={!editable||!dirty||!valid||busy}>{status==='saving'?'Đang lưu…':status==='loading'?'Đang tải…':baseline&&!dirty?'Đã lưu':'Lưu thiết lập'}</button>}
    {(!employeeId||message||status==='ready'&&!canEdit||editable&&!validFee)&&<p className="sd-valley-ad-status" role="status">{message||(!employeeId?'Chọn nhân viên để thiết lập Facebook Ads.':settingsOffline?'Đang dùng thiết lập dự phòng. Tạm khóa sửa thiết lập; Camp vẫn thao tác qua Facebook.':!canEdit?'Chưa có quyền sửa thiết lập.':!validFee?'Nhập phí từ 0 đến 100%, tối đa 2 chữ số thập phân.':'')}</p>}
  </form>;
}
