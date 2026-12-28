/* Bản 1.10.51 (anh Trí 28/12/2026: "rời rạc ... nhìn thì nhiều chữ quá ... có một Trang chủ thể hiện các khối rồi từ đây nhìn tổng thể, vào mục nào thì vào,
   có nút trả về, có sự liên thông khi có một vấn đề phát sinh ở một khối"; mẫu đã duyệt cùng ngày):
   - Trang chủ 6 khối (Dự án, Công việc, Tiền, Duyệt, Con người, Lịch và tin), menu gọn còn 6 khối; mọi mục cũ nằm trong trang của khối, không bỏ mục nào.
   - Dòng việc: ai đang giữ, đang ở khối nào, xong thì người kế nhận (máy chủ tính ở Services/DongViec.cs; hồ sơ trình duyệt tính tại đây).
   - Ghi chú tĩnh gom sau nút "?" ở thanh quay về. Bật theo đơn vị (BR.home = khoi), chỉ phong cách Công nghệ. */
const KH=[
  {k:'duan', l:'Dự án', s:'Dự án', t:1, p:'<path d="M3 7h18v13H3zM9 7V4h6v3M3 12h18"/>', items:['tong-quan','du-an','cb-goi-thau','goi-thau','tien-do','nhat-ky','khoi-luong','nghiem-thu','quyet-toan','gpmb','mo-hinh','danh-muc-don-vi','canh-bao','hien-truong']},
  {k:'viec', l:'Công việc', s:'Việc', t:2, p:'<path d="M9 11l3 3 8-8M20 12v8H4V4h10"/>', items:['cong-viec','kpi','nhac-nho']},
  {k:'tien', l:'Tiền', s:'Tiền', t:3, p:'<path d="M3 6h18v13H3zM3 10h18M15 15h3"/>', items:['quy','luong','von','cb-thanh-toan','tv-thanh-toan','thanh-toan']},
  {k:'duyet', l:'Duyệt', s:'Duyệt', t:4, p:'<path d="M5 21h14M7 17h10l-1-5H8zM12 12V4"/>', items:['de-xuat','trinh-duyet']},
  {k:'nguoi', l:'Con người', s:'Người', t:5, p:'<path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6.5 6.5 0 0 1 3.5 6"/>', items:['van-phong','ai-o-dau','diem-danh','nhan-su','ho-so']},
  {k:'lich', l:'Lịch và tin', s:'Lịch', t:6, p:'<path d="M3 5h18v16H3zM3 10h18M8 3v4M16 3v4"/>', items:['lich-hop','thong-bao']}];
const KH_TOOLS=['bao-cao','huong-dan','giao-dien','quan-tri','doi-chieu','ework-cu'];
KH.forEach(x=>{ ICON['k-'+x.k]=x.p; EXTRA_ROUTES.push('k-'+x.k); MOI_IC['k-'+x.k]=['k-'+x.k,x.t]; });
MOI_IC['giao-dien']=['palette',4];
const khOn=()=>typeof homeOn==='function' && homeOn() && moiOn() && BR.home==='khoi';
const khBy=k=>KH.find(x=>x.k===k);
/* khối chứa một màn hình; tiện ích thì không thuộc khối nào */
const khOf=r=>/^k-/.test(r)? khBy(r.slice(2)) : KH.find(x=>x.items.includes(r));
{ const _can=can; can=function(mod,lvl='view'){ return /^k-/.test(mod)? !!S.user : _can(mod,lvl); }; }

/* Tên mục, quyền xem từng mục (giống menu cũ) */
const KH_L={'cong-viec':'Công việc',kpi:'KPI','nhac-nho':'Nhắc nhở',quy:'Sổ quỹ',luong:'Lương','de-xuat':'Đề xuất','trinh-duyet':'Trình duyệt hồ sơ','ai-o-dau':'Ai ở đâu','nhan-su':'Nhân sự','ho-so':'Hồ sơ của tôi','lich-hop':'Lịch công tác','thong-bao':'Thông báo',
  'canh-bao':'Trung tâm cảnh báo','hien-truong':'Hiện trường (di động)','huong-dan':'Hướng dẫn sử dụng','giao-dien':'Giao diện, màu sắc','doi-chieu':'Danh mục chức năng','ework-cu':'Dữ liệu e-work cũ'};
