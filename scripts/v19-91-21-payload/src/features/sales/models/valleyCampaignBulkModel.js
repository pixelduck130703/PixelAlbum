import {campaignCommand,editableStatus} from './valleyCampaignControlModel.js';

export const campaignSelectionKey = row => row.accountId+':'+row.id;
export const canControlCampaign = row => editableStatus(row.configuredStatus)&&!['ARCHIVED','DELETED'].includes(row.status);
export const selectableCampaignKeys = rows => rows.filter(canControlCampaign).map(campaignSelectionKey);

// Range selection follows the current sorted page, skips disabled campaigns.
export function selectCampaignRange(rows,previous,anchor,key,checked,shift=false){
  const eligible=selectableCampaignKeys(rows);
  if(!eligible.includes(key))return {ids:previous.filter(id=>eligible.includes(id)),anchor};
  const end=eligible.indexOf(key),start=shift?eligible.indexOf(anchor):-1;
  const range=start<0?[key]:eligible.slice(Math.min(start,end),Math.max(start,end)+1);
  const result=new Set(previous.filter(id=>eligible.includes(id)));
  for(const id of range)checked?result.add(id):result.delete(id);
  return {ids:eligible.filter(id=>result.has(id)),anchor:key};
}
export function bulkStatusPlan(rows,ids,nextStatus){
  if(!editableStatus(nextStatus))return [];
  const selected=new Set(ids);
  return rows.filter(row=>selected.has(campaignSelectionKey(row))&&canControlCampaign(row)&&row.configuredStatus!==nextStatus);
}

// Existing backend limits control attempts to 30/min. Pace new starts at least
// 2.1 seconds apart; never retry an uncertain mutation. Stop at the first error.
export async function executeCampaignStatusBatch({rows,nextStatus,employeeId,send,shouldContinue,onProgress,now=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),spacingMs=2100}){
  const targets=bulkStatusPlan(rows,rows.map(campaignSelectionKey),nextStatus);
  let confirmed=0,lastStart=null,failure=null,stopped=false;
  for(const row of targets){
    if(lastStart!==null){
      const delay=Math.max(0,spacingMs-(now()-lastStart));
      if(delay)await wait(delay);
    }
    if(!shouldContinue()){stopped=true;break;}
    const command=campaignCommand({row,employeeId,action:'status'});
    if(command.nextStatus!==nextStatus)throw Error('Trạng thái yêu cầu không hợp lệ.');
    onProgress({confirmed,total:targets.length,activeKey:campaignSelectionKey(row)});
    lastStart=now();
    try{await send(command,row);confirmed++;}
    catch(error){failure={row,error};break;}
    onProgress({confirmed,total:targets.length,activeKey:''});
  }
  return {confirmed,total:targets.length,failure,stopped,notSent:targets.length-confirmed-(failure?1:0)};
}
