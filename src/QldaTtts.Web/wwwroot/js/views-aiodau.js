/* Bản 1.10.46 (anh Trí 25/12/2026): bảng "Ai ở đâu" cho mọi thành viên: hôm nay (hoặc ngày chọn) ai ở công ty, online, công tác ở đâu, nghỉ;
   xem cả tuần để biết trước lịch đi, dễ điều phối và phối hợp. Đi muộn, kết quả, loại nghỉ chỉ người quản lý thấy. */
EXTRA_ROUTES.push('ai-o-dau');
const aodDay = () => S.f.aod || (VP.st&&VP.st.today) || TODAY;
const aodLoad = d => { VP.td=VP.td||{}; return vpFetch(VP.td, d, '/api/vp/today?date='+d); };
const aodShift = (d,n) => { const x=new Date(d+'T00:00:00'); x.setDate(x.getDate()+n); return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'); };
const aodDow = d => ['CN','T2','T3','T4','T5','T6','T7'][new Date(d+'T00:00:00').getDay()];
/* nơi của một người trong ngày: đã nhận nhiệm vụ thì theo lượt nhận; chưa thì theo đề xuất/lịch (kể cả ngày tới) */
function aodWhere(r, day, today){
  const trip=r.requests.find(q=>q.type==='Công tác'), onl=r.requests.find(q=>q.type==='Làm việc online'), leave=r.requests.find(q=>q.type==='Nghỉ'||/^Nghỉ/.test(q.type)), cal=(r.calendar||[]).find(c=>c.kind==='Công tác')||(r.calendar||[])[0];
  const tripAt=[trip&&(trip.place||trip.title), cal&&(cal.place||cal.title)].filter(Boolean)[0]||'';
  const wait=q=>q&&q.status==='Chờ duyệt'?' (chờ duyệt)':'';
  if(r.inAt){ const p=r.place;
    if(p==='Công tác') return {k:'ct', l:'Công tác', at:r.tripPlace||tripAt+wait(trip)};
    if(p==='Làm việc online') return {k:'on', l:'Online', at:onl&&onl.place||''};
    if(p==='Khác') return {k:'kh', l:'Khác', at:r.note||''};
    return {k:'cty', l:'Ở công ty', at:''}; }
  if(leave&&leave.status==='Đã duyệt') return {k:'nghi', l:'Nghỉ', at:''};
  if(trip||(cal&&cal.kind==='Công tác')) return {k:'ct', l:'Công tác', at:tripAt+wait(trip)};
  if(onl) return {k:'on', l:'Online', at:wait(onl).trim()};
  if(leave) return {k:'nghi', l:'Nghỉ', at:'(chờ duyệt)'};
  if(cal) return {k:'kh', l:esc(cal.kind), at:cal.place||cal.title||''};
  return day<today? {k:'vang', l:'Chưa nhận', at:''} : day===today? {k:'chua', l:'Chưa nhận', at:''} : {k:'du', l:'', at:''};
}
const AOD_G=[['ct','Đi công tác','trip'],['on','Làm việc online','online'],['kh','Khác',''],['cty','Ở công ty','office'],['nghi','Nghỉ',''],['chua','Chưa nhận nhiệm vụ',''],['vang','Chưa nhận nhiệm vụ','']];
VIEWS['ai-o-dau']=()=>{
  if(!VP.st){ vpLoad(); return '<div class="empty">Đang tải…</div>'; }
  const d=aodDay(), today=(VP.st&&VP.st.today)||TODAY, wk=S.tab.aod==='tuan';
  const nav=`<div class="db-mnav"><button class="btn sm ghost" data-act="aod-go" data-id="${aodShift(d,wk?-7:-1)}" aria-label="Trước">‹</button><input type="date" data-f="aod" value="${esc(d)}" aria-label="Ngày"><button class="btn sm ghost" data-act="aod-go" data-id="${aodShift(d,wk?7:1)}" aria-label="Sau">›</button>${d!==today?`<button class="btn sm" data-act="aod-go" data-id="${today}">Hôm nay</button>`:''}</div>`;
  const head=`<div class="head"><div class="grow"><h1>Ai ở đâu</h1><p>Lịch làm việc của mọi người để điều phối, phối hợp${wk?'':' · '+aodDow(d)+' '+fmtDate(d)}</p></div>${nav}</div>
    <div class="tabs"><button class="${wk?'':'on'}" data-act="tab" data-g="aod" data-id="ngay">Trong ngày</button><button class="${wk?'on':''}" data-act="tab" data-g="aod" data-id="tuan">Cả tuần</button></div>`;
  if(wk){
    const x=new Date(d+'T00:00:00'), mon=aodShift(d, -((x.getDay()+6)%7)), days=[0,1,2,3,4,5,6].map(i=>aodShift(mon,i));
    const bs=days.map(aodLoad); if(bs.some(b=>b===null)) return head+'<div class="empty">Đang tải…</div>';
    const err=bs.find(b=>b&&b.error); if(err) return head+emptyBox(esc(err.error));
    const people=bs[0].rows.map(r=>r.employeeId), by=bs.map(b=>Object.fromEntries(b.rows.map(r=>[r.employeeId,r])));
    const cell=(b,r,day)=>{ if(!b.workday&&!(r&&r.inAt)) return '<span class="muted small">Nghỉ</span>'; if(!r) return ''; const w=aodWhere(r,day,today); return w.l? `<span class="aod-t ${w.k}">${esc(w.l)}</span>${w.at?`<div class="small muted">${esc(w.at)}</div>`:''}` : ''; };
    return head+`<div class="card" style="overflow:auto"><table class="tbl aod-wk"><thead><tr><th>Họ tên</th>${days.map(x=>`<th class="${x===today?'on':''}">${aodDow(x)} ${x.slice(8)}/${x.slice(5,7)}</th>`).join('')}</tr></thead><tbody>
      ${people.map(id=>{ const r0=by[0][id]; return `<tr><td><b style="font-weight:600">${esc(r0.name)}</b><div class="small muted">${esc(vpDeptName(r0.departmentId))}</div></td>${days.map((x,i)=>`<td class="${x===today?'on':''}">${cell(bs[i],by[i][id],x)}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>
      <p class="small muted">Ngày tới lấy theo đề xuất (công tác, online, nghỉ) và lịch công tác; ngày đã qua theo lượt nhận nhiệm vụ.</p>`;
  }
  const b=aodLoad(d); if(b===null) return head+'<div class="empty">Đang tải…</div>'; if(b.error) return head+emptyBox(esc(b.error));
  const rows=b.rows.map(r=>({r, w:aodWhere(r,d,today)}));
  const off=!b.workday?`<div class="alert info">${fmtDate(d)} là ngày nghỉ${b.dayName?' ('+esc(b.dayName)+')':''}.</div>`:'';
  const groups=AOD_G.filter(([k],i)=>AOD_G.findIndex(g=>g[1]===AOD_G[i][1])===i).map(([k,l,icn])=>{ const ks=AOD_G.filter(g=>g[1]===l).map(g=>g[0]); const xs=rows.filter(x=>ks.includes(x.w.k)); return {k,l,xs}; }).filter(g=>g.xs.length);
  const chip=({r,w})=>`<div class="aod-p">${`<span class="av" aria-hidden="true">${esc(initials(r.name))}</span>`}<div class="aod-pt"><b>${esc(r.name)}</b><span class="small muted">${esc(vpDeptName(r.departmentId))}${r.inAt?' · '+vpHM(r.inAt):''}${r.see&&r.late>0?` · <span style="color:var(--red)">muộn ${r.late}′</span>`:''}</span>
      ${w.at?`<span class="aod-at">${w.k==='ct'?'📍 ':''}${esc(w.at)}</span>`:''}${r.tasks&&r.tasks.length?`<span class="small">${r.tasks.slice(0,2).map(esc).join('; ')}</span>`:''}</div></div>`;
  return head+off+`<div class="aod-sum">${groups.map(g=>`<span class="aod-t ${g.k}">${esc(g.l)} <b>${g.xs.length}</b></span>`).join('')}</div>`
    +groups.map(g=>`<section class="card aod-g"><h2 class="aod-h"><span class="aod-t ${g.k}">${esc(g.l)}</span> <span class="muted small">${g.xs.length} người</span></h2><div class="aod-ps">${g.xs.map(chip).join('')}</div></section>`).join('')
    +(b.full?`<p class="small"><a href="#diem-danh" data-act="aod-full">Xem chi tiết giờ nhận, việc và kết quả (người quản lý) ›</a></p>`:'');
};
ACT['aod-go']=d=>{ S.f.aod=d; render(); };
ACT['aod-full']=()=>{ S.tab.dd='hom-nay'; S.f.tdd=aodDay(); goRoute('diem-danh'); };
/* Bản 1.10.47 (anh Trí 25/12): "Ai ở đâu" đặt ngay trên trang Hôm nay để nhìn là biết tức thời */
function dbWhere(){
  if(!VP.st || !((VP.st.settings&&VP.st.settings.todayPublic)||vpCanAttAll())) return '';
  const today=VP.st.today||TODAY; VP.td=VP.td||{}; const b=vpFetch(VP.td, today, '/api/vp/today?date='+today);
  const head=`<div class="hm-ch"><h2>Ai ở đâu hôm nay</h2><a class="small" href="#ai-o-dau">Cả tuần ›</a></div>`;
  if(b===null) return `<div class="card db-card db-aod">${head}<div class="empty">Đang tải…</div></div>`;
  if(b.error) return '';
  if(!b.workday && !b.rows.some(r=>r.inAt)) return `<div class="card db-card db-aod">${head}<div class="small muted">Hôm nay là ngày nghỉ${b.dayName?' ('+esc(b.dayName)+')':''}.</div></div>`;
  const rows=b.rows.map(r=>({r, w:aodWhere(r,today,today)}));
  const gs=AOD_G.filter(([k],i)=>AOD_G.findIndex(g=>g[1]===AOD_G[i][1])===i).map(([k,l])=>{ const ks=AOD_G.filter(g=>g[1]===l).map(g=>g[0]); return {k,l,xs:rows.filter(x=>ks.includes(x.w.k))}; }).filter(g=>g.xs.length);
  const nm=({r,w})=>`<span class="db-aod-n" title="${esc(vpDeptName(r.departmentId))}"><span class="av" aria-hidden="true">${esc(initials(r.name))}</span><span><b>${esc(r.name)}</b>${w.at?`<i>${w.k==='ct'?'📍 ':''}${esc(w.at)}</i>`:''}</span></span>`;
  return `<div class="card db-card db-aod">${head}${gs.map(g=>`<div class="db-aod-r"><span class="aod-t ${g.k}">${esc(g.l)} <b>${g.xs.length}</b></span><div class="db-aod-ns">${g.xs.map(nm).join('')}</div></div>`).join('')}</div>`;
}