function khLabel(r){ if(r==='van-phong') return vpW(); if(r==='diem-danh') return vpBangCongLabel();
  const cb=NAV_CB.find(x=>x[0]===r), m=MODULES.find(x=>x.key===r); return KH_L[r]||(cb?cb[1]:r===NAV_TV[0]?NAV_TV[1]:r===NAV_DM[0]?NAV_DM[1]:m?m.label:r); }
function khShow(r){
  if(r==='giao-dien') return true;
  if(r==='ho-so') return !!(VP.st&&VP.st.me);
  if(['van-phong','diem-danh','ai-o-dau'].includes(r)&&modHidden('diem-danh')) return false;
  if(r==='ai-o-dau') return !!(VP.st&&VP.st.settings&&VP.st.settings.todayPublic)||!!vpCanAttAll();
  if(r==='diem-danh') return !!vpCanAttAll();
  if(r==='quy') return !!(VP.st&&VP.st.canFund);
  if(r==='doi-chieu') return can('quan-tri');
  if(r==='ework-cu') return can('quan-tri')&&!!VIEWS[r]&&/href="#ework-cu"/.test(KHD.nav||'');
  return can(r);
}
const khItems=k=>khBy(k).items.filter(khShow);

/* ---- Dòng việc: lấy từ máy chủ, giữ bản cũ trong lúc tải lại; hồ sơ trình duyệt dự án dựng từ quy trình sẵn có */
const KHD={d:null, err:'', busy:false, at:0, uid:'', nav:'', more:{}, nudged:{}};
async function khLoad(xem){
  if(KHD.busy||!S.user) return; KHD.busy=true; const u=S.user.id;
  try{ const d=await api('GET','/api/vp/dong-viec'+(xem&&xem.length?'?xem='+encodeURIComponent(xem.join(',')):'')); if(S.user&&S.user.id===u){ KHD.d=d; KHD.uid=u; KHD.err=''; } }
  catch(e){ KHD.err=errText(e); }
  KHD.busy=false; KHD.at=Date.now();
}
function khData(){ if(KHD.uid&&S.user&&KHD.uid!==S.user.id){ KHD.d=null; KHD.uid=''; KHD.at=0; }
  if(!KHD.busy && Date.now()-KHD.at>60000) khLoad().then(onData); return KHD.d; }
{ const _r=vpReset; vpReset=function(){ _r(); KHD.d=null; KHD.at=0; KHD.err=''; }; }
function khWf(){
  const out=[]; Object.keys(WF).forEach(col=>D(col).forEach(r=>{ if(!wfWaiting(col,r)||!pidOk(WF[col].pid(r))) return;
    const st=wfState(col,r); if(!st.step) return; const mine=wfCanAct(col,r,st), sent=st.sub&&st.sub.by===S.user.username; if(!mine&&!sent) return;
    const late=wfLateDays(col,r,st), steps=st.route.map((s,i)=>({t:s.label,khoi:'duyet',s:i<st.idx?1:i===st.idx?0:2,who:i===st.idx?(mine?'Bạn':wfHolder(col,st)):''}));
    steps.unshift({t:'Trình hồ sơ',khoi:'duan',s:1,who:sent?'Bạn':(st.sub&&(st.sub.byName||st.sub.by))||''}); if(col==='payments') steps.push({t:'Kho bạc chi',khoi:'tien',s:2,who:''});
    out.push({id:`wf:${col}|${r.id}`, t:WF[col].label(r), p:(get('projects',WF[col].pid(r))||{}).name||WF[col].name, due:late?`Trễ ${late} ngày`:st.due?`Hạn ${fmtDate(st.due)}`:'Chờ xử lý', bad:!!late, day:st.due||null, mine, khoi:'duyet', buoc:st.step.label, giu:wfHolder(col,st), act:`wf|${col}|${r.id}|${st.isLast?'approve':'check'}`, actL:st.step.verb||'Duyệt', steps}); }));
  return out;
}
function khRows(){ const d=KHD.d; const xs=[...((d&&d.rows)||[]),...khWf()]; const o=x=>(x.mine?0:2)+(x.bad?0:1);
  return xs.map((x,i)=>[x,i]).sort((a,b)=>o(a[0])-o(b[0])||String(a[0].day||'9').localeCompare(String(b[0].day||'9'))||a[1]-b[1]).map(x=>x[0]); }

