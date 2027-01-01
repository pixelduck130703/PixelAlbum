import {useEffect,useRef,useState} from 'react';
import api from '../../../services/api';
import {saveValleyConnection,clearValleyConnection,valleyConnectionHeaders} from '../models/valleyAdConnectionModel';
import './ValleyAdConnection.css';

const endpoint='/sales/valley-ad-connection/check';
const errorText=e=>e?.response?.data?.message||'Không kết nối được backend. Vui lòng thử lại.';
export function ValleyAdSetupProgress({state,compact=false}){
  const progress=state?.progress;
  const known=progress && Number.isInteger(progress.completed) && Number.isInteger(progress.total) && progress.total>0 && progress.completed>=0 && progress.completed<=progress.total;
  const accountCount=state?.status==='ready'?state.report?.accountCount:state?.status==='warmed'?state.accountCount:null;
  const completed=Number.isInteger(accountCount)&&accountCount>0;
  const loading=state?.status==='loading';
  const title=loading?'Đang tải chi phí Facebook Ads':completed?'Đã đồng bộ chi phí Facebook Ads':state?.status==='error'?'Chưa đồng bộ được chi phí':state?.status==='future'?'Tháng chưa có dữ liệu quảng cáo':state?.status==='unconfigured'?'Cần lưu tên nhận diện camp và phí':'Đã lưu token';
  const count=loading&&known?`${progress.completed}/${progress.total}`:completed?`${accountCount}/${accountCount}`:null;
  return <div className={'sd-valley-setup-progress'+(compact?' is-compact':'')+(state?.status==='error'?' is-error':'')+(completed?' is-done':'')} role="status" aria-live="polite">
    <div className="sd-valley-setup-progress-heading"><strong>{title}</strong>{count&&<b>{count} tài khoản</b>}</div>
    {loading && (known?<progress max={progress.total} value={progress.completed} aria-label={`Đã tải ${count} tài khoản`}/>:<progress aria-label="Đang chuẩn bị danh sách tài khoản"/>)}
    {completed&&<progress max={accountCount} value={accountCount} aria-label={`Đã tải ${count} tài khoản`}/>}
    {state?.status==='error'&&<><small>{state.error}</small><button type="button" className="sd-secondary" onClick={state.retry}>Thử lại</button></>}
    {state?.status==='idle'&&<small>Chọn nhân viên để tải chi phí quảng cáo.</small>}
    {state?.status==='warmed'&&<small>Đã tải tài khoản. Chọn nhân viên và lưu tên nhận diện camp để xem chi phí cá nhân.</small>}
    {state?.status==='unconfigured'&&<small>Đóng cửa sổ và lưu thiết lập camp của nhân viên để tải báo cáo.</small>}
  </div>;
}
export default function ValleyAdConnection({connection,onSaved,adsState}){
  // This control is outside the employee-keyed form; the reminder appears once
  // per visit, not again every time the employee changes.
  const [open,setOpen]=useState(()=>!connection);
  return <div className="sd-valley-connection-control">
    <button type="button" className={'sd-secondary sd-valley-connection-button'+(!connection?' is-missing':'')} onClick={()=>setOpen(true)}>Thiết lập Facebook Ads</button>
    {open&&<ConnectionDialog connection={connection} onClose={()=>setOpen(false)} onSaved={onSaved} adsState={adsState}/>}
  </div>;
}
// Search locally within the accounts already returned by Meta; selection is independent.
const normalizeAccountSearch=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').trim();
export function filterAdAccounts(accounts,query){
  const terms=normalizeAccountSearch(query).split(/\s+/).filter(Boolean);
  return (accounts||[]).filter(a=>{
    const id=String(a.id);
    const searchable=normalizeAccountSearch(`${a.name||''} ${id} act_${id.replace(/^act_/i,'')}`);
    return terms.every(term=>searchable.includes(term));
  });
}
export function ConnectionDialog({connection,onClose,onSaved,adsState}){
  const dialog=useRef(null),alive=useRef(true),controller=useRef(null),pending=useRef(false);
  const [busy,setBusy]=useState(''),[message,setMessage]=useState(''),[failed,setFailed]=useState(false),[syncAfterSave,setSyncAfterSave]=useState(false);
  const [token,setToken]=useState(()=>connection?.token||''),[visible,setVisible]=useState(false),[accounts,setAccounts]=useState(null),[selection,setSelection]=useState(connection?.selection??null);
  const [accountQuery,setAccountQuery]=useState('');
  const filteredAccounts=filterAdAccounts(accounts,accountQuery);
  const searching=Boolean(accountQuery.trim());
  useEffect(()=>{
    alive.current=true;dialog.current?.showModal();
    return()=>{alive.current=false;controller.current?.abort();};
  },[]);
  // Reopen with the locally saved token already populated (masked by default).
  // Do not silently fall back to the old token if the user clears the field.
  useEffect(()=>{
    setToken(connection?.token||'');setSelection(connection?.selection??null);setVisible(false);setAccounts(null);setAccountQuery('');
  },[connection]);
  const activeToken=token.trim();
  const canCheck=Boolean(activeToken&&!busy);
  const canSave=Boolean(activeToken&&accounts&&selection&&(selection==='all'||selection.length)&&!busy);
  async function action(save){
    if(pending.current||!(save?canSave:canCheck))return;
    pending.current=true;setBusy(save?'saving':'checking');setMessage('');setFailed(false);setSyncAfterSave(false);
    const request=new AbortController();controller.current=request;
    try{
      const {data}=await api.post(endpoint,{verifySelection:save},{headers:valleyConnectionHeaders(activeToken,save?selection:null),signal:request.signal,timeout:40000});
      if(!alive.current||request.signal.aborted)return;
      if(data?.success!==true||!Array.isArray(data.accounts)||!data.accounts.length||data.accounts.some(a=>typeof a.id!=='string'))throw Error();
      if(save){
        let saved;
        try{saved=saveValleyConnection({token:activeToken,selection});}catch{throw Error('Không thể lưu token trong trình duyệt. Kiểm tra quyền lưu trữ.');}
        setToken(saved.token);setVisible(false);setMessage('Đã lưu trên thiết bị này.');setSyncAfterSave(true);onSaved?.(saved);
        setAccounts(null);setAccountQuery('');
      }else{
        setAccounts(data.accounts);
        setSelection(previous=>previous==='all'?'all':Array.isArray(previous)?previous.filter(id=>data.accounts.some(a=>a.id===id)):'all');
        setMessage('Đã đọc được '+data.accounts.length+' tài khoản. Chọn tài khoản VALLEY rồi lưu.');
      }
    }catch(e){
      if(alive.current&&!request.signal.aborted){setFailed(true);setMessage(e?.message==='Không thể lưu token trong trình duyệt. Kiểm tra quyền lưu trữ.'?e.message:errorText(e));if(!save)setAccounts(null);}
    }finally{pending.current=false;if(alive.current&&!request.signal.aborted)setBusy('');}
  }
  function toggle(id){
    setSelection(previous=>{
      const ids=previous==='all'?(accounts||[]).map(a=>a.id):previous||[];
      return ids.includes(id)?ids.filter(x=>x!==id):[...ids,id];
    });
  }
  function clear(){
    try{clearValleyConnection();setToken('');setVisible(false);setAccounts(null);setAccountQuery('');setSelection(null);setFailed(false);setSyncAfterSave(false);setMessage('Đã xóa token khỏi trình duyệt này.');onSaved?.(null);}
    catch{setFailed(true);setMessage('Không thể xóa token trong trình duyệt.');}
  }
  return <dialog ref={dialog} className="sd-valley-connection-dialog" aria-label="Thiết lập kết nối Facebook Ads" onCancel={e=>{e.preventDefault();if(busy!=='saving')onClose();}}>
    <div className="sd-valley-dialog-heading"><div><h2>Thiết lập Facebook Ads</h2><p>Chỉ áp dụng trên trình duyệt này</p></div><button type="button" className="sd-valley-dialog-close" disabled={busy==='saving'} aria-label="Đóng" onClick={onClose}>×</button></div>
    <div className="sd-valley-connection-state"><strong>{connection?'Đã lưu token trên thiết bị':'Chưa thiết lập Facebook Ads'}</strong><small>{connection?'Không lưu token vào Supabase hay file backend.':'Nhập token để xem CPQC và CP/DS. Có thể đóng cửa sổ để xem doanh số trước.'}</small></div>
    <label className="sd-valley-connection-label" htmlFor="sd-valley-token">Facebook Access Token</label>
    <div className="sd-valley-token-row"><input id="sd-valley-token" type={visible?'text':'password'} autoComplete="new-password" spellCheck={false} maxLength={4096} value={token} placeholder="Nhập token Facebook" disabled={Boolean(busy)} onChange={e=>{setToken(e.target.value);setAccounts(null);setAccountQuery('');setMessage('');setSyncAfterSave(false);}}/><button type="button" aria-label={visible?'Ẩn token':'Hiện token'} onClick={()=>setVisible(v=>!v)}>{visible?'Ẩn':'Hiện'}</button></div>
    <p className="sd-valley-token-note">Token cần quyền đọc quảng cáo; bật/tắt Camp hoặc chỉnh ngân sách cần thêm quyền ads_management. Không lưu trên máy dùng chung; xóa token khi không còn sử dụng.</p>
    <div className="sd-valley-connection-accounts">
      <div className="sd-valley-connection-account-title"><strong>Tài khoản quảng cáo</strong>{accounts&&<small>{selection==='all'?accounts.length:selection?.length||0}/{accounts.length} tài khoản</small>}</div>
      {accounts?<><div className="sd-valley-account-search">
        <input type="search" aria-label="Tìm tài khoản quảng cáo theo tên hoặc ID" placeholder="Tìm tên hoặc ID tài khoản…" autoComplete="off" value={accountQuery} onChange={e=>setAccountQuery(e.target.value)} disabled={Boolean(busy)}/>
        {accountQuery&&<button type="button" onClick={()=>setAccountQuery('')} disabled={Boolean(busy)} aria-label="Xóa tìm kiếm">×</button>}
      </div>
      {searching&&<small className="sd-valley-search-count" role="status">{filteredAccounts.length}/{accounts.length} kết quả · Giữ nguyên các tài khoản đã chọn</small>}
      <label className="sd-valley-account-all"><input type="checkbox" checked={selection==='all'} disabled={Boolean(busy)} onChange={e=>setSelection(e.target.checked?'all':[])}/> Tất cả tài khoản có quyền truy cập</label>
        <div className="sd-valley-account-list">{filteredAccounts.length===0&&<p className="sd-valley-search-empty">Không tìm thấy tài khoản phù hợp.</p>}{filteredAccounts.map(a=><label key={a.id}><input type="checkbox" checked={selection==='all'||Boolean(selection?.includes(a.id))} disabled={Boolean(busy)} onChange={()=>toggle(a.id)}/><span><strong>{a.name||a.id}</strong><small>{a.id} · {a.currency} · {a.timezoneName}</small></span></label>)}</div></>:<small>{connection?.selection==='all'?'Đang chọn tất cả tài khoản':Array.isArray(connection?.selection)?'Đang chọn '+connection.selection.length+' tài khoản':'Chưa chọn tài khoản'} · Kiểm tra kết nối để tải danh sách.</small>}
    </div>
    {message&&<p role="status" className={failed?'sd-valley-connection-error':'sd-valley-connection-message'}>{message}</p>}
    {busy==='saving'&&<div className="sd-valley-setup-progress" role="status"><strong>Đang xác minh tài khoản đã chọn…</strong><progress aria-label="Đang xác minh tài khoản"/></div>}
    {syncAfterSave&&connection&&<ValleyAdSetupProgress state={adsState}/>}
    <div className="sd-valley-connection-actions"><button type="button" className="sd-secondary" disabled={!canCheck} onClick={()=>action(false)}>{busy==='checking'?'Đang kiểm tra…':'Kiểm tra kết nối'}</button><button type="button" className="sd-primary" disabled={!canSave} onClick={()=>action(true)}>{busy==='saving'?'Đang lưu…':'Lưu thiết lập'}</button></div>
    {!connection&&<button type="button" className="sd-valley-defer" disabled={busy==='saving'} onClick={onClose}>Thiết lập sau</button>}
    {connection&&<button type="button" className="sd-valley-clear-token" disabled={Boolean(busy)} onClick={clear}>Xóa token khỏi thiết bị</button>}
  </dialog>;
}
