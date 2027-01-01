import {useEffect,useState} from 'react';
import api from '../../../services/api';
import {startVisibleRefresh} from '../../dashboard-shared/visibleRefresh';
import {validateValleyAdReport} from '../models/valleyAdCostModel';

export function useValleyAdReport({employeeId,month,today,manualRefresh,settingsRevision}){
  const [tick,setTick]=useState(0);
  const [state,setState]=useState({key:'',status:'idle',report:null,error:''});
  const key=employeeId?JSON.stringify([employeeId,month,today,settingsRevision]):'';
  const retry=()=>setTick(n=>n+1);
  useEffect(()=>{
    if(!key)return undefined;
    return startVisibleRefresh(()=>setTick(n=>n+1),{intervalMs:120000});
  },[key]);
  useEffect(()=>{
    if(!key)return;
    const controller=new AbortController();
    setState(previous=>({key,status:'loading',report:previous.key===key?previous.report:null,error:''}));
    api.get('/sales/valley-ad-report',{params:{employeeId,month},signal:controller.signal,timeout:80000}).then(({data})=>{
      if(controller.signal.aborted)return;
      const report=validateValleyAdReport(data,employeeId,month,today);
      setState({key,status:report.configured?'ready':report.future?'future':'unconfigured',report:report.configured?report:null,error:''});
    }).catch(error=>{
      if(controller.signal.aborted)return;
      const status=error?.response?.status;
      setState({key,status:'error',report:null,error:status===401||status===403?'Chưa có quyền xem chi phí Facebook Ads.':status===404?'Backend chưa cập nhật báo cáo Facebook Ads.':error?.response?.data?.message||error?.message||'Không tải được báo cáo Facebook.'});
    });
    return()=>controller.abort();
  },[key,employeeId,month,today,tick,manualRefresh]);
  const current=state.key===key?state:{status:key?'loading':'idle',report:null,error:''};
  return {...current,retry};
}