/* ---- Vẽ một việc: tiêu đề, hạn, dự án, nút làm ngay, dòng bước đi qua các khối */
function khAct(x){
  if(x.mine) return `<button class="btn primary" data-act="khb-do" data-id="${esc(x.act)}">${esc(x.actL)}</button>${x.act.startsWith('duyet|')?`<button class="btn ghost" data-act="khb-do" data-id="${esc(x.act.replace('duyet|','khong|'))}">Không duyệt</button>`:''}`;
  const hold=homeFirstName(String(x.giu||'').split(',')[0]);
  return (x.alt?`<button class="btn" data-act="khb-do" data-id="${esc(x.act)}">${esc(x.actL)}</button>`:'')+(x.nhac?(x.daNhac||KHD.nudged[x.id]?`<button class="btn ghost" disabled>Đã nhắc</button>`:`<button class="btn" data-act="khb-nhac" data-id="${esc(x.id)}">Nhắc ${esc(hold||'')}</button>`):'');
}
function khRow(x){
  const id=x.id.slice(x.id.indexOf(':')+1), open=/^(viec|xacnhan):/.test(x.id);
  return `<li class="khb-it${x.bad?' bad':''}" data-flow="${esc(x.id)}"><div class="khb-main"><div class="khb-tx">${open?`<button type="button" class="khb-t" data-act="khb-do" data-id="xem|${esc(id)}">${esc(x.t)}</button>`:`<span class="khb-t">${esc(x.t)}</span>`}
      <div class="khb-m"><b class="${x.bad?'bad':'due'}">${esc(x.due)}</b>${x.p?`<span>${esc(x.p)}</span>`:''}</div></div><div class="khb-ac">${khAct(x)}</div></div>
    <ol class="khb-st" aria-label="Các bước của việc này">${x.steps.map((s,i)=>`<li class="${s.s===1?'ok':s.s===0?'now':''}"><button type="button" data-act="khb-go" data-id="${s.khoi}" title="Mở khối ${esc(khBy(s.khoi).l)}"${s.s===0?' aria-current="step"':''}><i aria-hidden="true">${s.s===1?'✓':s.s===0?'●':i+1}</i><span>${esc(s.t)}${s.who?` <em>${esc(s.auto?'tự động':s.who)}</em>`:''}</span></button></li>`).join('')}</ol></li>`;
}
function khList(key, title, xs, max=5){
  if(!xs.length) return ''; const all=KHD.more[key], a=all?xs:xs.slice(0,max);
  return `<section class="card khb-list" aria-label="${esc(title)}"><div class="hm-ch"><h2>${esc(title)}</h2><span class="khb-n">${xs.length}</span></div><ul>${a.map(khRow).join('')}</ul>${xs.length>a.length?`<button class="btn ghost khb-more" data-act="khb-more" data-id="${esc(key)}">Xem thêm ${xs.length-a.length} việc</button>`:''}</section>`;
}
ACT['khb-more']=k=>{ KHD.more[k]=1; render(); };
ACT['khb-go']=k=>goRoute('k-'+k);

/* ---- Bấm nút trên một việc: mở đúng hộp thao tác sẵn có của phân hệ */
ACT['khb-do']=async key=>{
  const [a,id,x,y]=String(key).split('|'), fake=v=>({dataset:{a:v}});
  if(a==='nop') return ACT['db-task']('done|'+id);
  if(a==='nghiem-thu') return ACT['db-task']('review|'+id);
  if(a==='xem') return ACT['cv-view'](id);
  if(a==='duyet') return ACT['vp-req-decide'](id,fake('approve'));
  if(a==='khong') return ACT['vp-req-decide'](id,fake('reject'));
  if(a==='sua'){ VP.reqs.mine=await api('GET','/api/vp/requests?scope=mine'); return ACT['vp-req-edit'](id); }
  if(a==='chi'||a==='nhap'){ S.f.quym=TODAY.slice(0,7); if(x) S.f.quyf=x; VP.quy[quyKey()]=await api('GET','/api/vp/quy?month='+quyKey());
    if(!(VP.quy[quyKey()].pending||[]).some(p=>p.id===id)){ toast('Khoản này đã được xử lý.'); return khAfter(); } return ACT[a==='chi'?'quy-pay':'quy-in'](id); }
  if(a==='nhapquy') return ACT['vp-req-form']('Nhập quỹ',null,null,{type:'Nhập quỹ',amount:N(id)||null,title:'Nhập quỹ để chi các đề xuất đã duyệt'});
  if(a==='hd'){ const c=get('contracts',id); return c&&c.packageId? goPkg(c.packageId) : goRoute('canh-bao'); }
  if(a==='cb') return goRoute('canh-bao');
  if(a==='wf') return ACT.wf([id,x,y].join('|'));
};
ACT['khb-nhac']=async(id,el)=>{ el.disabled=true; try{ const r=await api('POST','/api/vp/dong-viec/nhac',{id}); KHD.nudged[id]=1; toast('Đã nhắc '+(r.to||[]).join(', ')); }
  catch(e){ toast(errText(e),'err'); if(/đã nhắc/.test(errText(e))) KHD.nudged[id]=1; } render(); };

