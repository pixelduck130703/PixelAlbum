import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {calendarDays,campaignPresets,monthShift,rangeValid,shortCampaignDate} from '../models/valleyCampaignDates';
function Calendar({month,today,range,anchor,onSelect,onMonth,side}){
  const [year,m]=month.split('-').map(Number),maxYear=Number(today.slice(0,4));
  return <div className={'vcd-calendar '+side}>
    <div className="vcd-calendar-heading">
      <select aria-label={'Tháng '+(side==='left'?'lịch đầu':'lịch sau')} value={m} onChange={e=>onMonth(year+'-'+String(e.target.value).padStart(2,'0'))}>
        {Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>Tháng {i+1}</option>)}
      </select>
      <select aria-label={'Năm '+(side==='left'?'lịch đầu':'lịch sau')} value={year} onChange={e=>onMonth(e.target.value+'-'+String(m).padStart(2,'0'))}>
        {Array.from({length:maxYear-1999+1},(_,i)=>maxYear+1-i).map(y=><option key={y} value={y}>{y}</option>)}
      </select>
    </div>
    <div className="vcd-weekdays">{['T2','T3','T4','T5','T6','T7','CN'].map(d=><span key={d}>{d}</span>)}</div>
    <div className="vcd-days">{calendarDays(month).map((day,i)=>day?<button type="button" key={day} aria-label={shortCampaignDate(day)} aria-pressed={anchor?day===anchor:day===range.start||day===range.end} disabled={day>today||day<'2000-01-01'} className={(anchor?day===anchor:day===range.start||day===range.end)?'is-endpoint':!anchor&&day>range.start&&day<range.end?'is-in-range':day===today?'is-today':''} onClick={()=>onSelect(day)}>{Number(day.slice(-2))}</button>:<span key={'blank'+i}/>)}</div>
  </div>;
}
export default function ValleyCampaignDatePicker({range,today,month,onChange,disabled=false}){
  const [open,setOpen]=useState(false),[left,setLeft]=useState(range.start.slice(0,7)),[anchor,setAnchor]=useState(null),[error,setError]=useState('');
  const picker=useRef(null),trigger=useRef(null),panel=useRef(null);
  const [placement,setPlacement]=useState({above:false,maxHeight:null});
  const presets=campaignPresets(today,month);
  const selected=preset=>preset.start===range.start&&preset.end===range.end;
  const label=presets.find(([,r])=>selected(r))?.[0];
  function close(){setOpen(false);setAnchor(null);setError('');}
  useLayoutEffect(()=>{
    if(!open)return;
    function position(){
      const rect=trigger.current?.getBoundingClientRect();
      if(!rect)return;
      const below=window.innerHeight-rect.bottom-12,above=rect.top-12;
      const preferred=Math.min(430,window.innerHeight*.72);
      const flip=below<preferred&&above>below;
      setPlacement({above:flip,maxHeight:Math.max(180,Math.floor(flip?above:below))});
    }
    position();window.addEventListener('resize',position);
    return()=>window.removeEventListener('resize',position);
  },[open]);
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!picker.current?.contains(e.target))close();};
    const key=e=>{if(e.key==='Escape'){e.preventDefault();close();trigger.current?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[open]);
  function apply(r){
    if(!rangeValid(r,today)){setError('Chọn tối đa 93 ngày, không vượt hôm nay.');return;}
    close();if(!selected(r))onChange(r);trigger.current?.focus();
  }
  function choose(day){
    if(!anchor){setAnchor(day);setError('');return;}
    apply({start:day<anchor?day:anchor,end:day<anchor?anchor:day});
  }
  function jump(m){if(m>today.slice(0,7))m=today.slice(0,7);if(m<'2000-01')m='2000-01';setLeft(m);}
  return <div className="vcd-range-picker" ref={picker}>
    <button className="vcd-range-trigger" ref={trigger} type="button" aria-expanded={open} aria-haspopup="dialog" disabled={disabled} onClick={()=>{if(open)close();else{setLeft(range.start.slice(0,7));setOpen(true);}}}>
      <span aria-hidden="true" className="vcd-calendar-icon">▦</span><span>{label?label+': ':''}{shortCampaignDate(range.start)}{range.start!==range.end?' – '+shortCampaignDate(range.end):''}</span><span aria-hidden="true">⌄</span>
    </button>
    {open&&<div ref={panel} className={'vcd-range-panel'+(placement.above?' is-above':'')} style={placement.maxHeight?{maxHeight:placement.maxHeight}:undefined} role="dialog" aria-label="Chọn khoảng ngày chiến dịch">
      <div className="vcd-presets">{presets.map(([name,r])=><button key={name} type="button" className={label===name?'is-selected':''} onClick={()=>apply(r)}><span className="vcd-radio-dot"/>{name}</button>)}</div>
      <div className="vcd-calendar-area">
        <div className="vcd-calendar-nav"><button type="button" aria-label="Tháng trước" disabled={left==='2000-01'} onClick={()=>jump(monthShift(left,-1))}>‹</button><span>{anchor?'Chọn ngày kết thúc':'Chọn ngày bắt đầu và kết thúc'}</span><button type="button" aria-label="Tháng sau" disabled={left>=today.slice(0,7)} onClick={()=>jump(monthShift(left,1))}>›</button></div>
        <div className="vcd-calendars">
          <Calendar month={left} today={today} range={range} anchor={anchor} side="left" onMonth={jump} onSelect={choose}/>
          <Calendar month={monthShift(left,1)} today={today} range={range} anchor={anchor} side="right" onMonth={m=>jump(monthShift(m,-1))} onSelect={choose}/>
        </div>
        <div className="vcd-range-note"><span>{error|| (anchor?'Từ '+shortCampaignDate(anchor)+' · Chọn ngày còn lại':'Múi giờ GMT+7 · Tối đa 93 ngày')}</span><button type="button" onClick={close}>Hủy</button></div>
      </div>
    </div>}
  </div>;
}
