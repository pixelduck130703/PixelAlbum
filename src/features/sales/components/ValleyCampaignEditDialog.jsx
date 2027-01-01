import {useEffect,useRef,useState} from 'react';
import {campaignCommand,nativeBudget,validBudgetInput} from '../models/valleyCampaignControlModel';
const display=(value,currency)=>Number(value).toLocaleString('vi-VN',{maximumFractionDigits:2})+' '+currency;
export default function ValleyCampaignEditDialog({edit,onClose,onSave}){
  const dialog=useRef(null),savingRef=useRef(false),[saving,setSaving]=useState(false),[error,setError]=useState('');
  const {row,account,action}=edit;
  const [amount,setAmount]=useState(()=>nativeBudget(row));
  const isBudget=action==='budget';
  const valid=!isBudget||(validBudgetInput(amount,row.currency)&&Number(amount)!==row.budget.amount);
  useEffect(()=>{dialog.current?.showModal();},[]);
  function close(){if(!savingRef.current)onClose();}
  async function submit(e){
    e.preventDefault();if(savingRef.current||!valid||error)return;
    savingRef.current=true;setSaving(true);
    try{await onSave(campaignCommand(edit,amount));}
    catch(e){setError(e?.response?.data?.message||e?.message||'Chưa xác nhận được thay đổi. Đồng bộ trước khi thử lại.');}
    finally{savingRef.current=false;setSaving(false);}
  }
  return <dialog ref={dialog} className="vcd-edit-dialog" aria-labelledby="vcd-edit-title" onCancel={e=>{e.preventDefault();close();}}>
    <form onSubmit={submit}>
      <h2 id="vcd-edit-title">{isBudget?'Thay đổi ngân sách':'Tắt chiến dịch'}</h2>
      <div className="vcd-edit-identity"><strong>{row.name}</strong><small>Camp ID: {row.id}</small><small>{account?.name||'Tài khoản quảng cáo'} · {row.accountId}</small></div>
      {isBudget?<><label>Ngân sách {row.budget.type==='daily'?'hàng ngày':'trọn đời'} hiện tại<strong>{display(row.budget.amount,row.currency)}</strong></label>
      <label htmlFor="vcd-budget-amount">Ngân sách mới ({row.currency})</label><input id="vcd-budget-amount" autoFocus onFocus={e=>e.target.select()} inputMode={row.currency==='THB'?'decimal':'numeric'} autoComplete="off" value={amount} disabled={saving} onChange={e=>setAmount(e.target.value.replace(',','.'))} aria-describedby="vcd-edit-help"/>
      <p id="vcd-edit-help">Nhập theo tiền tệ gốc của tài khoản, không quy đổi và không cộng phí. Chỉ sửa ở cấp chiến dịch.</p></>:<p>{'Camp sẽ được yêu cầu tạm dừng. Số liệu chi tiêu đã phát sinh vẫn được giữ nguyên.'}</p>}
      {error&&<p role="alert" className="vcd-edit-error">{error}</p>}
      {saving&&<p role="status">Đang gửi và xác minh thay đổi với Facebook…</p>}
      <div className="vcd-edit-actions"><button type="button" disabled={saving} onClick={close}>{error?'Đóng':'Hủy'}</button><button type="submit" className="vcd-edit-primary" disabled={saving||!valid||!!error}>{saving?'Đang xử lý…':isBudget?'Lưu ngân sách':'Xác nhận tắt'}</button></div>
    </form>
  </dialog>;
}

export function BulkConfirm({count,onClose,onConfirm}){
  const dialog=useRef(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  return <dialog ref={dialog} className="vcd-edit-dialog vcd-bulk-confirm" aria-labelledby="vcd-bulk-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <form onSubmit={e=>{e.preventDefault();onConfirm();}}>
      <h2 id="vcd-bulk-title">Tắt {count} Camp?</h2>
      <p>Các Camp đã chọn đang bật sẽ được yêu cầu tạm dừng. Chi phí đã phát sinh không thay đổi.</p>
      <div className="vcd-edit-actions"><button type="button" onClick={onClose}>Hủy</button><button type="submit" className="vcd-edit-primary">Xác nhận tắt</button></div>
    </form>
  </dialog>;
}