/* ---- Liên thông: sau mỗi thao tác, xem việc vừa làm đã sang ai rồi báo đúng như thực tế */
{ const _api=api; let t=0, before=null;
  const SKIP=/\/(logs|nhac|dong-viec|push|ui|doc|read|xem)(\/|$|\?)/;
  api=async function(method,url,body,opts){
    const w=method!=='GET' && /^\/api\/(vp|data)\//.test(url) && !SKIP.test(url) && S.user && khOn();
    const b0=w&&KHD.d? khRows() : null; /* chụp riêng từng thao tác: thao tác trước xong giữa chừng không làm mất mốc so sánh */
    const r=await _api(method,url,body,opts);
    if(w){ before=before||b0; clearTimeout(t); t=setTimeout(()=>{ const b=before; t=0; before=null; khAfter(b); },500); }
    return r; };
}
async function khAfter(before){
  while(KHD.busy) await new Promise(r=>setTimeout(r,120));
  const was=(before||[]).filter(x=>x.mine||x.alt);
  await khLoad(was.map(x=>x.id).filter(id=>!id.startsWith('wf:'))); if(!KHD.d) return;
  const rows=khRows(), by=new Map(rows.map(x=>[x.id,x])), had=new Set((before||[]).map(x=>x.id));
  let n=null;
  for(const x of was){ const y=by.get(x.id);
    if(y&&y.buoc===x.buoc&&y.giu===x.giu) continue;
    if(y){ n={t:x.t, s:y.mine?`Bước kế của bạn: ${y.buoc}`:`${y.giu||'Người kế'} vừa nhận: ${y.buoc}`, k:y.khoi}; break; }
    if(x.id.startsWith('wf:')){ const [c,i]=x.id.slice(3).split('|'), r=get(c,i); n={t:x.t, s:r?'Hồ sơ: '+wfDisp(c,wfStatus(c,r),r):'Đã xử lý', k:'duyet'}; break; }
    const e=(KHD.d.xong||{})[x.id]; if(e){ n={t:x.t, s:e, k:x.steps[x.steps.length-1].khoi}; break; } }
  if(!n&&before){ const y=rows.find(x=>!had.has(x.id)&&!x.mine&&x.steps[0].who==='Bạn'); if(y) n={t:y.t, s:`${y.giu||'Người kế'} vừa nhận: ${y.buoc}`, k:y.khoi}; }
  if(n) khNote(n); onData();
}
function khNote(n){
  let b=$('#kh_note'); if(!b){ b=document.createElement('div'); b.id='kh_note'; b.setAttribute('role','status'); document.body.append(b); }
  b.innerHTML=`<span class="khb-ok" aria-hidden="true">✓</span><div><b>Xong: ${esc(n.t)}</b><span>${esc(n.s)}</span></div><button class="btn sm" data-act="khb-go" data-id="${n.k}">${esc(khBy(n.k).l)}</button><button class="icon-btn" data-act="khb-nx" aria-label="Đóng">×</button>`;
  b.hidden=false; clearTimeout(khNote.t); khNote.t=setTimeout(()=>{ b.hidden=true; },10000);
}
ACT['khb-nx']=()=>{ $('#kh_note').hidden=true; };

