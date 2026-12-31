/* Bản 1.10.43 (anh Trí 19/12/2026): "nhân viên đánh giá đơn điệu, chưa hữu dụng, chưa tạo động lực ... nhìn vào là biết bước tiếp làm gì";
   "bớt đi từ ngữ mà thay vào là hình ảnh trực quan và tính tương tác".
   - Trang Hôm nay thành bảng điều khiển: một thẻ "Bước tiếp theo" bấm làm ngay, vòng KPI có mốc lên hạng, chuỗi ngày nhận nhiệm vụ đúng giờ,
     lịch chấm màu cả tháng, sản phẩm tháng, dải 7 ngày tới; người quản lý: thanh từng người, tiến độ sản phẩm từng dự án, duyệt và nghiệm thu tại chỗ;
     vinh danh: 3 người dẫn đầu KPI, tin nghiệm thu Đạt tốt.
   - Hộp nhắc việc toàn chữ đổi thành các ô số bấm được; Công việc mở đúng thẻ đang có việc; Nhận nhiệm vụ bỏ khung trùng, lịch sử thành lịch tháng;
     KPI có thang xếp loại và gợi ý cách tăng điểm. */
VP.dash={};
const DB_IC = {
  flame:'<path d="M12 22c4.4 0 7-2.9 7-6.6 0-3.7-2.6-6.1-4.3-8.4-.4 2-1.5 3.3-2.7 3.9.2-3.1-1.2-6.2-4-8.9C8.3 5.6 5 8.7 5 13.6 5 18.2 7.8 22 12 22z"/>',
  office:'<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M2 21h20M8 7h4M8 11h4M8 15h4"/>',
  online:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20M9 16l-1 4M15 16l1 4"/>',
  trip:'<path d="M3 16l1.5-5A2 2 0 0 1 6.4 9.5h11.2a2 2 0 0 1 1.9 1.5L21 16v3a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H6v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><circle cx="7" cy="14.5" r="1"/><circle cx="17" cy="14.5" r="1"/>',
  pen:'<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  up:'<path d="M12 19V5M5 12l7-7 7 7"/>',
  star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  trophy:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  send:'<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
  party:'<path d="M4 20l5-14 9 9z"/><path d="M14 4v2M19 9h2M16.5 6.5l1.5-1.5M9 11l4 4"/>'
};
const dbIc = (k, s=20) => DB_IC[k]? `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DB_IC[k]}</svg>` : homeIc(k, s);
const dbData = () => vpFetch(VP.dash, TODAY, '/api/vp/viec/bang-dieu-khien');
function dbReset(){ VP.dash={}; }
/* làm mới bảng điều khiển sau mọi thao tác công việc (nộp, nghiệm thu, gia hạn) */
{ const _r=cvReset; cvReset=function(){ _r(); dbReset(); }; }
const dbInit = n => { const p=String(n||'').replace(/\([^)]*\)/g,'').trim().split(/\s+/).filter(Boolean); return ((p.length>1?p[p.length-2][0]:'')+(p.length?p[p.length-1][0]:'')).toUpperCase(); };
const dbDays = d => { const a=new Date(TODAY+'T00:00:00Z'), b=new Date(String(d).slice(0,10)+'T00:00:00Z'); return Math.round((b-a)/864e5); };
const dbDow = d => ['CN','T2','T3','T4','T5','T6','T7'][new Date(String(d).slice(0,10)+'T00:00:00Z').getUTCDay()];

/* Vòng tròn SVG: p phần trăm, màu theo lớp */
function dbRing(p, cls, inner, size=112){
  const r=44, c=2*Math.PI*r, v=Math.max(0,Math.min(100,p||0));
  return `<div class="db-ring ${cls||''}" style="width:${size}px;height:${size}px"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="${r}" class="db-ring-bg"/><circle cx="50" cy="50" r="${r}" class="db-ring-fg" stroke-dasharray="${(c*v/100).toFixed(1)} ${c.toFixed(1)}"/></svg><div class="db-ring-in">${inner}</div></div>`;
}
const dbGradeCls = g => g==='A'?'ok':g==='B'?'info':g==='C'?'warn':g&&g.length<=2?'bad':'';
/* mức xếp loại kế tiếp và số điểm còn thiếu */
function dbNext(total, grades){
  const gs=(grades||[]).slice().sort((a,b)=>a.min-b.min); const nx=gs.find(g=>g.min>total);
  return nx? {name:nx.name, need:Math.max(0.1, Math.round((nx.min-total)*10)/10)} : null;
}

