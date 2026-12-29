/* Bản 1.10.53 (anh Trí 28/12/2026: "rời rạc ... nhìn thì nhiều chữ quá ... có một Trang chủ"; 29/12/2026: "Tham khảo https://base.vn/", chọn "Làm đủ như mẫu 2"):
   - Menu còn 3 mục: Trang chủ (ứng dụng đã ghim, Chờ tôi / Quá hạn / Đang theo dõi), Quy trình (bảng cột theo bước, ai giữ), Ứng dụng (đủ mọi mục cũ, bấm sao để ghim).
   - Trang chi tiết một việc: làm ngay, chuyển tiếp xin ý kiến, trả lại, đường đi. Máy chủ tính ở Services/DongViec.cs; hồ sơ trình duyệt dự án dựng tại đây.
   - Ghi chú tĩnh gom sau nút "?" ở thanh quay về. Bật theo đơn vị (BR.home = khoi), chỉ phong cách Công nghệ. */
/* anh Trí 29/12/2026: "Cần phân rõ ràng": Dự án, Văn phòng là hai phần riêng ở Trang chủ, Quy trình, Ứng dụng. Việc, đề xuất có gắn dự án thì thuộc Dự án, còn lại thuộc Văn phòng */
const KH=[
  {k:'duan', l:'Dự án', t:2, items:['du-an','tong-quan','cb-goi-thau','goi-thau','tien-do','nhat-ky','khoi-luong','nghiem-thu','cb-thanh-toan','tv-thanh-toan','thanh-toan','von','quyet-toan','gpmb','mo-hinh','danh-muc-don-vi','trinh-duyet','canh-bao','hien-truong']},
  {k:'vp', l:'Văn phòng', t:4, items:['de-xuat','quy','luong','kpi','lich-hop','van-phong','ai-o-dau','diem-danh','nhan-su','ho-so']},
  {k:'chung', l:'Dùng chung', t:1, items:['cong-viec','nhac-nho','theo-doi','thong-bao','bao-cao','huong-dan','giao-dien','quan-tri','doi-chieu','ework-cu']}];