/* ---- Số liệu một khối: số lớn trên thẻ và 3 ô đầu trang khối */
const khShort=v=>typeof quyShort==='function'? quyShort(N(v)) : fmtVND(v)+' đ';
function khToday(){ if(!VP.st||!khShow('ai-o-dau')) return null; VP.td=VP.td||{}; const day=VP.st.today||TODAY, b=vpFetch(VP.td,day,'/api/vp/today?date='+day); return b&&!b.error? b : null; }
function khNum(k){
  const so=(KHD.d&&KHD.d.so)||{}, rows=khRows(), none=[['…','đang tải']];
  if(k==='duan'){ const ps=D('projects').filter(p=>pidOk(p.id)), al=can('du-an')?alerts():[];
    return can('du-an')? [[ps.length,'dự án'],[D('packages').filter(x=>pidOk(x.projectId)).length,'gói thầu'],[al.length,'cảnh báo',al.some(a=>a.lvl==='bad')?'bad':'']] : [['—','chưa được phân quyền']]; }
  if(!KHD.d) return none;
  if(k==='viec'){ const v=so.viec; return v.doi!=null? [[v.doi,'việc đang làm'],[v.doiTre,'quá hạn',v.doiTre?'bad':''],[v.mo,'việc của bạn']] : [[v.mo,'việc đang làm'],[v.tre,'quá hạn',v.tre?'bad':''],[rows.filter(x=>x.khoi==='viec'&&!x.mine).length,'chờ người khác']]; }
  if(k==='tien') return so.tien? [[khShort(so.tien.ton),'tồn '+lcFirst(so.tien.ten)],[khShort(so.tien.choChi),`chờ chi (${so.tien.n})`,N(so.tien.choChi)>N(so.tien.ton)?'bad':''],[khShort(so.ung),'bạn đang ứng']] : [[khShort(so.ung),'bạn đang ứng'],[rows.filter(x=>x.khoi==='tien').length,'khoản chờ chi']];
  if(k==='duyet'){ const w=rows.filter(x=>x.khoi==='duyet'&&x.act.slice(0,4)!=='sua|').length; return [[w,'đang chờ duyệt'],[so.duyet.ok,'đã duyệt 7 ngày'],[so.duyet.khong,'không duyệt']]; }
  if(k==='nguoi'){ const b=khToday(), st=VP.st;
    if(b&&b.workday){ const r=b.rows||[], has=r.filter(x=>x.inAt).length, lv=r.filter(x=>!x.inAt&&(x.requests||[]).length).length; return [[`${has}/${r.length}`,'đã nhận nhiệm vụ'],[lv,'nghỉ, vắng có phiếu'],[r.length-has-lv,'chưa nhận',r.length-has-lv?'warn':'']]; }
    if(b) return [['Nghỉ',b.dayName||'hôm nay'],[(b.rows||[]).filter(x=>x.inAt).length,'người vẫn nhận nhiệm vụ']];
    return st&&st.attendance&&st.attendance.inAt? [[vpHM(st.attendance.inAt),'đã nhận nhiệm vụ']] : [['—','hôm nay']]; }
  const l=so.lich||[]; return [[l.filter(m=>m.today).length,'lịch hôm nay'],[l.length,'trong 7 ngày'],[l.filter(m=>m.toi).length,'có bạn tham gia']];
}
/* số việc của tôi đang nằm ở khối */
const khTodo=(k,rows)=>(rows||khRows()).filter(x=>x.mine&&x.khoi===k);
function khTile(b, rows){
  const ns=khNum(b.k), n=ns[0], td=khTodo(b.k,rows), bad=td.some(x=>x.bad), lo=ns.find(x=>x[2]==='bad'); /* không có việc của mình nhưng khối đang có vấn đề: nói rõ, không ghi "Ổn" */
  const st=td.length?[bad?'bad':'warn',`${td.length} cần xử lý`]:lo?['warn',b.k==='tien'?'Quỹ thiếu':`${lo[0]} ${lo[1]}`]:['ok','Ổn'];
  return `<a class="khb-tile t${b.t}" href="#k-${b.k}"><span class="khb-tn">${mi('k-'+b.k,b.t)}<b>${esc(b.l)}</b></span><span class="khb-tv"><strong>${esc(String(n[0]))}</strong><span>${esc(n[1])}</span></span>
    <span class="khb-bd ${st[0]}">${esc(st[1])}</span></a>`;
}