/* ===== 1. Bước tiếp theo: một việc quan trọng nhất, bấm là làm ===== */
function dbHero(d){
  const W=vpW(), w=W.toLowerCase();
  if(vpNeedIn()){
    const b=[['office','office','Ở công ty'],['online','online','Làm việc online'],['congtac','trip','Đi công tác…'],['khac','pen','Khác…']];
    return `<div class="db-hero in"><div class="db-hk">Bước tiếp theo · trước ${esc(VP.st.settings.checkIn)}</div><h2>Chạm nơi làm việc hôm nay để ${esc(w)}</h2>
      <div class="db-places">${b.map(([k,i,l])=>vpPlaceBtn(k,l,'db-place',`${dbIc(i,30)}<span>${esc(l)}</span>`)||`<button class="db-place" data-act="${k==='khac'||k==='congtac'?'db-khac':'vp-quick'}" data-id="${k}">${dbIc(i,30)}<span>${esc(l)}</span></button>`).join('')}</div></div>`;
  }
  const qp=vpQuickPay(); if(qp) return qp;
  if(!d||d.error) return '';
  const me=d.me||{}, open=me.open||[], t=d.team||{};
  const taskBtns=x=>`${x.canWork?`<button class="btn primary" data-act="db-task" data-id="done|${esc(x.id)}">${dbIc('send',16)} Nộp sản phẩm</button>`:''}${x.canAskExtend?`<button class="btn" data-act="db-task" data-id="ext|${esc(x.id)}">Xin gia hạn</button>`:x.extendPending?'<span class="pill warn">Đã xin gia hạn</span>':''}<button class="btn ghost" data-act="cv-view" data-id="${esc(x.id)}">Xem chi tiết</button>`;
  const od=open.filter(x=>x.overdue);
  if(od.length){ const x=od[0], late=-dbDays(x.due);
    return `<div class="db-hero bad"><div class="db-hk">Bước tiếp theo · ${od.length>1?`1/${od.length} việc quá hạn`:'việc quá hạn'}</div><h2>${esc(x.name)}</h2>
      <div class="db-hs"><span class="db-tag bad">Trễ ${late} ngày</span>${x.deliverable?`<span>Sản phẩm: <b>${esc(x.deliverable)}</b></span>`:''}</div><div class="db-hb">${taskBtns(x)}</div></div>`; }
  const rv=t.reviewMe||[];
  if(rv.length){ const x=rv[0];
    return `<div class="db-hero warn"><div class="db-hk">Bước tiếp theo · ${rv.length} sản phẩm chờ bạn nghiệm thu</div><h2>${esc(x.name)}</h2>
      <div class="db-hs"><span class="db-av sm">${esc(dbInit(x.assignee))}</span><span><b>${esc(x.assignee)}</b> nộp ${fmtDate(x.doneDate)}</span></div>
      <div class="db-hb"><button class="btn primary" data-act="db-task" data-id="review|${esc(x.id)}">${dbIc('stamp',16)} Nghiệm thu</button><button class="btn ghost" data-act="cv-view" data-id="${esc(x.id)}">Xem sản phẩm</button></div></div>`; }
  const ap=vpCanApprove()&&VP.st.pending? vpFetch(VP.reqs,'approve','/api/vp/requests?scope=approve') : null;
  const aps=(Array.isArray(ap)?ap:[]).filter(r=>r.status==='Chờ duyệt');
  if(aps.length){ const r=aps[0], e=vpEmp(r.employeeId)||{};
    return `<div class="db-hero warn"><div class="db-hk">Bước tiếp theo · ${aps.length} đề xuất chờ bạn duyệt</div><h2>${esc(r.type)} · ${esc(e.name||'')}</h2>
      <div class="db-hs"><span>${fmtDate(r.fromAt)}${r.toAt&&String(r.toAt).slice(0,10)!==String(r.fromAt).slice(0,10)?' → '+fmtDate(r.toAt):''}${r.hours?` · ${fmtN(r.hours,1)} giờ`:r.days?` · ${fmtN(r.days,1)} ngày`:''}</span>${r.reason?`<span class="muted">${esc(r.reason)}</span>`:''}</div>
      <div class="db-hb"><button class="btn primary" data-act="vp-req-decide" data-id="${esc(r.id)}" data-a="approve">Duyệt</button><button class="btn" data-act="vp-req-decide" data-id="${esc(r.id)}" data-a="reject">Không duyệt</button><a class="btn ghost" href="#de-xuat">Xem tất cả</a></div></div>`; }
  const today=open.filter(x=>dbDays(x.due)===0);
  if(today.length){ const x=today[0];
    return `<div class="db-hero info"><div class="db-hk">Bước tiếp theo · hạn hôm nay</div><h2>${esc(x.name)}</h2>
      <div class="db-hs">${x.deliverable?`<span>Sản phẩm: <b>${esc(x.deliverable)}</b></span>`:''}</div><div class="db-hb">${taskBtns(x)}</div></div>`; }
  const nx=open.find(x=>x.due);
  return `<div class="db-hero ok"><div class="db-hk">${dbIc('party',16)} Mọi việc đang đúng hạn</div><h2>${nx?`Việc kế tiếp: ${esc(nx.name)}`:'Không có việc nào đang chờ bạn'}</h2>
    <div class="db-hs">${nx?`<span class="db-tag">Hạn ${fmtDate(nx.due)} · còn ${dbDays(nx.due)} ngày</span>`:'<span class="muted">Việc mới được giao sẽ hiện ở đây.</span>'}</div>
    <div class="db-hb">${nx?`<button class="btn" data-act="cv-view" data-id="${esc(nx.id)}">Mở việc</button>`:''}<button class="btn ghost" data-act="cv-add" data-id="|">+ Tạo việc</button></div></div>`;
}
ACT['db-khac']=k=>{ k=k||'khac'; S.f.vpmode=k; goRoute('van-phong'); setTimeout(()=>ACT['vp-quick'](k),400); };
/* thao tác trên một việc từ trang Hôm nay: lấy đủ dữ liệu của việc rồi mở đúng hộp (nộp, gia hạn, nghiệm thu) */
ACT['db-task']=async id=>{ const [a,tid]=String(id).split('|');
  try{ const d=await api('GET','/api/vp/viec/'+encodeURIComponent(tid)); VP.cvd=d; VP.cv['_d|'+tid]={rows:[d.row], resultMode:d.resultMode, trackProgress:d.trackProgress}; }
  catch(e){ return toast(errText(e),'err'); }
  ({done:'cv-done', ext:'cv-ext', review:'cv-review'})[a] && ACT[({done:'cv-done', ext:'cv-ext', review:'cv-review'})[a]](tid); };

