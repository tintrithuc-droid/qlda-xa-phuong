EXTRA_ROUTES.push('trang-chu');
/* Bản 1.10.40 (anh Trí 05/12/2026: "giao diện nhìn toàn chữ, bố trí chưa logic; màn hình đầu tiên khi đăng nhập cần ưu tiên cái gì"):
   trang "Hôm nay" là trang mở đầu cho mọi vai trò (điện thoại và máy tính). Thứ tự ưu tiên:
   1) việc phải bấm ngay (nhận nhiệm vụ, xác nhận lương)  2) việc của tôi cần làm  3) lối tắt  4) phần quản lý (phòng hôm nay, chờ duyệt)  5) dự án.
   Không còn mở thẳng bảng biểu đồ dự án cho nhân viên. */
const HOME_IC = {
  task:'<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert:'<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.5"/>',
  stamp:'<path d="M5 21h14M7 17h10l-1-5H8z"/><path d="M12 12V7a2.5 2.5 0 1 0-2.5-2.5"/>',
  doc:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  bell:'<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21a2 2 0 0 0 4 0"/>',
  coin:'<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/>',
  chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  check:'<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  team:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2a5 5 0 0 1 5.5 5.8"/>',
  proj:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 14h4M8 17h8"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  msg:'<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'
};
const homeIc = (k, s=20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${HOME_IC[k]||HOME_IC.task}</svg>`;
const HOME_KIND = {'viec-qua-han':['alert','bad','Quá hạn'],'viec-hom-nay':['clock','warn','Hạn hôm nay'],'viec-sap-han':['cal','info','Sắp đến hạn'],
  'nghiem-thu':['stamp','warn','Chờ bạn nghiệm thu'],'xac-nhan-viec':['task','warn','Chờ bạn xác nhận'],'de-xuat':['doc','warn','Đề xuất chờ duyệt'],
  'hop-dong':['proj','info','Hợp đồng dự án'],'luong':['coin','warn','Lương'],'nhan-nhiem-vu':['check','warn','Nhận nhiệm vụ']};
const homeHref = u => !u? '' : u.startsWith('/#')? u.slice(1) : u.startsWith('#')? u : u.startsWith('/')? '#'+u.slice(1) : u;
function homeFirstName(n){ const p=String(n||'').replace(/\([^)]*\)/g,'').trim().split(/\s+/).filter(Boolean); return p.length? p[p.length-1] : ''; }
function homeHello(){ const h=new Date(Date.now()+7*3600e3).getUTCHours(); return h<11? 'Chào buổi sáng' : h<14? 'Chào buổi trưa' : h<18? 'Chào buổi chiều' : 'Chào buổi tối'; }
function homeDate(){ const d=new Date(Date.now()+7*3600e3); const dow=['Chủ nhật','Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy'][d.getUTCDay()];
  return `${dow}, ${String(d.getUTCDate()).padStart(2,'0')}/${String(d.getUTCMonth()+1).padStart(2,'0')}/${d.getUTCFullYear()}`; }
function homeOn(){ return typeof VP!=='undefined' && can('van-phong') && !modHidden('diem-danh'); }

/* Đầu trang: lời chào, ngày, trạng thái hôm nay (ngày làm/nghỉ, đã nhận nhiệm vụ lúc nào, ở đâu) */
function homeHead(){
  const st=VP.st, d=(st&&st.day)||{}, off=st? !(d.value>0) : false, a=st&&st.attendance, W=vpW();
  const chips=[];
  if(st){ chips.push(`<span class="hm-chip ${off?'':'ok'}">${off? 'Ngày nghỉ'+(d.name?' · '+esc(d.name):'') : d.kind==='half'? 'Làm nửa ngày' : 'Ngày làm việc'}</span>`);
    if(st.me&&st.me.attendance&&!off) chips.push(a&&a.inAt? `<span class="hm-chip ok">${homeIc('check',14)} Đã ${esc(W.toLowerCase())} ${vpHM(a.inAt)}${a.inPlace?' · '+esc(a.inPlace==='Trong công ty'&&vpSimple()?'Ở công ty':a.inPlace):''}</span>` : `<span class="hm-chip warn">Chưa ${esc(W.toLowerCase())}</span>`); }
  return `<div class="hm-head"><div><div class="hm-date">${homeDate()}</div><h1>${homeHello()}, ${esc(homeFirstName(S.user&&S.user.name))}</h1></div><div class="hm-chips">${chips.join('')}</div></div>`;
}

/* Việc cần làm của tôi: lấy từ Nhắc nhở, gom theo loại, gấp lên đầu */
function homeTodo(skipKinds){
  const d=nhData();
  if(d===null) return `<div class="card hm-card"><div class="hm-ch"><h2>Việc cần làm</h2></div><div class="empty">Đang tải…</div></div>`;
  if(d.error) return `<div class="card hm-card"><div class="hm-ch"><h2>Việc cần làm</h2></div><div class="alert bad">${esc(d.error)}</div></div>`;
  const ord={bad:0,warn:1,info:2}; const xs=d.items.filter(x=>!skipKinds.includes(x.kind)).sort((a,b)=>(ord[a.lvl]??3)-(ord[b.lvl]??3)||String(a.due||'9').localeCompare(String(b.due||'9')));
  const max=7, shown=xs.slice(0,max);
  const row=x=>{ const k=HOME_KIND[x.kind]||['task','info','']; const tx=String(x.text||'').replace(/^[^:]{3,45}:\s+/,'');
    return `<a class="hm-row ${k[1]}" href="${esc(homeHref(x.url)||'#nhac-nho')}"><span class="hm-ri">${homeIc(k[0],18)}</span><span class="hm-rt"><span class="hm-rk">${esc(k[2])}</span><span class="hm-rx">${esc(tx)}</span></span><span class="hm-go" aria-hidden="true">›</span></a>`; };
  const cnt={bad:xs.filter(x=>x.lvl==='bad').length, warn:xs.filter(x=>x.lvl==='warn').length};
  return `<div class="card hm-card"><div class="hm-ch"><h2>Việc cần làm</h2><span class="hm-sum">${cnt.bad?`<span class="pill bad">${cnt.bad} gấp</span>`:''}${cnt.warn?`<span class="pill warn">${cnt.warn} cần làm</span>`:''}</span></div>
    ${shown.length? `<div class="hm-list">${shown.map(row).join('')}</div>` : `<div class="hm-empty">${homeIc('check',28)}<div><b>Không có việc gấp</b><div class="small muted">Việc mới được giao, đến hạn hay chờ bạn duyệt sẽ hiện ở đây.</div></div></div>`}
    <div class="hm-foot"><a href="#cong-viec">Mở Công việc</a>${xs.length>max?`<a href="#nhac-nho">Xem thêm ${xs.length-max} việc ›</a>`:`<a href="#nhac-nho">Nhắc nhở ›</a>`}</div></div>`;
}

/* Tin nhắc chưa đọc (người giao việc, trưởng phòng nhắc) */
function homeMsgs(){
  const d=VP.nh&&VP.nh[TODAY]; if(!d||d.error) return '';
  const xs=(d.messages||[]).filter(m=>!m.readAt).slice(0,3); if(!xs.length) return '';
  return `<div class="card hm-card"><div class="hm-ch"><h2>Tin nhắc mới</h2><span class="pill warn">${d.unread}</span></div><div class="hm-list">${xs.map(m=>`<a class="hm-row info" href="#nhac-nho" data-act="nh-read" data-id="${esc(m.id)}"><span class="hm-ri">${homeIc('msg',18)}</span><span class="hm-rt"><span class="hm-rk">${esc(m.fromName||'Hệ thống')} · ${nhDT(m.sentAt)}</span><span class="hm-rx">${esc(m.text)}</span></span><span class="hm-go" aria-hidden="true">›</span></a>`).join('')}</div></div>`;
}

/* Lối tắt: ô biểu tượng lớn, chỉ hiện mục người dùng được dùng */
function homeTiles(){
  const st=VP.st, pend=st? st.pending||0 : 0, nb=VP.ib&&VP.ib.unread||0;
  const t=[
    ['van-phong','check',vpW(),!modHidden('diem-danh')],
    ['cong-viec','task','Công việc',!modHidden('cong-viec')],
    ['de-xuat','doc','Đề xuất',!modHidden('de-xuat'),pend],
    ['lich-hop','cal','Lịch công tác',!modHidden('lich-hop')],
    ['thong-bao','bell','Thông báo',!modHidden('thong-bao'),nb],
    ['luong','coin','Lương',!modHidden('luong')],
    ['kpi','chart','KPI',!modHidden('kpi')],
    ['du-an','proj','Dự án',can('du-an')]
  ].filter(x=>x[3]);
  return `<div class="hm-tiles">${t.map(([r,i,l,_,n])=>`<a class="hm-tile" href="#${r}"><span class="hm-ti">${homeIc(i,22)}${n?`<span class="hm-badge">${n}</span>`:''}</span><span>${esc(l)}</span></a>`).join('')}</div>`;
}

/* Phần quản lý (Giám đốc, trưởng phòng, người cùng phụ trách): phòng hôm nay + đề xuất chờ duyệt */
function homeTeam(){
  if(!vpCanAttAll()) return '';
  VP.td=VP.td||{}; const day=(VP.st&&VP.st.today)||TODAY; const b=vpFetch(VP.td, day, '/api/vp/today?date='+day);
  const pend=VP.st.pending||0, W=vpW().toLowerCase();
  let body='<div class="empty">Đang tải…</div>';
  if(b&&b.error) body=`<div class="small muted">${esc(b.error)}</div>`;
  else if(b){ const rows=b.rows||[], has=rows.filter(r=>r.inAt), lv=rows.filter(r=>!r.inAt&&r.requests.length), miss=rows.filter(r=>!r.inAt&&!r.requests.length), late=has.filter(r=>r.late>0);
    const pct=rows.length? Math.round(has.length*100/rows.length) : 0;
    body=!b.workday? `<div class="small muted">Hôm nay là ngày nghỉ${b.dayName?' ('+esc(b.dayName)+')':''}.</div>` :
      `<div class="hm-team"><div class="hm-ring" style="--p:${pct}"><b>${has.length}</b><span>/${rows.length}</span></div>
        <div class="hm-tstat"><div><b>${has.length}</b> đã ${esc(W)}</div><div><b>${lv.length}</b> nghỉ, vắng có phiếu</div><div class="${miss.length?'bad':''}"><b>${miss.length}</b> chưa ${esc(W)}</div>${late.length?`<div class="warn"><b>${late.length}</b> đi muộn</div>`:''}</div></div>
        ${miss.length?`<div class="small" style="margin-top:8px"><span class="muted">Chưa ${esc(W)}:</span> ${miss.slice(0,6).map(r=>esc(r.name)).join(', ')}${miss.length>6?` và ${miss.length-6} người khác`:''}</div>`:''}`; }
  return `<div class="card hm-card"><div class="hm-ch"><h2>${VP.st.perms.att?'Công ty hôm nay':'Phòng hôm nay'}</h2><a class="small" href="#diem-danh">Ai ở đâu ›</a></div>${body}
    ${pend?`<a class="hm-row warn" href="#de-xuat" style="margin-top:10px"><span class="hm-ri">${homeIc('stamp',18)}</span><span class="hm-rt"><span class="hm-rk">Chờ bạn duyệt</span><span class="hm-rx">${pend} đề xuất</span></span><span class="hm-go" aria-hidden="true">›</span></a>`:''}</div>`;
}

/* Dự án: một dòng tóm tắt cho người theo dõi dự án, bảng biểu đồ để ở trang Tổng quan dự án */
function homeProj(){
  if(!can('tong-quan')) return '';
  let ps=[], al=[]; try{ ps=projects(); al=alerts({all:true}); }catch(e){}
  if(!ps.length) return '';
  const hi=al.filter(a=>a.level==='bad'||a.sev==='bad'||a.lvl==='bad').length;
  const run=ps.filter(p=>!/quyết toán|hoàn thành/i.test(p.status||'')).length;
  return `<a class="card hm-card hm-proj" href="#tong-quan"><span class="hm-ti">${homeIc('proj',22)}</span><span class="hm-rt"><span class="hm-rk">Dự án</span><span class="hm-rx"><b>${ps.length}</b> dự án, <b>${run}</b> đang thực hiện${al.length?` · <span class="${hi?'hm-red':''}">${al.length} cảnh báo</span>`:''}</span></span><span class="btn sm">Tổng quan dự án ›</span></a>`;
}

VIEWS['trang-chu']=()=>{
  /* mỗi lần vào trang thì lấy lại số liệu mới (ai đã nhận nhiệm vụ, việc cần làm); các lần vẽ lại sau khi tải xong thì không */
  if(S._lastRoute!=='trang-chu'){ if(VP.td) VP.td={}; if(typeof nhReset==='function' && VP.nh && VP.nh[TODAY] && !VP.nh[TODAY].error) nhReset(); }
  if(!VP.st){ if(!VP.loading&&!VP.err) vpLoad(); return homeHead()+(VP.err? vpWait() : '<div class="empty">Đang tải…</div>'); }
  /* Bản 1.10.42 (anh Trí 07/12/2026 "sáng đăng nhập nên vào màn hình nhận nhiệm vụ"): mở phần mềm mà hôm nay chưa nhận nhiệm vụ thì vào thẳng trang Nhận nhiệm vụ (một lần) */
  if(S._landing){ S._landing=0; if(vpNeedIn()){ setTimeout(()=>{ location.hash='van-phong'; },0); return '<div class="empty">Đang mở trang '+esc(vpW())+'…</div>'; } }
  const qi=vpQuickIn(), qp=vpQuickPay(); const skip=[]; if(qi) skip.push('nhan-nhiem-vu'); if(qp) skip.push('luong');
  const team=homeTeam(), tiles=`<div class="card hm-card"><div class="hm-ch"><h2>Lối tắt</h2></div>${homeTiles()}</div>`;
  /* người quản lý: cột phải là phần quản lý; nhân viên: cột phải là lối tắt */
  return `<div class="hm">${homeHead()}${qi}${qp}
    <div class="hm-grid"><div class="hm-main">${homeTodo(skip)}${homeMsgs()}${team?tiles:''}</div>
      <div class="hm-side">${team||tiles}${homeProj()}</div></div></div>`;
};