/* ---- Trang chủ */
const _homeCu=VIEWS['trang-chu'];
VIEWS['trang-chu']=()=>{
  if(!khOn()) return _homeCu();
  if(S._lastRoute!=='trang-chu'){ if(VP.td) VP.td={}; if(Date.now()-KHD.at>5000) KHD.at=0; if(typeof nhReset==='function'&&VP.nh&&VP.nh[TODAY]&&!VP.nh[TODAY].error) nhReset(); }
  if(!VP.st){ if(!VP.loading&&!VP.err) vpLoad(); return homeHead()+(VP.err? vpWait() : '<div class="empty">Đang tải…</div>'); }
  if(S._landing){ S._landing=0; if(vpNeedIn()){ setTimeout(()=>{ location.hash='van-phong'; },0); return '<div class="empty">Đang mở trang '+esc(vpW())+'…</div>'; } }
  khData(); nhData(); const rows=khRows(), me=rows.filter(x=>x.mine), ot=rows.filter(x=>!x.mine), tools=KH_TOOLS.filter(khShow);
  return `<div class="hm khoi">${homeHead()}${dbHero(null)}
    <nav class="khb-tiles" aria-label="Các khối">${KH.map(b=>khTile(b,rows)).join('')}</nav>
    ${KHD.err&&!KHD.d?`<div class="alert bad">${esc(KHD.err)} <button class="btn sm" data-act="khb-re">Thử lại</button></div>`:!KHD.d?'<div class="empty">Đang tải việc…</div>':
      khList('me','Chờ bạn',me)||`<div class="card khb-none">${homeIc('check',28)}<b>Không còn việc nào chờ bạn xử lý</b></div>`}
    ${KHD.d?khList('ot','Chờ người khác',ot):''}${homeMsgs()}
    <nav class="khb-tools" aria-label="Tiện ích">${tools.map(r=>khLink(r)).join('')}</nav></div>`;
};
ACT['khb-re']=()=>{ KHD.at=0; render(); };
const khLink=(r,n)=>`<a href="#${r==='giao-dien'||r==='ho-so'?'':r}"${r==='giao-dien'?' data-act="appearance"':r==='ho-so'?' data-act="hs-me"':''} class="khb-lk">${mi(...(MOI_IC[r]||['doc',1]))}<span>${esc(khLabel(r))}</span>${n>0?`<span class="cnt">${n}</span>`:''}</a>`;
function khCounts(){ const c={}; alerts().forEach(a=>{ const r=alertRoute(a); c[r]=(c[r]||0)+1; }); c['de-xuat']=(VP.st&&VP.st.pending)||0; c['nhac-nho']=typeof nhCount==='function'?nhCount():0; c['trinh-duyet']=wfMine().length; c['canh-bao']=alerts().length; return c; }

/* ---- Trang của từng khối: số liệu, việc liên quan, mở mục, phần theo dõi cũ của trang Hôm nay chia về đúng khối */
function khExtra(k){
  if(k==='duan'){ if(!can('du-an')) return ''; const sp=(KHD.d&&KHD.d.chiDuAn)||[], d=dbData(), al=alerts();
    return (sp.length?`<section class="card khb-sp"><div class="hm-ch"><h2>Chi cho dự án qua đề xuất</h2></div><div class="tw"><table><thead><tr><th>Dự án</th><th class="r">Đã chi</th><th class="r">Chờ chi</th></tr></thead><tbody>${sp.map(x=>`<tr><td>${esc((get('projects',x.id)||{}).name||'')}</td><td class="r">${fmtN(x.chi)} đ</td><td class="r">${fmtN(x.cho)} đ</td></tr>`).join('')}</tbody></table></div></section>`:'')
      +(d&&!d.error?dbProjects(d):'')+(al.length?`<section class="card"><div class="hm-ch"><h2>Cảnh báo dự án</h2><a class="small" href="#canh-bao">Tất cả ›</a></div>${alertList(al,'',4)}</section>`:''); }
  if(k==='viec'||k==='nguoi'){ const d=dbData(); if(k==='nguoi') return dbWhere()+(d&&!d.error?`<div class="db-stats">${dbStreak(d)}</div>`:''); return d&&!d.error? `<div class="db-stats">${dbKpi(d)}${dbProducts(d)}</div>${dbWeek(d)}${dbPeople(d)}${dbFame(d)}` : ''; }
  if(k==='lich'){ const l=((KHD.d&&KHD.d.so.lich)||[]).slice(0,8);
    return l.length?`<section class="card"><div class="hm-ch"><h2>7 ngày tới</h2><a class="small" href="#lich-hop">Lịch công tác ›</a></div><div class="hm-list">${l.map(m=>`<a class="hm-row info" href="#lich-hop"><span class="hm-ri">${homeIc('cal',18)}</span><span class="hm-rt"><span class="hm-rk">${vpHM(m.startAt)} · ${fmtDate(isoLocal(parseTs(m.startAt)))}${m.toi?' · có bạn':''}</span><span class="hm-rx">${esc(m.title)}${m.place?', '+esc(m.place):''}</span></span></a>`).join('')}</div></section>`:''; }
  return '';
}
KH.forEach(b=>{ VIEWS['k-'+b.k]=()=>{
  if(!khOn()){ setTimeout(()=>{ location.hash='trang-chu'; },0); return ''; }
  if(!VP.st){ if(!VP.loading&&!VP.err) vpLoad(); return vpWait(); }
  khData(); const rows=khRows(), here=rows.filter(x=>x.steps.some(s=>s.khoi===b.k&&s.s!==1)), c=khCounts(), its=khItems(b.k);
  return `<div class="khoi"><div class="head"><div class="grow"><h1>${esc(b.l)}</h1></div>${b.k==='duyet'&&can('de-xuat')?'<button class="btn primary" data-act="vp-req-new">+ Tạo đề xuất</button>':b.k==='viec'?'<button class="btn primary" data-act="cv-add" data-id="|">+ Tạo việc</button>':''}</div>
    <div class="khb-nums">${khNum(b.k).map(n=>`<div class="${n[2]||''}"><strong>${esc(String(n[0]))}</strong><span>${esc(n[1])}</span></div>`).join('')}</div>
    <nav class="khb-items" aria-label="Mở mục">${its.map(r=>khLink(r,c[r])).join('')}</nav>
    ${khList('k-'+b.k,'Việc đang chạy qua khối này',here)}${khExtra(b.k)}</div>`; }; });