/* ===== 2. Ba ô số liệu: KPI, chuỗi ngày, sản phẩm tháng ===== */
function dbKpi(d){
  const k=d.kpi; if(!k) return '';
  const g=k.grade||'', na=!g||g.length>2, nx=na? null : dbNext(k.total, d.grades);
  const inner=`<b>${na?'—':fmtN(k.total,1)}</b><span>${na?'chưa đủ dữ liệu':'Xếp loại '+esc(g)}</span>`;
  const parts=[['Sản phẩm',k.work],['Chuyên cần',k.att],['Tương tác',k.inter]].filter(x=>x[1]!=null);
  return `<a class="card db-stat" href="#kpi"><div class="db-sh">KPI tháng ${TODAY.slice(5,7)}<span class="db-rank" title="Thứ hạng tạm tính">#${k.rank}/${k.of}</span></div>
    <div class="db-sb">${dbRing(k.total, dbGradeCls(g), inner)}
      <div class="db-sr">${nx?`<div class="db-goal">${dbIc('up',16)} Còn <b>${fmtN(nx.need,1)}</b> điểm lên <b>${esc(nx.name)}</b></div>`:na?'':`<div class="db-goal ok">${dbIc('trophy',16)} Hạng cao nhất, giữ vững!</div>`}
        ${parts.map(([l,v])=>`<div class="db-mini"><span>${l}</span><i><em style="width:${Math.max(2,Math.min(100,v))}%"></em></i><b>${fmtN(v,0)}</b></div>`).join('')}</div></div></a>`;
}
function dbCal(cal, small){
  if(!cal||!cal.length) return '';
  const first=new Date(String(cal[0].d)+'T00:00:00Z').getUTCDay(), lead=(first+6)%7;
  const lbl={ok:'Đúng giờ',late:'Muộn',miss:'Không nhận',leave:'Nghỉ có phiếu',off:'Ngày nghỉ',future:'',today:'Hôm nay'};
  return `<div class="db-cal ${small?'sm':''}">${['T2','T3','T4','T5','T6','T7','CN'].map(x=>`<span class="db-cw">${x}</span>`).join('')}${'<span></span>'.repeat(lead)}${cal.map(c=>`<span class="db-cd ${c.s}${c.d===TODAY?' now':''}" title="${fmtDate(c.d)}${lbl[c.s]?': '+lbl[c.s]:''}">${+String(c.d).slice(8,10)}</span>`).join('')}</div>`;
}
function dbStreak(d){
  if(!d.cal||!d.cal.length) return '';
  const ok=d.cal.filter(c=>c.s==='ok').length, late=d.cal.filter(c=>c.s==='late').length, miss=d.cal.filter(c=>c.s==='miss').length;
  const msg=d.streak>=10?'Tuyệt vời, giữ chuỗi nhé!':d.streak>=5?'Đang rất đều đặn':d.streak>0?'Tiếp tục mỗi sáng':'Bắt đầu chuỗi mới từ hôm nay';
  return `<a class="card db-stat" href="#van-phong"><div class="db-sh">${esc(vpW())} đúng giờ</div>
    <div class="db-sb"><div class="db-flame ${d.streak>0?'on':''}">${dbIc('flame',34)}<b>${d.streak}</b><span>ngày liên tiếp</span></div>
      <div class="db-sr">${dbCal(d.cal,true)}<div class="db-leg"><span class="ok">${ok} đúng giờ</span>${late?`<span class="late">${late} muộn</span>`:''}${miss?`<span class="miss">${miss} không nhận</span>`:''}</div></div></div>
    <div class="db-foot">${msg}</div></a>`;
}
function dbProducts(d){
  const m=(d.me||{}).month||{};
  if(!m.total&&!(d.me||{}).open?.length) return `<a class="card db-stat" href="#cong-viec"><div class="db-sh">Sản phẩm tháng ${TODAY.slice(5,7)}</div>
    <div class="db-sb">${dbRing(0,'info',`<b>0</b><span>sản phẩm</span>`)}<div class="db-sr"><div class="db-kv" style="display:block">Tháng này bạn chưa được giao sản phẩm.</div>
      <div class="db-kv" style="display:block;color:var(--accent);font-weight:600">Mở Công việc ›</div></div></div></a>`;
  const pct=m.total? Math.round(m.done*100/m.total) : 0;
  return `<a class="card db-stat" href="#cong-viec"><div class="db-sh">Sản phẩm tháng ${TODAY.slice(5,7)}</div>
    <div class="db-sb">${dbRing(pct,'info',`<b>${m.done}/${m.total}</b><span>đã nộp</span>`)}
      <div class="db-sr"><div class="db-kv"><span class="db-dot good"></span>Đạt tốt<b>${m.good}</b></div><div class="db-kv"><span class="db-dot ok"></span>Đúng hạn<b>${m.onTime}/${m.done}</b></div>
        <div class="db-kv"><span class="db-dot warn"></span>Chờ nghiệm thu<b>${d.me.waiting}</b></div><div class="db-kv"><span class="db-dot bad"></span>Quá hạn<b>${d.me.overdue}</b></div></div></div></a>`;
}

