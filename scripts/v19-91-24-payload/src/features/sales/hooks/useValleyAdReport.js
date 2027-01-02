import {useEffect,useRef,useState} from 'react';
import api from '../../../services/api';
import {startVisibleRefresh} from '../../dashboard-shared/visibleRefresh';
import {valleyConnectionHeaders} from '../models/valleyAdConnectionModel';
import {rememberValleySettingsBackup,valleySettingsBackupHeaders} from '../models/valleySettingsBackup';
import {validateValleyAdReport} from '../models/valleyAdCostModel';

export function useValleyAdReport({employeeId,month,today,manualRefresh,settingsRevision,connection,warmRequest=0}){
  const [tick,setTick]=useState(0);
  const [state,setState]=useState({key:'',status:'idle',report:null,error:''});
  const pending=useRef(false);
  const displayedKey=useRef('');
  const warmed=useRef(0);
  const key=connection&&(employeeId||warmRequest)?JSON.stringify([employeeId,month,today,settingsRevision]):'';
  const retry=()=>{if(!pending.current)setTick(n=>n+1);};
  useEffect(()=>{
    if(!key||!employeeId)return undefined;
    return startVisibleRefresh(()=>{if(!pending.current)setTick(n=>n+1);},{intervalMs:120000});
  },[key,employeeId]);
  useEffect(()=>{
    if(!key)return;
    const warm=warmRequest>warmed.current;
    if(!employeeId&&!warm)return;
    const warmParams=warm?{warm:'1'}:{};
    const controller=new AbortController();
    const headers={...valleyConnectionHeaders(connection.token,connection.selection),...valleySettingsBackupHeaders()};
    pending.current=true;
    setState(previous=>({key,status:'loading',report:previous.key===key?previous.report:null,error:'',progress:null}));
    // Fast, optional cached snapshot for a new employee/month or after F5.
    // It never starts a Meta read. Live request below always checks freshness.
    if(employeeId&&!warm&&displayedKey.current!==key){
      api.get('/sales/valley-ad-report',{params:{employeeId,month,cached:'1'},headers,signal:controller.signal,timeout:8000}).then(({data})=>{
        if(controller.signal.aborted||data?.cached!==true)return;
        const report=validateValleyAdReport(data,employeeId,month,today);
        rememberValleySettingsBackup(report);
        if(report.configured)setState(s=>s.key===key&&s.status==='loading'&&!s.report?{...s,report}:s);
      }).catch(()=>{});
    }
    // Lightweight protected progress requests: no new Meta/DB calls.
    let checking=false;
    const timer=setInterval(async()=>{
      if(controller.signal.aborted||document.hidden||checking)return;
      checking=true;
      try{
        const {data}=await api.get('/sales/valley-ad-report',{params:{employeeId,month,progress:'1',...warmParams},headers:valleyConnectionHeaders(connection.token,connection.selection),signal:controller.signal,timeout:5000});
        const p=data?.progress;
        if(!controller.signal.aborted&&p&&Number.isInteger(p.completed)&&Number.isInteger(p.total)&&p.completed>=0&&p.total>=p.completed&&p.total>0)
          setState(s=>s.key===key&&s.status==='loading'?{...s,progress:p}:s);
      }catch{/* progress is optional; never block the report */}
      finally{checking=false;}
    },warm?3000:5000);
    api.get('/sales/valley-ad-report',{params:{employeeId,month,...warmParams},headers,signal:controller.signal,timeout:95000}).then(({data})=>{
      if(controller.signal.aborted)return;
      const report=validateValleyAdReport(data,employeeId,month,today);
        rememberValleySettingsBackup(report);
      if(report.configured)displayedKey.current=key;
      if(warm)warmed.current=warmRequest;
      const warmCount=report.warmed&&Number.isInteger(report.accountCount)&&report.accountCount>0?report.accountCount:null;
      setState({key,status:report.configured?'ready':report.future?'future':warmCount?'warmed':'unconfigured',report:report.configured?report:null,accountCount:warmCount,error:'',progress:null});
    }).catch(error=>{
      if(controller.signal.aborted)return;
      const status=error?.response?.status;
      setState(previous=>({key,status:'error',report:previous.key===key&&status!==401&&status!==403?previous.report:null,progress:null,error:status===401||status===403?'Chưa có quyền xem chi phí Facebook Ads.':status===404?'Backend chưa cập nhật báo cáo Facebook Ads.':error?.response?.data?.message||error?.message||'Không tải được báo cáo Facebook.'}));
    }).finally(()=>{
      clearInterval(timer);
      if(!controller.signal.aborted)pending.current=false;
    });
    return()=>{clearInterval(timer);controller.abort();pending.current=false;};
  },[key,employeeId,month,today,tick,manualRefresh,connection,warmRequest]);
  const current=key&&state.key===key?state:{status:key&&(employeeId||warmRequest>warmed.current)?'loading':employeeId&&!connection?'local-unconfigured':'idle',report:null,error:'',progress:null};
  return {...current,retry};
}