/* ---- Menu 7 mục, thanh dưới 7 mục trên điện thoại, tiêu đề, thanh quay về */
const khMenu=()=>{ const rows=khRows(), cur=khOf(S.route); return [{r:'trang-chu',l:'Trang chủ',s:'Trang chủ',i:'home',on:S.route==='trang-chu',n:0},...KH.map(b=>({r:'k-'+b.k,l:b.l,s:b.s,i:'k-'+b.k,on:cur===b,n:khTodo(b.k,rows).length}))]; };
{ const _n=renderNav; renderNav=function(){ _n(); if(!khOn()) return; const nav=$('#nav'); KHD.nav=nav.innerHTML; khData();
    nav.innerHTML=khMenu().map(m=>`<a href="#${m.r}" class="${m.on?'on':''}"${m.on?' aria-current="page"':''}>${ic(m.i)}<span>${esc(m.l)}</span>${m.n?`<span class="cnt" aria-label="${m.n} việc chờ bạn">${m.n}</span>`:''}</a>`).join(''); };
  const _t=renderTop; renderTop=function(){ _t(); if(!khOn()) return; const b=/^k-/.test(S.route)&&khOf(S.route), h=$('#top .title'); if(b||S.route==='trang-chu') h.textContent=b?b.l:'Trang chủ'; if(b&&b.k!=='duan'){ const g=$('#gpid'); if(g) g.remove(); } };
  const _b=renderTabbar; renderTabbar=function(){ _b(); if(!khOn()) return; const t=$('#tabbar'), xs=khMenu(); t.classList.add('khb-tab'); t.style.gridTemplateColumns=`repeat(${xs.length},1fr)`;
    t.innerHTML=xs.map(m=>`<a href="#${m.r}" class="${m.on?'on':''}" aria-label="${esc(m.l)}${m.n?', '+m.n+' việc chờ bạn':''}">${ic(m.i)}<span>${esc(m.s)}</span>${m.n?`<i>${m.n}</i>`:''}</a>`).join(''); };
}
/* Ô tìm nhanh vẫn tìm đủ mọi mục dù menu đã gọn */
{ const _f=moiFindItems; moiFindItems=function(q){ const o=_f(q); if(!khOn()) return o;
    const k=moiKhongDau(q).trim().split(/\s+/).filter(Boolean), cum=k.join(' '), hit=s=>{ const x=moiKhongDau(s); return k.every(w=>x.includes(w)); }, d=x=>{ const l=moiKhongDau(x.l); return !cum?0:l.startsWith(cum)?2:l.includes(cum)?1:0; };
    const all=[{r:'trang-chu',l:'Trang chủ',g:''},...KH.flatMap(b=>[{r:'k-'+b.k,l:b.l,g:'Khối'},...khItems(b.k).map(r=>({r,l:khLabel(r),g:b.l}))]),...KH_TOOLS.filter(khShow).map(r=>({r,l:khLabel(r),g:'Tiện ích'}))]
      .map(x=>({...x, act:x.r==='giao-dien'?'appearance':x.r==='ho-so'?'hs-me':'', x:MOI_IC[x.r]||['doc',1]}));
    return {fn:all.filter(x=>hit(x.l+' '+x.g)).sort((a,b)=>d(b)-d(a)), pj:o.pj}; }; }