/* ===== 3. Dải 7 ngày tới: việc theo hạn, quá hạn ở cột đầu ===== */
function dbWeek(d){
  const open=(d.me||{}).open||[]; if(!open.length) return '';
  const cols=[]; const od=open.filter(x=>x.overdue);
  if(od.length) cols.push({k:'od', h:'Quá hạn', sub:'', xs:od});
  for(let i=0;i<7;i++){ const dt=new Date(Date.parse(TODAY+'T00:00:00Z')+i*864e5).toISOString().slice(0,10);
    cols.push({k:i===0?'td':'', h:i===0?'Hôm nay':dbDow(dt), sub:dt.slice(8,10)+'/'+dt.slice(5,7), xs:open.filter(x=>String(x.due||'').slice(0,10)===dt)}); }
  const later=open.filter(x=>x.due&&dbDays(x.due)>6).length;
  return `<div class="card db-card"><div class="hm-ch"><h2>7 ngày tới</h2><a class="small" href="#cong-viec">${later?`+${later} việc sau đó · `:''}Tất cả việc ›</a></div>
    <div class="db-week">${cols.map(c=>`<div class="db-wc ${c.k}${c.xs.length?'':' empty'}"><div class="db-wh"><b>${c.h}</b><span>${c.sub}</span>${c.xs.length?`<i>${c.xs.length}</i>`:''}</div>
      ${c.xs.map(x=>`<button class="db-chip ${x.overdue?'bad':c.k==='td'?'warn':''}" data-act="cv-view" data-id="${esc(x.id)}" title="${esc(x.name)}"><span>${esc(x.name)}</span></button>`).join('')}</div>`).join('')}</div></div>`;
}

/* ===== 4. Phần quản lý: từng người, dự án, duyệt nhanh ===== */
function dbPeople(d){
  const t=d.team; if(!t||!(t.people||[]).length) return '';
  const max=Math.max(1,...t.people.map(p=>p.open+p.review+p.done));
  return `<div class="card db-card"><div class="hm-ch"><h2>${VP.st.perms.att?'Công ty':'Phòng'}: việc từng người</h2><span class="db-leg"><span class="done">Xong tháng</span><span class="open">Đang làm</span><span class="rv">Chờ nghiệm thu</span><span class="od">Quá hạn</span></span></div>
    <div class="db-people">${t.people.map(p=>{ const w=n=>(n*100/max).toFixed(1)+'%', run=p.open-p.overdue;
      return `<button class="db-pr" data-act="db-person" data-id="${esc(p.name)}"><span class="db-av">${esc(dbInit(p.name))}</span><span class="db-pn">${esc(p.name)}</span>
        <span class="db-bar">${p.done?`<i class="done" style="width:${w(p.done)}">${p.done}</i>`:''}${run?`<i class="open" style="width:${w(run)}">${run}</i>`:''}${p.review?`<i class="rv" style="width:${w(p.review)}">${p.review}</i>`:''}${p.overdue?`<i class="od" style="width:${w(p.overdue)}">${p.overdue}</i>`:''}</span></button>`; }).join('')}</div></div>`;
}
ACT['db-person']=n=>{ S.f.cvs='dept'; S.f.cvt='open'; S.f.cvq=n; goRoute('cong-viec'); };
function dbProjects(d){
  const ps=(d.team||{}).projects||[]; if(!ps.length) return '';
  return `<div class="card db-card"><div class="hm-ch"><h2>Sản phẩm theo dự án</h2><a class="small" href="#tong-quan">Tổng quan dự án ›</a></div>
    <div class="db-projs">${ps.map(p=>{ const a=p.total?p.accepted*100/p.total:0, r=p.total?p.review*100/p.total:0;
      return `<button class="db-pj" data-act="db-proj" data-id="${esc(p.id)}"><span class="db-pjn">${esc(p.name)}</span><span class="db-pjs"><b>${p.accepted}/${p.total}</b> nghiệm thu${p.overdue?` <span class="db-tag bad">${p.overdue} quá hạn</span>`:''}</span>
        <span class="db-pbar"><i class="ok" style="width:${a.toFixed(1)}%"></i><i class="rv" style="width:${r.toFixed(1)}%"></i></span></button>`; }).join('')}</div></div>`;
}
ACT['db-proj']=id=>{ S.f.cvs=(VP.dash[TODAY]||{}).team? 'all' : 'duoc'; S.f.cvt='open'; S.f.cvp=id; S.f.cvq=''; goRoute('cong-viec'); };
function dbApprove(d){
  const rv=((d.team||{}).reviewMe||[]).slice(1,4);
  const ap=vpCanApprove()&&VP.st.pending? vpFetch(VP.reqs,'approve','/api/vp/requests?scope=approve') : null;
  const aps=(Array.isArray(ap)?ap:[]).filter(r=>r.status==='Chờ duyệt');
  const first=!((d.me||{}).open||[]).some(x=>x.overdue) && !vpNeedIn() && !vpQuickPay();
  const reqs=aps.slice(first&&!((d.team||{}).reviewMe||[]).length?1:0, 4);
  if(!rv.length&&!reqs.length) return '';
  return `<div class="card db-card"><div class="hm-ch"><h2>Chờ bạn xử lý</h2><a class="small" href="#de-xuat">Đề xuất ›</a></div><div class="db-todo">
    ${rv.map(x=>`<div class="db-ti"><span class="db-av sm">${esc(dbInit(x.assignee))}</span><span class="db-tt"><b>${esc(x.name)}</b><span>${esc(x.assignee)} nộp ${fmtDate(x.doneDate)}</span></span><button class="btn sm primary" data-act="db-task" data-id="review|${esc(x.id)}">Nghiệm thu</button></div>`).join('')}
    ${reqs.map(r=>{ const e=vpEmp(r.employeeId)||{}; return `<div class="db-ti"><span class="db-av sm">${esc(dbInit(e.name))}</span><span class="db-tt"><b>${esc(r.type)} · ${esc(e.name||'')}</b><span>${fmtDate(r.fromAt)}${r.hours?` · ${fmtN(r.hours,1)} giờ`:r.days?` · ${fmtN(r.days,1)} ngày`:''}</span></span>
      <button class="btn sm primary" data-act="vp-req-decide" data-id="${esc(r.id)}" data-a="approve">Duyệt</button><button class="btn sm ghost" data-act="vp-req-decide" data-id="${esc(r.id)}" data-a="reject" aria-label="Không duyệt">✕</button></div>`; }).join('')}</div></div>`;
}