const KH_PIN={duan:['du-an','goi-thau','tien-do','nghiem-thu','thanh-toan','canh-bao'], vp:['cong-viec','de-xuat','quy','luong','lich-hop','diem-danh','ai-o-dau','kpi']};
const khPhan=x=>x.pid&&can('du-an')?'duan':'vp';
ICON['kh-qt']='<path d="M3 4h5v16H3zM10 4h5v10h-5zM17 4h4v13h-4z"/>'; ICON['kh-ud']='<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>';
ICON['kh-vp']='<path d="M4 21V4h10v17M14 9h6v12M7 8h4M7 12h4M7 16h4"/>'; ICON['kh-sao']='<path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8-5.3-2.8-5.3 2.8 1-5.8L3.5 9.7l5.9-.9z"/>'; MOI_IC['theo-doi']=['chart',1]; MOI_IC['giao-dien']=['palette',4];
const KH_ROOT={'trang-chu':['Trang chủ','home'],'quy-trinh':['Quy trình','kh-qt'],'ung-dung':['Ứng dụng','kh-ud']};
EXTRA_ROUTES.push('quy-trinh','ung-dung','theo-doi');
const khOn=()=>typeof homeOn==='function' && homeOn() && moiOn() && BR.home==='khoi';
const khOf=r=>KH.find(x=>x.items.includes(r)), khCtId=r=>{ try{ return decodeURIComponent(String(r).slice(3)); }catch{ return String(r).slice(3); } };
{ const _can=can; can=function(mod,lvl='view'){ return /^(quy-trinh|ung-dung|theo-doi)$|^ct\//.test(mod)? !!S.user : /^da\//.test(mod)? _can('du-an') : _can(mod,lvl); };
  /* địa chỉ #ct/<mã việc>: mỗi việc một trang, quay lại bằng nút trình duyệt được, mở được từ tin nhắc */
  const _r=render; render=function(){ const h=(location.hash||'').slice(1); if(/^ct\/./.test(h)&&!VIEWS[h]) VIEWS[h]=()=>khDetail(h); if(/^da\/./.test(h)&&!VIEWS[h]) VIEWS[h]=()=>daPage(h.slice(3));
    /* mở mục từ trang một dự án thì mục đó chỉ lọc dự án ấy; về trang gốc thì bỏ lọc */
    if(KH_ROOT[h]||!h){ if(S.khPid&&S.pid===S.khPid) S.pid=''; S.khPid=''; S.khDa=''; }
    return _r(); }; }

/* Tên mục, quyền xem từng mục (giống menu cũ) */
const KH_L={'cong-viec':'Công việc',kpi:'KPI','nhac-nho':'Nhắc nhở','theo-doi':'Kết quả, theo dõi','du-an':'Dự án',quy:'Sổ quỹ',luong:'Lương','de-xuat':'Đề xuất','trinh-duyet':'Trình duyệt hồ sơ','ai-o-dau':'Ai ở đâu','nhan-su':'Nhân sự','ho-so':'Hồ sơ của tôi','lich-hop':'Lịch công tác','thong-bao':'Thông báo',
  'canh-bao':'Trung tâm cảnh báo','hien-truong':'Hiện trường (di động)','huong-dan':'Hướng dẫn sử dụng','giao-dien':'Giao diện, màu sắc','doi-chieu':'Danh mục chức năng','ework-cu':'Dữ liệu e-work cũ'};
/* tên gọn khi đứng cạnh nhau ở phần Dự án */
const KH_NGAN={'goi-thau':'Gói thầu','cb-goi-thau':'Gói chuẩn bị','tien-do':'Tiến độ','nghiem-thu':'Nghiệm thu','thanh-toan':'Thanh toán','cb-thanh-toan':'Thanh toán chuẩn bị','tv-thanh-toan':'Thanh toán tư vấn','canh-bao':'Cảnh báo','khoi-luong':'Khối lượng','nhat-ky':'Nhật ký','quyet-toan':'Quyết toán','von':'Vốn, giải ngân'}, khNgan=r=>KH_NGAN[r]||khLabel(r);
function khLabel(r){ if(r==='van-phong') return vpW(); if(r==='diem-danh') return vpBangCongLabel();
  const cb=NAV_CB.find(x=>x[0]===r), m=MODULES.find(x=>x.key===r); return KH_L[r]||(cb?cb[1]:r===NAV_TV[0]?NAV_TV[1]:r===NAV_DM[0]?NAV_DM[1]:m?m.label:r); }
function khShow(r){
  if(r==='giao-dien') return true;
  if(r==='theo-doi') return !modHidden('cong-viec');
  if(r==='ho-so') return !!(VP.st&&VP.st.me);
  if(['van-phong','diem-danh','ai-o-dau'].includes(r)&&modHidden('diem-danh')) return false;
  if(r==='ai-o-dau') return !!(VP.st&&VP.st.settings&&VP.st.settings.todayPublic)||!!vpCanAttAll();
  if(r==='diem-danh') return !!vpCanAttAll();
  if(r==='quy') return !!(VP.st&&VP.st.canFund);
  if(r==='doi-chieu') return can('quan-tri');
  if(r==='ework-cu') return can('quan-tri')&&!!VIEWS[r]&&/href="#ework-cu"/.test(KHD.nav||'');
  return can(r);
}
const khItems=k=>KH.find(x=>x.k===k).items.filter(khShow);
const khAll=()=>KH.flatMap(b=>khItems(b.k)), khTone=r=>(khOf(r)||KH[0]).t;

/* ---- Dòng việc: lấy từ máy chủ, giữ bản cũ trong lúc tải lại; hồ sơ trình duyệt dự án dựng từ quy trình sẵn có */
const KHD={d:null, qt:null, ct:{}, err:'', busy:false, at:0, uid:'', nav:'', nudged:{}};
async function khLoad(xem){
  if(KHD.busy||!S.user) return; KHD.busy=true; const u=S.user.id;
  try{ const d=await api('GET','/api/vp/dong-viec'+(xem&&xem.length?'?xem='+encodeURIComponent(xem.join(',')):'')); if(S.user&&S.user.id===u){ KHD.d=d; KHD.uid=u; KHD.err=''; } }
  catch(e){ KHD.err=errText(e); }
  KHD.busy=false; KHD.at=Date.now();
}
function khData(){ if(KHD.uid&&S.user&&KHD.uid!==S.user.id){ KHD.d=null; KHD.qt=null; KHD.ct={}; KHD.uid=''; KHD.at=0; }
  if(!KHD.busy && Date.now()-KHD.at>60000) khLoad().then(onData); return KHD.d; }
{ const _r=vpReset; vpReset=function(){ _r(); KHD.d=null; KHD.qt=null; KHD.ct={}; KHD.at=0; KHD.err=''; }; }
function khWf(){
  const out=[]; Object.keys(WF).forEach(col=>D(col).forEach(r=>{ if(!wfWaiting(col,r)||!pidOk(WF[col].pid(r))) return;
    const st=wfState(col,r); if(!st.step) return; const mine=wfCanAct(col,r,st), sent=st.sub&&st.sub.by===S.user.username; if(!mine&&!sent) return;
    const late=wfLateDays(col,r,st), steps=st.route.map((s,i)=>({t:s.label,khoi:'duyet',s:i<st.idx?1:i===st.idx?0:2,who:i===st.idx?(mine?'Bạn':wfHolder(col,st)):''}));
    steps.unshift({t:'Trình hồ sơ',khoi:'duan',s:1,who:sent?'Bạn':(st.sub&&(st.sub.byName||st.sub.by))||''}); if(col==='payments') steps.push({t:'Kho bạc chi',khoi:'tien',s:2,who:''});
    out.push({pid:WF[col].pid(r)||'*', id:`wf:${col}|${r.id}`, ct:`wf:${col}|${r.id}`, t:WF[col].label(r), sub:[WF[col].name,(get('projects',WF[col].pid(r))||{}).name].filter(Boolean).join(' · '), tu:sent?'Bạn':(st.sub&&(st.sub.byName||st.sub.by))||'', bang:'', cot:0, info:WF[col].info(r), due:late?`Trễ ${late} ngày`:st.due?`Hạn ${fmtDate(st.due)}`:'Chờ xử lý', bad:!!late, day:st.due||null, mine, khoi:'duyet', buoc:st.step.label, giu:wfHolder(col,st), act:`wf|${col}|${r.id}|${st.isLast?'approve':'check'}`, actL:st.step.verb||'Duyệt', steps}); }));
  return out;
}
function khRows(){ const d=KHD.d; const xs=[...((d&&d.rows)||[]),...khWf()]; const o=x=>(x.mine?0:2)+(x.bad?0:1);
  return xs.map((x,i)=>[x,i]).sort((a,b)=>o(a[0])-o(b[0])||String(a[0].day||'9').localeCompare(String(b[0].day||'9'))||a[1]-b[1]).map(x=>x[0]); }

/* tải lại đúng phần đang mở, giữ hình cũ trong lúc chờ */
async function khAgain(){ const r=S.route; if(r==='quy-trinh') await khLoadQt(); else if(/^ct\//.test(r)) await khLoadCt(khCtId(r)); else { KHD.qt=null; KHD.ct={}; } }
async function khLoadQt(){ const u=S.user.id; try{ const d=await api('GET','/api/vp/dong-viec/quy-trinh'); if(S.user&&S.user.id===u) KHD.qt=d; }catch(e){ KHD.qt={error:errText(e),rows:[]}; } }
async function khLoadCt(id){ const u=S.user.id; let d; if(id.startsWith('wf:')) return;
  try{ d=await api('GET','/api/vp/dong-viec/chi-tiet?id='+encodeURIComponent(id)); }catch(e){ d={error:errText(e)}; } if(S.user&&S.user.id===u) KHD.ct[id]=d; }

/* ---- Một dòng việc trên Trang chủ */
const khFirst=n=>homeFirstName(String(n||'').split(',')[0].trim());
function khAv(n){ const me=n==='Bạn', x=me?(S.user&&S.user.name)||'':String(n||'').split(',')[0].trim(); return `<span class="khb-av" style="--t:var(--tone${x?moiTone(x):1})" aria-hidden="true">${x?esc(initials(x)):ic('doc')}</span>`; }
const khNhac=x=>x.daNhac||KHD.nudged[x.id]?'<button class="btn ghost" disabled>Đã nhắc</button>':`<button class="btn" data-act="khb-nhac" data-id="${esc(x.id)}">Nhắc ${esc(khFirst(x.giu))}</button>`;
function khRow(x){
  return `<li class="khb-it${x.bad?' bad':''}" data-flow="${esc(x.id)}">${khAv(x.mine?x.tu:x.giu)}<a class="khb-t" href="#ct/${esc(encodeURIComponent(x.ct))}"><b>${esc(x.t)}</b><span>${esc(x.sub||'')}</span></a>
    <span class="khb-due${x.bad?' bad':''}">${esc(x.due)}${x.mine?'':`<i>${esc(x.buoc)}</i>`}</span><span class="khb-ac">${x.mine?`<button class="btn primary" data-act="khb-do" data-id="${esc(x.act)}">${esc(x.actL)}</button>`:x.nhac?khNhac(x):''}</span></li>`; }
const KH_TAB=[['toi','Chờ tôi',x=>x.mine],['tre','Quá hạn',x=>x.bad],['theo','Đang theo dõi',x=>!x.mine]];
ACT['khb-tab']=k=>{ const [ph,t]=k.split('|'); S.f['kht_'+ph]=t; S.f['khm_'+ph]=''; render(); };
ACT['khb-more']=ph=>{ S.f['khm_'+ph]=1; render(); };
ACT['khb-ph']=ph=>{ S.f.khph=ph; render(); };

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
  if(a==='tt') return id&&get('contracts',id)? goPay(id) : goRoute('thanh-toan');
  if(a==='tra'){ await ACT['db-task']('review|'+id); const k=$('#f_kind'); if(k){ k.value='reopen'; k.dispatchEvent(new Event('change',{bubbles:true})); } return; }
  if(a==='huy') return ACT['vp-req-decide'](id,fake('cancel'));
  if(KH_DO[a]) return KH_DO[a](id,x,y);
  if(a==='ykien') return khAnswer([id,x].filter(Boolean).join('|'));
  if(a==='wf') return ACT.wf([id,x,y].join('|'));
};
ACT['khb-nhac']=async(id,el)=>{ el.disabled=true; try{ const r=await api('POST','/api/vp/dong-viec/nhac',{id}); KHD.nudged[id]=1; toast('Đã nhắc '+(r.to||[]).join(', ')); }
  catch(e){ toast(errText(e),'err'); if(/đã nhắc/.test(errText(e))) KHD.nudged[id]=1; } render(); };
/* Chuyển tiếp: hỏi ý kiến một người, việc vẫn ở người đang giữ */
ACT['khb-chuyen']=id=>{ const me=S.user.id, xs=VP.emps.filter(e=>e.userId&&vpWorking(e)&&e.userId!==me); if(!xs.length) return toast('Chưa có người để hỏi.','err');
  openForm({title:'Chuyển tiếp xin ý kiến', narrow:true, submit:'Gửi', fields:[{key:'to',label:'Hỏi ai',type:'select',req:true,full:true,options:xs.map(e=>[e.userId,e.name])},{key:'text',label:'Cần hỏi gì',type:'textarea',req:true,full:true}],
    onSave:async v=>{ const r=await api('POST','/api/vp/dong-viec/chuyen-tiep',{id,to:v.to,text:v.text}); toast(`Đã hỏi ${r.to}. Việc vẫn ở bạn.`); setTimeout(khReload,30); return {id}; }}); };
function khAnswer(id){ openForm({title:'Cho ý kiến', narrow:true, submit:'Gửi', fields:[{key:'text',label:'Ý kiến của bạn',type:'textarea',req:true,full:true}],
    onSave:async v=>{ const r=await api('POST','/api/vp/dong-viec/y-kien',{id,text:v.text}); toast('Đã gửi ý kiến cho '+r.to); setTimeout(khReload,30); return {id}; }}); }
/* đang mở Trang chủ, Quy trình, chi tiết: tự lấy việc mới mỗi phút và khi quay lại cửa sổ (không vẽ lại khi đang mở biểu mẫu) */
{ const go=()=>{ if(S.user&&khOn()&&!document.hidden&&(!$('#ov')||$('#ov').hidden)&&(KH_ROOT[S.route]||/^(ct|da)\//.test(S.route))&&Date.now()-KHD.at>20000) khReload(); }; setInterval(go,60000); document.addEventListener('visibilitychange',go); }
async function khReload(){ while(KHD.busy) await new Promise(r=>setTimeout(r,100)); await khLoad(); await khAgain(); onData(); }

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
    if(y){ n={t:x.t, s:y.mine?`Bước kế của bạn: ${y.buoc}`:`${y.giu||'Người kế'} vừa nhận: ${y.buoc}`, id:y.ct}; break; }
    if(x.id.startsWith('wf:')){ const [c,i]=x.id.slice(3).split('|'), r=get(c,i); n={t:x.t, s:r?'Hồ sơ: '+wfDisp(c,wfStatus(c,r),r):'Đã xử lý', id:''}; break; }
    const e=(KHD.d.xong||{})[x.id]; if(e){ n={t:x.t, s:e, id:x.ct}; break; } }
  if(!n&&before){ const y=rows.find(x=>!had.has(x.id)&&!x.mine&&x.steps[0].who==='Bạn'); if(y) n={t:y.t, s:`${y.giu||'Người kế'} vừa nhận: ${y.buoc}`, id:y.ct}; }
  if(n) khNote(n); await khAgain(); onData();
}
function khNote(n){
  let b=$('#kh_note'); if(!b){ b=document.createElement('div'); b.id='kh_note'; b.setAttribute('role','status'); document.body.append(b); }
  b.innerHTML=`<span class="khb-ok" aria-hidden="true">✓</span><div><b>${esc(n.t)}</b><span>${esc(n.s)}</span></div>${n.id&&!(/^ct\//.test(S.route)&&khCtId(S.route)===n.id)?`<a class="btn sm" href="#ct/${esc(encodeURIComponent(n.id))}" data-act="khb-nx">Xem</a>`:''}<button class="icon-btn" data-act="khb-nx" aria-label="Đóng">×</button>`;
  b.hidden=false; clearTimeout(khNote.t); khNote.t=setTimeout(()=>{ b.hidden=true; },10000);
}
ACT['khb-nx']=(_,el)=>{ $('#kh_note').hidden=true; const h=el&&el.getAttribute('href'); if(h) location.hash=h; };

/* ---- Trang chủ */
const _homeCu=VIEWS['trang-chu'];
function khToday(){ if(!VP.st||!khShow('ai-o-dau')) return null; VP.td=VP.td||{}; const day=VP.st.today||TODAY, b=vpFetch(VP.td,day,'/api/vp/today?date='+day); return b&&!b.error? b : null; }
const khPins=()=>{ const ok=khAll(), g=KHD.d&&KHD.d.ghim; return g? g.filter(r=>ok.includes(r)) : Object.values(KH_PIN).flatMap(xs=>xs.filter(r=>ok.includes(r)).slice(0,6)); };
const khHref=r=>r==='giao-dien'?'href="#" data-act="appearance"':r==='ho-so'?'href="#" data-act="hs-me"':`href="#${r}"`;
function khCounts(){ const c={}; alerts().forEach(a=>{ const r=alertRoute(a); c[r]=(c[r]||0)+1; }); c['de-xuat']=(VP.st&&VP.st.pending)||0; c['nhac-nho']=typeof nhCount==='function'?nhCount():0; c['trinh-duyet']=wfMine().length; c['canh-bao']=alerts({all:true}).length; return c; }
function khSide(){
  const td=((KHD.d&&KHD.d.lich)||[]), l=td.filter(m=>m.today), nx=td.find(m=>!m.today), li=m=>`<a class="khb-sr" href="#lich-hop"><b>${m.today?vpHM(m.startAt):fmtDate(isoLocal(parseTs(m.startAt))).slice(0,5)}</b><span>${esc(m.title)}</span></a>`;
  const b=khToday(), day=VP.st.today||TODAY, W={cty:'ok',on:'info',ct:'info',nghi:'off',chua:'warn',vang:'warn',kh:'info'};
  const who=b? (b.workday||(b.rows||[]).some(r=>r.inAt)? (b.rows||[]).map(r=>({r,w:aodWhere(r,day,day)})).filter(x=>b.workday||x.r.inAt) : []) : [];
  return `<div class="khb-side"><section class="card"><h2>Hôm nay</h2>${l.length? l.slice(0,5).map(li).join('') : `<div class="khb-no">Không có lịch</div>${nx?li(nx):''}`}</section>
    ${b?`<section class="card"><h2><a href="#ai-o-dau">Ai ở đâu</a></h2>${who.length?who.slice(0,10).map(({r,w})=>`<div class="khb-sr2"><span>${esc(r.name)}</span><b class="${W[w.k]||''}">${esc(w.k==='ct'&&w.at?'Công tác, '+w.at:w.l)}</b></div>`).join(''):`<div class="khb-no">Ngày nghỉ</div>`}</section>`:''}</div>`;
}
VIEWS['trang-chu']=()=>{
  if(!khOn()) return _homeCu();
  if(S._lastRoute!=='trang-chu'){ if(VP.td) VP.td={}; if(Date.now()-KHD.at>1500) KHD.at=0; if(typeof nhReset==='function'&&VP.nh&&VP.nh[TODAY]&&!VP.nh[TODAY].error) nhReset(); }
  const hi=`<h1 class="khb-hi">Chào ${esc(homeFirstName(S.user&&S.user.name))}</h1>`;
  if(!VP.st){ if(!VP.loading&&!VP.err) vpLoad(); return hi+(VP.err? vpWait() : '<div class="empty">Đang tải…</div>'); }
  if(S._landing){ S._landing=0; if(vpNeedIn()){ setTimeout(()=>{ location.hash='van-phong'; },0); return '<div class="empty">Đang mở trang '+esc(vpW())+'…</div>'; } }
  khData(); nhData(); const rows=khRows(), c=khCounts(), phs=can('du-an')?['duan','vp']:['vp'], on=phs.includes(S.f.khph)?S.f.khph:phs.find(p=>rows.some(x=>x.mine&&khPhan(x)===p))||phs[0];
  const jump=phs.length>1?`<div class="khb-jump" role="group" aria-label="Chọn phần">${phs.map(p=>{ const n=rows.filter(x=>x.mine&&khPhan(x)===p).length; return `<button type="button" data-act="khb-ph" data-id="${p}" aria-pressed="${p===on}" class="${p===on?'on':''}">${KH_PH[p][0]}${n?` <i aria-label="${n} việc chờ bạn">${n}</i>`:''}</button>`; }).join('')}</div>`:'';
  return `<div class="hm khoi">${hi}${dbHero(null)}${jump}${phs.map(p=>`<section class="khb-ph ${p}${p===on?' on':''}" aria-label="${KH_PH[p][0]}"><header><span class="khb-phi" aria-hidden="true">${ic(KH_PH[p][1])}</span><h2>${KH_PH[p][0]}</h2><nav class="khb-pins" aria-label="Ứng dụng ${KH_PH[p][0]}">${khPins().filter(r=>(khOf(r)||{}).k==='duan'?p==='duan':p==='vp').map(r=>`<a ${khHref(r)}>${ic((MOI_IC[r]||['doc'])[0])}<span>${esc(khNgan(r))}</span>${p==='vp'&&c[r]>0?`<i aria-label="${c[r]} cần xem">${c[r]}</i>`:''}</a>`).join('')}</nav></header>
      ${p==='duan'?daStats():''}<div class="khb-two"><div>${khList(p,rows.filter(x=>khPhan(x)===p))}${p==='vp'?homeMsgs():''}</div>${p==='duan'?daSide():khSide()}</div></section>`).join('')}</div>`;
};
const KH_PH={duan:['Dự án','building'], vp:['Văn phòng','kh-vp']};
function khList(p,rows){ const t=KH_TAB.find(x=>x[0]===S.f['kht_'+p])||KH_TAB[0], xs=rows.filter(t[2]).sort((a,b)=>(b.bad?1:0)-(a.bad?1:0)), max=S.f['khm_'+p]?999:6;
  return `<section class="card khb-list" aria-label="Việc ${KH_PH[p][0]}"><div class="khb-tabs" role="group" aria-label="Lọc việc">${KH_TAB.map(([k,l,f])=>{ const n=rows.filter(f).length; return `<button type="button" data-act="khb-tab" data-id="${p}|${k}" aria-pressed="${k===t[0]}" class="${k===t[0]?'on':''}${k==='tre'&&n?' bad':''}">${l} <b>${KHD.d?n:''}</b></button>`; }).join('')}</div>
      ${KHD.err&&!KHD.d?`<div class="alert bad" style="margin:14px">${esc(KHD.err)} <button class="btn sm" data-act="khb-re">Thử lại</button></div>`:!KHD.d?'<div class="empty">Đang tải việc…</div>':xs.length?`<ul>${xs.slice(0,max).map(khRow).join('')}</ul>${xs.length>max?`<button class="btn ghost khb-more" data-act="khb-more" data-id="${p}">Xem thêm ${xs.length-max} việc</button>`:''}`:`<div class="khb-none">${ic('check')}<b>${t[0]==='toi'?'Không còn việc nào chờ bạn':t[0]==='tre'?'Không có việc quá hạn':'Không có việc đang theo dõi'}</b></div>`}</section>`; }
ACT['khb-re']=()=>{ KHD.at=0; render(); };

/* ---- Quy trình: mỗi cột một bước */
const KH_DX=['Đề xuất','Trưởng phòng duyệt','Giám đốc duyệt','Chi tiền','Xong'], KH_SP=['Đang làm','Nghiệm thu nội bộ','Xong'];
const KH_QT={da:['Gói thầu',['Chuẩn bị','Chọn nhà thầu','Thực hiện','Nghiệm thu','Thanh toán','Thanh lý, quyết toán','Xong']], sp:['Sản phẩm',KH_SP], td:['Đề xuất chi dự án',KH_DX],
  tt:['Đề xuất chi',KH_DX], np:['Nghỉ phép, công tác',['Đề xuất','Trưởng phòng duyệt','Giám đốc duyệt','Vào lịch, bảng công']], nb:['Việc nội bộ',KH_SP]};
const KH_QG={duan:['da','sp','td'], vp:['tt','np','nb']};
ACT['khb-qt']=k=>{ S.f.khqt=k; render(); };
ACT['khb-cot']=k=>{ S.f.khcot={...(S.f.khcot||{}),[k]:1}; render(); };
VIEWS['quy-trinh']=()=>{
  if(!khOn()){ setTimeout(()=>{ location.hash='trang-chu'; },0); return ''; }
  if((S._lastRoute!=='quy-trinh'||!KHD.qt)&&!KHD.qtb){ KHD.qtb=1; khLoadQt().then(()=>{ KHD.qtb=0; onData(); }); }
  if(!KHD.qt) return '<div class="khoi"><div class="head"><div class="grow"><h1>Quy trình</h1></div></div><div class="empty">Đang tải…</div></div>';
  const gs=Object.keys(KH_QG).filter(g=>g!=='duan'||can('du-an')), ks=gs.flatMap(g=>KH_QG[g]), fp=S.f.khqp&&KHD.qt.rows.some(x=>x.pid===S.f.khqp)?S.f.khqp:'', all=k=>KHD.qt.rows.filter(x=>x.bang===k);
  const k=ks.includes(S.f.khqt)?S.f.khqt:(ks.find(q=>all(q).length)||ks[0]), q=KH_QT[k], da=KH_QG.duan.includes(k), of=k=>all(k).filter(x=>!da||!fp||x.pid===fp), u=k==='da'?'gói':'việc';
  const pj=[...new Set(ks.filter(x=>KH_QG.duan.includes(x)).flatMap(x=>all(x).map(y=>y.pid)))].map(id=>get('projects',id)).filter(Boolean).sort(by('code'));
  const card=x=>`<a class="khb-c${x.bad&&!x.xong?' bad':''}${x.mine?' me':''}" href="#ct/${esc(encodeURIComponent(x.ct))}" data-flow="${esc(x.id)}"><b>${esc(x.t)}</b>${x.sub?`<span>${esc(x.sub)}</span>`:''}${k==='da'&&!x.xong&&x.buoc!==q[1][x.cot]?`<strong>${esc(x.buoc)}</strong>`:''}<em class="${x.xong?'ok':''}">${esc([x.due,x.mine?'Chờ bạn':''].filter(Boolean).join(' · '))}</em></a>`;
  return `<div class="khoi"><div class="head"><div class="grow"><h1>Quy trình</h1></div>${can('de-xuat')?'<button class="btn primary" data-act="vp-req-new">+ Tạo đề xuất</button>':''}</div>${KHD.qt.error?`<div class="alert bad">${esc(KHD.qt.error)}</div>`:''}
    <div class="khb-picks">${gs.map(g=>`<div class="khb-pick ${g}" role="group" aria-label="Quy trình ${KH_PH[g][0]}"><b>${KH_PH[g][0]}</b>${KH_QG[g].map(f=>{ const n=all(f).filter(x=>x.bad&&!x.xong).length; return `<button type="button" data-act="khb-qt" data-id="${f}" aria-pressed="${f===k}" class="${f===k?'on':''}">${KH_QT[f][0]}${n?`<i aria-label="${n} trễ">${n}</i>`:''}</button>`; }).join('')}</div>`).join('')}</div>
    ${da&&pj.length>1?`<div class="khb-fp"><select data-f="khqp" aria-label="Lọc theo dự án">${opts(pj.map(p=>[p.id,p.name]),fp,'Mọi dự án')}</select></div>`:''}
    <div class="khb-board${q[1].length>6?' c7':''}" tabindex="0" aria-label="Các bước của quy trình">${q[1].map((n,i)=>{ const xs=of(k).filter(x=>x.cot===i), last=i===q[1].length-1, who=last?[]:[...new Set(xs.map(x=>x.mine?'Bạn':khFirst(x.giu)).filter(Boolean))], id=k+i, max=S.f.khcot&&S.f.khcot[id]?999:8;
      return `<section class="${xs.some(x=>x.bad&&!x.xong)?'bad':last?'ok':''}"><header><b>${esc(n)}</b><span>${who.length?esc(who.slice(0,2).join(', ')+(who.length>2?'…':''))+' · ':''}${xs.length} ${u}${last&&k!=='np'&&k!=='da'?', 7 ngày':''}</span></header>${xs.slice(0,max).map(card).join('')}${xs.length>max?`<button class="btn ghost" data-act="khb-cot" data-id="${id}">Thêm ${xs.length-max}</button>`:''}</section>`; }).join('')}</div></div>`;
};

/* ---- Trang chi tiết một việc */
function khDetail(h){
  if(!khOn()){ setTimeout(()=>{ location.hash='trang-chu'; },0); return ''; }
  if(!VP.st){ if(!VP.loading&&!VP.err) vpLoad(); return vpWait(); }
  const id=khCtId(h); let d;
  if(id.startsWith('wf:')){ const row=khWf().find(x=>x.id===id); d=row? {row, info:[{k:'Hồ sơ',v:row.sub},{k:'Nội dung',v:row.info}], yKien:[]} : {error:'Hồ sơ này đã chuyển bước hoặc đã xử lý xong.'}; }
  else { if((S._lastRoute!==h||!KHD.ct[id])&&!KHD['b'+id]){ KHD['b'+id]=1; khLoadCt(id).then(()=>{ delete KHD['b'+id]; onData(); }); } d=KHD.ct[id]; }
  if(!d) return '<div class="khoi"><div class="empty">Đang tải…</div></div>';
  if(d.error) return `<div class="khoi"><div class="card khb-none">${esc(d.error)}</div></div>`;
  const x=d.row, key=id.slice(id.indexOf(':')+1), viec=/^(viec|xacnhan):/.test(id), dx=id.startsWith('dx:'), can1=x.mine||x.alt, own=dx&&x.act.startsWith('duyet|')&&x.steps[0].who==='Bạn';
  const back=x.act.startsWith('duyet|')?x.act.replace('duyet|','khong|'):x.act.startsWith('nghiem-thu|')?'tra|'+key:x.act.startsWith('wf|')&&x.mine?x.act.replace(/\|[a-z]+$/,'|return'):'';
  const b=(a,l,c='')=>`<button class="btn ${c}" data-act="khb-do" data-id="${esc(a)}">${esc(l)}</button>`;
  const bar=d.hoi?`<div class="khb-ask"><div><b>${esc(d.hoi.by)} hỏi bạn</b><p>${esc(d.hoi.q)}</p></div>${b('ykien|'+id,'Cho ý kiến','primary')}</div>`:'';
  return `<div class="khoi"><div class="head"><div class="grow"><h1>${esc(x.t)}</h1></div></div><div class="khb-two"><div class="khb-dl"><section class="card">${bar}
      ${x.xong?`<div class="khb-st ok">✓ ${esc(x.due)}</div>`:x.nen?`<div class="khb-st nen"><span>${esc(x.buoc)}${x.giu?', phụ trách: '+esc(x.giu):''}</span></div>`:can1?`${x.mine?'':`<div class="khb-st">Đang chờ ${esc(x.giu)}</div>`}<div class="khb-big">${b(x.act,x.actL,'go')}${d.chuyen?`<button class="btn" data-act="khb-chuyen" data-id="${esc(id)}">Chuyển tiếp</button>`:''}${back?b(back,'Trả lại','no'):''}</div>`
        :`<div class="khb-st${x.bad?' bad':''}"><span>Đang chờ ${esc(x.giu||'người xử lý')}: ${esc(lcFirst(x.buoc))}</span>${x.nhac&&!d.hoi?khNhac(x):''}</div>`}
      <dl>${d.info.map(i=>`<dt>${esc(i.k)}</dt><dd>${esc(i.v)}</dd>`).join('')}${x.xong||!x.due||x.act.startsWith('sua|')||(viec&&d.info.some(i=>i.k==='Hạn'))&&!x.bad?'':`<dt>${viec||!/^(Chờ|Hôm nay)/.test(x.due)?'Tình trạng':'Đã chờ'}</dt><dd class="${x.bad?'bad':''}">${esc(x.due==='Hôm nay'?'Mới gửi hôm nay':x.due.replace(/^Chờ (?=\d)/,''))}</dd>`}</dl>
      ${d.xem!==false&&(viec||dx)?`<div class="khb-link">${viec?`<button class="btn" data-act="cv-view" data-id="${esc(key)}">Nhật ký, tệp</button>`:`<button class="btn" data-act="vpt-req" data-id="${esc(key)}">Tệp đính kèm</button>`}${own?b('sua|'+key,'Sửa')+b('huy|'+key,'Hủy đề xuất'):''}</div>`:''}</section>
      ${daLinks(x,key)}
      ${d.yKien.length?`<section class="card khb-yk"><h2>Ý kiến</h2>${d.yKien.map(y=>`<div>${khAv(y.to)}<div><span>${esc(y.by)} hỏi ${esc(y.to)}: ${esc(y.q)}</span>${y.a?`<b>${esc(y.a)}</b>`:`<i>${y.het?'Không cần trả lời nữa':'Đang chờ trả lời'}</i>`}</div></div>`).join('')}</section>`:''}</div>
    <section class="card khb-way"><h2>Đường đi</h2><ol>${x.steps.map((s,i)=>`<li class="${s.s===1?'ok':s.s===0?'now':''}"${s.s===0?' aria-current="step"':''}><i aria-hidden="true">${s.s===1?'✓':i+1}</i><span><b>${esc(s.t)}</b><span>${s.auto?'Tự động':esc(s.who||'')}${s.s===0?(s.who?', ':'')+(x.nen?'phụ trách':'đang giữ'):s.at?`${s.who?' · ':''}${fmtDT(s.at)}`:''}</span></span></li>`).join('')}</ol></section></div></div>`;
}

/* ---- Ứng dụng: đủ mọi mục, bấm sao để ghim ra Trang chủ */
VIEWS['ung-dung']=()=>{
  if(!khOn()){ setTimeout(()=>{ location.hash='trang-chu'; },0); return ''; }
  if(!VP.st){ if(!VP.loading&&!VP.err) vpLoad(); return vpWait(); }
  khData(); const pin=khPins(), c=khCounts();
  return `<div class="khoi"><div class="head"><div class="grow"><h1>Ứng dụng</h1></div></div>${KH.map(b=>{ const xs=khItems(b.k); return xs.length?`<section class="khb-g"><h2>${esc(b.l)}</h2><div>${xs.map(r=>{ const on=pin.includes(r), l=khLabel(r); return `<div class="khb-app"><a ${khHref(r)}>${mi((MOI_IC[r]||['doc'])[0],b.t)}<span>${esc(l)}</span>${c[r]>0?`<i aria-label="${c[r]} cần xem">${c[r]}</i>`:''}</a><button type="button" data-act="khb-pin" data-id="${r}" aria-pressed="${on}" aria-label="${on?'Bỏ ghim':'Ghim'} ${esc(l)}" title="${on?'Bỏ ghim khỏi Trang chủ':'Ghim ra Trang chủ'}">${ic('kh-sao')}</button></div>`; }).join('')}</div></section>`:''; }).join('')}</div>`;
};
ACT['khb-pin']=async r=>{ if(!KHD.d) return; const old=KHD.d.ghim, p=khPins(), n=p.includes(r)? p.filter(x=>x!==r) : [...p,r]; if(n.length>16) return toast('Ghim tối đa 16 ứng dụng.','err');
  KHD.d.ghim=n; render(); try{ await api('PUT','/api/vp/dong-viec/ghim',{ds:n}); }catch(e){ KHD.d.ghim=old; toast(errText(e),'err'); render(); } };

/* ---- Kết quả, theo dõi: phần số liệu cũ của trang Hôm nay (KPI, tuần này, việc từng người, vinh danh, chi theo dự án) */
VIEWS['theo-doi']=()=>{
  if(!VP.st){ if(!VP.loading&&!VP.err) vpLoad(); return vpWait(); }
  const d=dbData(), sp=khOn()?(khData(),(KHD.d&&KHD.d.chiDuAn)||[]):[], h='<div class="head"><div class="grow"><h1>Kết quả, theo dõi</h1></div></div>';
  if(!d) return `<div class="khoi">${h}<div class="empty">Đang tải…</div></div>`; if(d.error) return `<div class="khoi">${h}${emptyBox(esc(d.error))}</div>`;
  return `<div class="khoi">${h}<div class="db-stats">${dbKpi(d)}${dbStreak(d)}${dbProducts(d)}</div>${dbWeek(d)}${dbPeople(d)}${dbProjects(d)}
    ${sp.length?`<section class="card khb-sp"><div class="hm-ch"><h2>Chi cho dự án qua đề xuất</h2></div><div class="tw"><table><thead><tr><th>Dự án</th><th class="r">Đã chi</th><th class="r">Chờ chi</th></tr></thead><tbody>${sp.map(x=>`<tr><td>${esc((get('projects',x.id)||{}).name||'')}</td><td class="r">${fmtN(x.chi)} đ</td><td class="r">${fmtN(x.cho)} đ</td></tr>`).join('')}</tbody></table></div></section>`:''}${dbFame(d)}</div>`;
};

/* ---- Menu 3 mục, thanh dưới 3 mục trên điện thoại, tiêu đề, thanh quay về */
const khRoot=()=>KH_ROOT[S.route]? (S.khRoot=S.route) : (S.khRoot||(/^(ct|da)\//.test(S.route)?'trang-chu':'ung-dung'));
const khMenu=()=>{ const n=khRows().filter(x=>x.mine).length, cur=khRoot(); return Object.entries(KH_ROOT).map(([r,[l,i]])=>({r,l,i,on:cur===r,n:r==='trang-chu'?n:0})); };
{ const _n=renderNav; renderNav=function(){ _n(); if(!khOn()) return; const nav=$('#nav'); KHD.nav=nav.innerHTML; khData();
    nav.innerHTML=khMenu().map(m=>`<a href="#${m.r}" class="${m.on?'on':''}"${m.on?' aria-current="page"':''}>${ic(m.i)}<span>${esc(m.l)}</span>${m.n?`<span class="cnt" aria-label="${m.n} việc chờ bạn">${m.n}</span>`:''}</a>`).join(''); };
  const _t=renderTop; renderTop=function(){ _t(); if(!khOn()) return; const r=KH_ROOT[S.route], h=$('#top .title'), ct=/^ct\//.test(S.route), da=/^da\//.test(S.route), own=r||ct||da||S.route==='theo-doi'; if(own) h.textContent=r?r[0]:ct?'Chi tiết':da?'Dự án':'Kết quả, theo dõi'; if(own){ const g=$('#gpid'); if(g) g.remove(); } };
  const _b=renderTabbar; renderTabbar=function(){ _b(); if(!khOn()) return; const t=$('#tabbar'), xs=khMenu(); t.classList.add('khb-tab'); t.style.gridTemplateColumns=`repeat(${xs.length},1fr)`;
    t.innerHTML=xs.map(m=>`<a href="#${m.r}" class="${m.on?'on':''}" aria-label="${esc(m.l)}${m.n?', '+m.n+' việc chờ bạn':''}">${ic(m.i)}<span>${esc(m.l)}</span>${m.n?`<i>${m.n}</i>`:''}</a>`).join(''); };
}
/* Ô tìm nhanh vẫn tìm đủ mọi mục dù menu đã gọn */
{ const _f=moiFindItems; moiFindItems=function(q){ const o=_f(q); if(!khOn()) return o;
    const k=moiKhongDau(q).trim().split(/\s+/).filter(Boolean), cum=k.join(' '), hit=s=>{ const x=moiKhongDau(s); return k.every(w=>x.includes(w)); }, d=x=>{ const l=moiKhongDau(x.l); return !cum?0:l.startsWith(cum)?2:l.includes(cum)?1:0; };
    const all=[{r:'trang-chu',l:'Trang chủ',g:''},{r:'quy-trinh',l:'Quy trình',g:''},{r:'ung-dung',l:'Ứng dụng',g:''},...KH.flatMap(b=>khItems(b.k).map(r=>({r,l:khLabel(r),g:b.l})))]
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
{ const _i=introAdd; introAdd=function(c,r){ _i(c,r); if(!khOn()||KH_ROOT[r]) return;
    let q=''; try{ q=khNotes(c,r); }catch(e){ console.error(e); } const b=khRoot(), pj=S.khDa&&(/^(ct|da)\//.test(r)||['cong-viec','bao-cao'].includes(r)||(khOf(r)||{}).k==='duan')&&r!=='da/'+S.khDa&&get('projects',S.khDa);
    c.insertAdjacentHTML('afterbegin',`<div class="khb-back">${pj?`<a href="#da/${esc(pj.id)}"><span aria-hidden="true">‹</span><span>${esc(pj.name)}</span></a>`:''}<a href="#${b}"><span aria-hidden="true">${pj?'':'‹'}</span><span>${KH_ROOT[b][0]}</span></a><span class="grow"></span>${q}</div>`); }; }

/* ---- Đề xuất chi tiền gắn dự án: thêm ô Dự án, hiện tên dự án trên thẻ đề xuất */
const KH_PJ=['Thanh toán','Tạm ứng','Xăng xe'];
{ const _o=openForm; let on=null;
  openForm=function(o){ const x=on; on=null; if(x&&o&&o.fields&&o.onSave){ const i=o.fields.findIndex(f=>f.key==='reason'), ps=D('projects').filter(p=>pidOk(p.id));
      if(ps.length){ o.fields.splice(i<0?o.fields.length:i,0,{key:'projectId',label:'Chi cho dự án (nếu có)',type:'select',full:true,options:ps.map(p=>[p.id,p.name])}); const sv=o.onSave; o.onSave=async v=>{ KHD.pj={v:v.projectId||null}; try{ return await sv(v); } finally{ KHD.pj=null; } }; } }
    return _o(o); };
  const _f=ACT['vp-req-form']; ACT['vp-req-form']=async(type,el,ev,rec)=>{ on= khOn()&&KH_PJ.includes(type)&&can('du-an')? {} : null; try{ return await _f(type,el,ev,rec); } finally{ on=null; } };
  const _a=api; api=function(m,u,b,p){ if(m==='PUT'&&b&&/^\/api\/vp\/requests\//.test(u)){ const old=Object.values(VP.reqs).flatMap(x=>Array.isArray(x)?x:[]).find(x=>x.id===b.id); b={...b, projectId: KHD.pj? KHD.pj.v : b.projectId!==undefined? b.projectId : (old&&old.projectId)||null}; } return _a(m,u,b,p); };
}
