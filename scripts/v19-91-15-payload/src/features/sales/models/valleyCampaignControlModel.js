const id=/^\d{1,30}$/;
export const editableStatus=status=>status==='ACTIVE'||status==='PAUSED';
export function validBudgetInput(value,currency){
  const pattern=currency==='VND'?/^\d{1,12}$/:currency==='THB'?/^\d{1,10}(\.\d{1,2})?$/:null;
  return typeof value==='string'&&Boolean(pattern?.test(value))&&Number(value)>0;
}
export function nativeBudget(row){
  if(!row.budget||!['daily','lifetime'].includes(row.budget.type)||!Number.isFinite(row.budget.amount))return '';
  const v=row.currency==='THB'?row.budget.amount.toFixed(2):String(row.budget.amount);
  return validBudgetInput(v,row.currency)?v:'';
}
export function campaignCommand(edit,amount){
  const {row,employeeId,action}=edit;
  const body={employeeId,accountId:row.accountId,campaignId:row.id,currency:row.currency,action};
  if(action==='status')return {...body,expectedStatus:row.configuredStatus,nextStatus:row.configuredStatus==='ACTIVE'?'PAUSED':'ACTIVE'};
  return {...body,budgetType:row.budget.type,expectedAmount:nativeBudget(row),amount};
}
export function confirmedMetadata(data,row){
  const c=data?.campaign;
  if(data?.success!==true||!c||!id.test(c.id)||c.id!==row.id||c.accountId!==row.accountId||c.currency!==row.currency||
    !editableStatus(c.configuredStatus)||(c.status!==null&&typeof c.status!=='string')||
    (c.budget!==null&&(!['daily','lifetime'].includes(c.budget?.type)||typeof c.budget.amount!=='number'||!nativeBudget({...row,budget:c.budget}))))throw Error('Không xác nhận được dữ liệu từ Facebook. Đồng bộ trước khi thử lại.');
  return {configuredStatus:c.configuredStatus,status:c.status,budget:c.budget};
}