/* ===== 5. Vinh danh: 3 người dẫn đầu KPI, tin nghiệm thu Đạt tốt ===== */
function dbFame(d){
  const top=d.top||[], feed=(d.feed||[]).filter(f=>f.good).slice(0,4);
  if(!top.length&&!feed.length) return '';
  const pod=[top[1],top[0],top[2]];
  return `<div class="card db-card db-fame"><div class="hm-ch"><h2>${dbIc('trophy',18)} Vinh danh tháng ${TODAY.slice(5,7)}</h2><a class="small" href="#kpi">Bảng KPI ›</a></div>
    ${top.length?`<div class="db-pod">${pod.map((p,i)=>p?`<div class="db-pd p${[2,1,3][i]}${p.self?' me':''}"><span class="db-av lg">${esc(dbInit(p.name))}</span><b>${esc(homeFirstName(p.name))}</b><span>${fmtN(p.total,1)} điểm</span><i>${[2,1,3][i]}</i></div>`:'<div></div>').join('')}</div>`:''}
    ${feed.length?`<div class="db-feed">${feed.map(f=>`<div class="db-fi"><span class="db-star">${dbIc('star',16)}</span><span><b>${esc(f.who)}</b> được nghiệm thu <b class="good">Đạt tốt</b>: ${esc(f.task)}</span></div>`).join('')}</div>`:''}</div>`;
}

VIEWS['trang-chu']=()=>{
  if(S._lastRoute!=='trang-chu'){ if(VP.td) VP.td={}; dbReset(); if(VP.reqs) delete VP.reqs.approve; if(typeof nhReset==='function' && VP.nh && VP.nh[TODAY] && !VP.nh[TODAY].error) nhReset(); }
  if(!VP.st){ if(!VP.loading&&!VP.err) vpLoad(); return homeHead()+(VP.err? vpWait() : '<div class="empty">Đang tải…</div>'); }
  if(S._landing){ S._landing=0; if(vpNeedIn()){ setTimeout(()=>{ location.hash='van-phong'; },0); return '<div class="empty">Đang mở trang '+esc(vpW())+'…</div>'; } }
  const d=dbData();
  const hero=dbHero(d);
  if(d===null) return `<div class="hm">${homeHead()}${hero}<div class="empty">Đang tải…</div></div>`;
  if(d.error) return `<div class="hm">${homeHead()}${hero}<div class="alert bad">${esc(d.error)}</div></div>`;
  const team=homeTeam().replace(/<a class="hm-row warn" href="#de-xuat"[\s\S]*?<\/a>/,''), mgr=dbPeople(d)+dbProjects(d);
  const tiles=`<div class="card hm-card db-tilecard"><div class="hm-ch"><h2>Lối tắt</h2></div>${homeTiles()}</div>`;
  return `<div class="hm db">${homeHead()}${hero}
    <div class="db-stats">${dbKpi(d)}${dbStreak(d)}${dbProducts(d)}</div>
    <div class="hm-grid"><div class="hm-main">${typeof dbWhere==='function'?dbWhere():''}${dbWeek(d)}${mgr}${homeMsgs()}</div>
      <div class="hm-side">${team}${dbApprove(d)}${dbFame(d)}${homeProj()}${tiles}</div></div></div>`;
};