/* Ghi chú tĩnh gom sau nút "?" (không mất nội dung); giữ nguyên trên trang: dòng có số liệu, nút bấm, và quy tắc khóa sổ, phép năm */
const KH_KEEP=/tự khóa|chốt sổ|6 tháng|^(Chưa|Bạn chưa|Không |Đang )/i, KH_FIX=/^(Gói liên danh|Phần mềm|Nhập hạn lập|Quy trình:|Máy chủ gửi|Hồ sơ thanh toán|Kế hoạch lưu|Hạn xử lý|Bấm |Chọn |Chỉ |Khối lượng nghiệm thu đợt|Lũy kế)/;
function khNotes(c,r){
  const xs=[...c.querySelectorAll('.intro, .head p, p.small.muted, p.muted.small, div.small.muted, p.muted')].filter(e=>{ const t=e.textContent.trim();
    return !e.closest('.khoi,form,table,details,.alert,.empty,.modal') && !e.querySelector('button,input,select,textarea,.pill,b.bad') && !KH_KEEP.test(t) && (e.classList.contains('intro') || (t.length>=60 && (!/\d/.test(t)||KH_FIX.test(t)))); });
  if(!xs.length) return ''; const open=S.khq===r;
  const box=document.createElement('div'); box.id='kh_notes'; box.className='card khb-notes'; box.hidden=!open; xs.forEach(e=>{ e.removeAttribute('style'); box.append(e); });
  box.insertAdjacentHTML('beforeend','<a href="#huong-dan">Hướng dẫn sử dụng ›</a>'); c.prepend(box);
  return `<button type="button" class="khb-q" data-act="khb-note" aria-expanded="${open}" aria-controls="kh_notes" aria-label="Ghi chú của trang này" title="Ghi chú của trang này">?</button>`;
}
ACT['khb-note']=(_,el)=>{ const b=$('#kh_notes'); if(!b) return; b.hidden=!b.hidden; S.khq=b.hidden?'':S.route; el.setAttribute('aria-expanded',!b.hidden); };
{ const _i=introAdd; introAdd=function(c,r){ _i(c,r); if(!khOn()||r==='trang-chu') return;
    let q=''; try{ q=khNotes(c,r); }catch(e){ console.error(e); } const b=/^k-/.test(r)?null:khOf(r);
    c.insertAdjacentHTML('afterbegin',`<div class="khb-back"><a href="#trang-chu">${ic('home')}<span>Trang chủ</span></a>${b?`<a href="#k-${b.k}"><span aria-hidden="true">‹</span><span>${esc(b.l)}</span></a>`:''}<span class="grow"></span>${q}</div>`); }; }

/* ---- Đề xuất chi tiền gắn dự án: thêm ô Dự án, hiện tên dự án trên thẻ đề xuất */
const KH_PJ=['Thanh toán','Tạm ứng','Xăng xe'];
{ const _o=openForm; let on=null;
  openForm=function(o){ const x=on; on=null; if(x&&o&&o.fields&&o.onSave){ const i=o.fields.findIndex(f=>f.key==='reason'), ps=D('projects').filter(p=>pidOk(p.id));
      if(ps.length){ o.fields.splice(i<0?o.fields.length:i,0,{key:'projectId',label:'Chi cho dự án (nếu có)',type:'select',full:true,options:ps.map(p=>[p.id,p.name])}); const sv=o.onSave; o.onSave=async v=>{ KHD.pj={v:v.projectId||null}; try{ return await sv(v); } finally{ KHD.pj=null; } }; } }
    return _o(o); };
  const _f=ACT['vp-req-form']; ACT['vp-req-form']=async(type,el,ev,rec)=>{ on= khOn()&&KH_PJ.includes(type)&&can('du-an')? {} : null; try{ return await _f(type,el,ev,rec); } finally{ on=null; } };
  const _a=api; api=function(m,u,b,p){ if(m==='PUT'&&b&&/^\/api\/vp\/requests\//.test(u)){ const old=Object.values(VP.reqs).flatMap(x=>Array.isArray(x)?x:[]).find(x=>x.id===b.id); b={...b, projectId: KHD.pj? KHD.pj.v : b.projectId!==undefined? b.projectId : (old&&old.projectId)||null}; } return _a(m,u,b,p); };
}