/* ===== Hộp nhắc việc toàn chữ → ô số bấm được ===== */
{ const _rh=cvRemindHTML;
  cvRemindHTML=function(n, full, home){
    if(!n||n.error) return '';
    const t=n.team||{}, chips=[];
    const c=(cls,num,lbl,act,id)=>`<button class="db-nc ${cls}" data-act="${act}" data-id="${esc(id)}"><b>${num}</b><span>${lbl}</span></button>`;
    if(n.overdue.length) chips.push(c('bad',n.overdue.length,'việc quá hạn','cv-goto','duoc|overdue'));
    if(n.soon.length) chips.push(c('warn',n.soon.length,`sắp đến hạn (${n.remindDays} ngày)`,'cv-goto','duoc|open'));
    if(t.overdue) chips.push(c('bad',t.overdue,'quá hạn của phòng','cv-goto','dept|overdue'));
    if(t.review) chips.push(c('warn',t.review,'chờ bạn nghiệm thu','cv-goto','giao|review'));
    if(t.confirm) chips.push(c('',t.confirm,'việc tự tạo chờ xác nhận','cv-goto','all|confirm'));
    if(n.kpi && !home && n.kpi.grade && n.kpi.grade.length<=2){ const ok=n.kpi.total>=n.kpi.targetMin;
      chips.push(`<a class="db-nc ${ok?'ok':''}" href="#kpi"><b>${fmtN(n.kpi.total,1)}</b><span>KPI tạm tính · ${esc(n.kpi.grade)}${ok?'':` · cần ${fmtN(n.kpi.targetMin)} lên ${esc(n.kpi.target)}`}</span></a>`); }
    if(!chips.length) return full? `<div class="db-ncs"><span class="db-nc ok">${dbIc('check',18)}<span>Không có việc quá hạn hay sắp đến hạn</span></span></div>` : '';
    return `<div class="db-ncs cv-remind">${chips.join('')}</div>`;
  };
}

/* ===== Công việc: mở đúng thẻ đang có việc (Được giao thường là nơi có việc thật) ===== */
{ const _cv=VIEWS['cong-viec'];
  VIEWS['cong-viec']=()=>{
    if(VP.st && !S.f.cvs){ const d=cvData(); if(d&&d.counts){ const c=d.counts; const k=c.my?'my':c.duoc?'duoc':c.giao?'giao':'my'; S.f.cvs=k; if(k!=='my') return VIEWS['cong-viec'](); } }
    return _cv();
  };
}

/* ===== Nhận nhiệm vụ (anh Trí 28/12/2026: "dài dòng không cần thiết"): trang chỉ còn hai phần, hôm nay đã nhận chưa và tháng này ra sao.
   Lời chúc, đồng hồ, KPI, nhắc việc, đề xuất gần đây, bật nhắc: đã có ở Hôm nay, Đề xuất, Nhắc nhở nên không lặp lại.
   Đơn vị dùng Điểm danh vào/ra giữ trang cũ, thêm lịch tháng. ===== */
const VP_HIST='<div class="card" style="margin-top:12px"><div class="toolbar" style="justify-content:space-between"><h2 style="margin:0">Lịch sử ';
function vpTodayCard(){
  const st=VP.st, me=st.me, a=st.attendance, d=st.day||{}, w=vpW().toLowerCase();
  const line=(cls,ic,txt)=>`<div class="card vp-now ${cls}" role="status">${dbIc(ic,22)}<div class="vp-now-t">${txt}</div></div>`;
  if(!me) return line('','pen',`Tài khoản chưa gắn với hồ sơ nhân sự nên chưa ${esc(w)} được. Liên hệ người quản lý nhân sự.`);
  if(!me.attendance) return line('','check',`Hồ sơ của bạn không cần ${esc(w)}.`);
  const half=d.kind==='half'? ' '+pill('Làm nửa ngày','info') : '';
  if(a&&a.inAt){
    const tasks=a.taskNames? `<ul>${a.taskNames.split('\n').map(n=>`<li>${esc(n)}</li>`).join('')}</ul>` : '';
    return `<div class="card vp-now ok vp-done" role="status">${dbIc('check',22)}<div class="vp-now-t"><b>Đã ${esc(w)} lúc ${vpHM(a.inAt)}</b> ${vpPlacePill(a.inPlace)}${a.lateMinutes>0?' '+pill('Muộn '+vpMins(a.lateMinutes),'bad'):''}${half}${a.site?`<div class="small muted">${esc(a.site)}</div>`:''}${a.note?`<div class="small">${esc(a.note)}</div>`:''}${tasks}</div></div>
    ${st.settings.dailyTasks===false?'':`<div class="card vp-res"><label for="vp_result">Kết quả hôm nay</label><textarea id="vp_result" rows="2" maxlength="1000" placeholder="Không bắt buộc">${esc(S.f.vpres!=null?S.f.vpres:(a.result||''))}</textarea>
      <div class="toolbar"><button class="btn sm" data-act="vp-result">${a.result?'Cập nhật':'Lưu'}</button>${a.resultAt?`<span class="small muted">Đã lưu lúc ${vpHM(a.resultAt)}</span>`:''}</div></div>`}`;
  }
  if(d.canCheck===false) return line('off','party',`<b>${esc(d.greeting||'Hôm nay là ngày nghỉ')}</b>`);
  if(!S.f.vpopen) return vpQuickIn();
  /* bấm "Khác…", "Đi công tác…": một khung duy nhất để ghi nội dung, địa điểm; đổi nơi làm trong khung thì khung vẫn mở (vpopen tách khỏi vpmode) */
  const md=S.f.vpmode||'khac';
  return `<div class="card"><div class="vp-mode" role="radiogroup" aria-label="Hôm nay làm việc ở đâu">${[['office','Ở công ty'],['online','Làm việc online'],['congtac','Đi công tác'],['khac','Khác']].map(([k,l])=>{ const g=vpGate(k); return g? `<label class="place-lock" title="${esc(g.msg||'')}"><input type="radio" name="vp_mode" value="${k}" disabled> ${l}<span class="place-why">Cần đề xuất đã duyệt</span></label>` : `<label><input type="radio" name="vp_mode" value="${k}" ${md===k?'checked':''}> ${l}</label>`; }).join('')}</div>
    <div class="fld" id="vp_note_box" style="margin:8px 0;${md==='khac'?'':'display:none'}"><label for="vp_note">Nội dung công việc hôm nay</label><textarea id="vp_note" rows="2" maxlength="500" style="width:100%" placeholder="Ví dụ: họp với khách hàng tại trụ sở khách hàng">${esc(S.f.vpnote||'')}</textarea></div>
    <div class="fld" id="vp_place_box" style="margin:8px 0;${md==='congtac'?'':'display:none'}"><label for="vp_place">Địa điểm công tác</label><input id="vp_place" maxlength="150" autocomplete="off" style="width:100%" placeholder="Ví dụ: UBND xã Châu Thành" value="${esc(S.f.vpplace!=null?S.f.vpplace:(d.tripPlace||''))}"></div>
    ${st.settings.dailyTasks===false?'':vpTaskPick()}
    <div class="vp-btns"><button class="btn primary vp-big" data-act="vp-check" data-id="in">${esc(vpW())}</button></div></div>`;
}
function vpMonthCard(){
  const st=VP.st, me=st.me, W=vpW(), w=W.toLowerCase(), m=vpMonth(), cur=m===TODAY.slice(0,7);
  const mine=vpFetch(VP.att, 'me|'+m, `/api/vp/attendance?month=${m}&employeeId=${encodeURIComponent(me.id)}`);
  const rows=Array.isArray(mine)? mine.slice().sort((x,y)=>String(y.date).localeCompare(String(x.date))) : [];
  const late=rows.filter(x=>x.lateMinutes>0), d=dbData(), cal=cur&&d&&!d.error&&d.cal? d.cal : [], miss=cal.filter(c=>c.s==='miss').length, L=st.leave;
  const n=(v,l,c)=>`<span class="${c||''}"><b>${v}</b> ${l}</span>`;
  const sum=mine===null? '' : `<div class="vp-sum">${n(rows.length,'ngày đã nhận')}${late.length?n(late.length,'lần muộn ('+vpMins(late.reduce((s,x)=>s+x.lateMinutes,0))+')','late'):''}${miss?n(miss,'ngày không nhận','miss'):''}${L.from?`<span>có phép từ ${fmtDate(L.from)}</span>`:n(fmtN(L.left,1),'ngày phép còn lại')}</div>`;
  const has=k=>cal.some(c=>c.s===k), leg=[['ok','Đúng giờ'],['late','Muộn'],['miss','Không nhận'],['leave','Nghỉ có phiếu']].filter(x=>has(x[0]));
  return `<div class="card db-card db-vpcal"><div class="vp-mh">${sum||'<span></span>'}${monthSel('vpm', m)}</div>
    ${cal.length?dbCal(cal)+`<div class="db-leg">${leg.map(([k,l])=>`<span class="${k}">${l}</span>`).join('')}</div>`:''}
    <details class="vp-hist" ${S.f.vphist||!cur?'open':''}><summary>Lịch sử ${esc(w)}</summary>${mine===null? '<div class="empty">Đang tải…</div>' : mine.error? `<div class="alert bad">${esc(mine.error)}</div>` : table([
      {h:'Ngày', f:x=>`${['CN','T2','T3','T4','T5','T6','T7'][new Date(x.date).getDay()]} ${fmtDate(x.date)}`},
      {h:'Giờ nhận', f:x=>vpHM(x.inAt)+(x.lateMinutes>0?` <span class="small" style="color:var(--red)">+${x.lateMinutes}′</span>`:'')},
      {h:'Nơi làm việc', f:x=>vpPlacePill(x.inPlace)+(x.site?`<div class="small muted">${esc(x.site)}</div>`:'')},
      {h:'Ghi chú', f:x=>esc(x.note||'')}], rows, {empty:'Chưa có '+esc(w)+' trong tháng.', pk:'vpme'})}</details></div>`;
}
/* giữ trạng thái mở/đóng lịch sử khi trang vẽ lại (sự kiện toggle không nổi bọt nên nghe ở pha bắt) */
document.addEventListener('toggle', e=>{ if(e.target.classList&&e.target.classList.contains('vp-hist')&&vpMonth()===TODAY.slice(0,7)) S.f.vphist=e.target.open; }, true);
function vpSimplePage(){
  const st=VP.st, me=st.me; vpInbox(); const ib=VP.ib;
  const reqs=vpFetch(VP.reqs, 'mine', '/api/vp/requests?scope=mine'), wait=(Array.isArray(reqs)?reqs:[]).filter(r=>r.status==='Chờ duyệt').length;
  const fb=st.payConfirm&&st.payConfirm.feedbackStatus==='Chờ xử lý';
  return `<div class="head"><div class="grow"><h1>${esc(vpW())}</h1></div><div class="toolbar">${wait?`<a class="btn ghost" href="#de-xuat">${wait} đề xuất chờ duyệt</a>`:''}<button class="btn" data-act="vp-req-new">+ Tạo đề xuất</button></div></div>
  ${vpTodayCard()}${vpQuickPay()}${fb?`<div class="alert info">Kiến nghị lương tháng ${esc(st.payConfirm.month.slice(5))} đang chờ trả lời.</div>`:''}
  ${ib&&ib.important.length?`<div class="alert bad"><b>Thông báo chưa xem:</b> ${ib.important.map(n=>`<a href="#" data-act="nt-open" data-id="${esc(n.id)}">${esc(n.title)}</a>`).join(' · ')}</div>`:''}
  ${ib?vpMonthlyCard(ib.monthly):''}${me&&me.attendance?vpMonthCard():''}`;
}
{ const _vp=VIEWS['van-phong'];
  VIEWS['van-phong']=()=>{
    if(VP.st && vpSimple()) return `<div class="vp-page">${vpSimplePage()}</div>`;
    const html=_vp(); if(!VP.st) return html;
    const d=dbData();
    if(d&&!d.error&&d.cal&&d.cal.length && vpMonth()===TODAY.slice(0,7)){
      const cal=`<div class="card db-card db-vpcal"><div class="hm-ch"><h2>Tháng ${TODAY.slice(5,7)}: ${d.streak} ngày đúng giờ liên tiếp</h2><span class="db-leg"><span class="ok">Đúng giờ</span><span class="late">Muộn</span><span class="miss">Không nhận</span><span class="leave">Nghỉ có phiếu</span></span></div>${dbCal(d.cal)}</div>`;
      const i=html.indexOf(VP_HIST); return i>=0? html.slice(0,i)+cal+html.slice(i) : html+cal;
    }
    return html;
  };
}

/* ===== KPI: thang xếp loại có vị trí của mình, gợi ý cách tăng điểm ===== */
{ const _kh=kpiHero;
  kpiHero=function(d, k, rmK){
    const h=_kh(d, k, rmK), r=(d.rows||[]).find(x=>x.self); if(!h||!r||r.total==null||!(r.grade||'').length||r.grade.length>2) return h;
    const gs=(k.grades||[]).slice().sort((a,b)=>a.min-b.min); if(!gs.length) return h;
    const nx=dbNext(r.total, gs.map(g=>({name:g.name,min:g.min})));
    const tips=[]; const lim=v=>v!=null&&v<80;
    if(rmK){ if(lim(r.work)) tips.push(['send','Nộp sản phẩm đúng hạn, đủ tiêu chí để được Đạt tốt']);
      if(lim(r.interact)) tips.push(['pen','Mỗi ngày làm việc cập nhật ít nhất một lần (trao đổi, nộp, đề xuất)']);
      if(lim(r.attendance)) tips.push(['check',`${vpW()} trước ${VP.st.settings.checkIn}, nghỉ thì gửi đề xuất trước`]); }
    const ladder=`<div class="card db-ladder"><div class="db-lt">${nx?`${dbIc('up',18)} Còn <b>${fmtN(nx.need,1)}</b> điểm nữa để lên <b>${esc(nx.name)}</b>`:`${dbIc('trophy',18)} Bạn đang ở hạng cao nhất`}</div>
      <div class="db-lad">${gs.map((g,i)=>{ const to=i+1<gs.length? gs[i+1].min : 100; return `<div class="db-lg ${dbGradeCls(g.name)}${r.grade===g.name?' on':''}" style="flex:${Math.max(4,to-g.min)}"><b>${esc(g.name)}</b><span>${fmtN(g.min)}+</span></div>`; }).join('')}
        <i class="db-me" style="left:${Math.max(0,Math.min(100,r.total))}%"><span>${fmtN(r.total,1)}</span></i></div>
      ${tips.length?`<div class="db-tips">${tips.map(([i,t])=>`<div>${dbIc(i,16)}<span>${esc(t)}</span></div>`).join('')}</div>`:''}</div>`;
    return h+ladder;
  };
}
