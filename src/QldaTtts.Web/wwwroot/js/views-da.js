/* Bản 1.10.53 (anh Trí 29/12/2026: "Còn dự án thì sao", "đảm bảo logic, tính liên kết", "phân rõ ràng"): phần Dự án của Trang chủ mới.
   - Mỗi gói thầu đang ở bước nào, ai giữ, bước kế là gì: máy chủ tính (Services/DongViec.DuAn.cs), ở đây chỉ hiện. Tiến độ, tiền, cảnh báo dùng đúng hàm của các phân hệ nên khớp số.
   - Trang từng dự án (#da/<mã>): đường bước, việc cần xử lý, gói thầu, cảnh báo; mở mục nào cũng lọc sẵn dự án và có nút quay lại đúng dự án. */
const DA_COT=['Chuẩn bị','Chọn nhà thầu','Thực hiện','Nghiệm thu','Thanh toán','Thanh lý'];
const daGoi=pid=>((KHD.d&&KHD.d.goi)||[]).filter(x=>!pid||x.pid===pid), daEnd=p=>/hoàn thành|bàn giao|quyết toán|tạm dừng/i.test(p.status||'');
function daNum(p){
  const cs=D('contracts').filter(c=>contractPid(c)===p.id), sch=SCHED().some(s=>s.projectId===p.id), w=((KHD.d&&KHD.d.duAn)||[]).find(x=>x.id===p.id), goi=daGoi(p.id).filter(x=>!x.id.startsWith('pj:'));
  const n={p, cv:sum(cs,contractValue), paid:sum(cs,c=>contractPaid(c.id)), w, goi, bad:goi.filter(x=>x.bad&&x.cot<6).length, need:goi.filter(x=>x.can).length};
  if(sch){ n.v=projProgress(p.id); n.plan=projExpected(p.id); n.by='tiến độ'; n.txt=`${Math.round(n.v)}%, kế hoạch ${Math.round(n.plan)}%`; }
  else if(w&&w.tong){ n.v=w.xong*100/w.tong; n.txt=`${w.xong}/${w.tong} sản phẩm`; }
  else { n.v=null; n.txt='Chưa lập tiến độ'; }
  n.lag=(n.plan!=null&&n.plan-n.v>10)||(n.plan==null&&!!(w&&w.tre)); n.slow=n.lag||n.bad>0||!!(w&&w.tre); return n; }
function daList(){ const al={}; alerts({all:true}).forEach(a=>{ if(a.pid) al[a.pid]=(al[a.pid]||0)+1; });
  return projects().filter(p=>!daEnd(p)||daGoi(p.id).some(x=>x.can)).map(p=>({...daNum(p), al:al[p.id]||0})).sort((a,b)=>(b.need?1:0)-(a.need?1:0)||(b.slow?1:0)-(a.slow?1:0)||b.al-a.al||b.cv-a.cv); }
const daBar=n=>n.v==null?'':`<i class="khb-bar${n.lag?' bad':''}" aria-hidden="true"><em style="width:${Math.min(100,Math.round(n.v))}%"></em>${n.plan!=null?`<u style="left:${Math.min(100,Math.round(n.plan))}%"></u>`:''}</i>`;
const daTy=v=>v>=1e9? fmtTy(v) : v>=1e6? fmtN(v/1e6,0)+' triệu' : fmtN(v)+' đ';
const daStat=(l,v,s,k,href)=>`<a class="khb-num${k?' '+k:''}" href="${href}"><span>${l}</span><b>${v}</b>${s?`<small>${s}</small>`:''}</a>`;
function daStats(){ if(!KHD.d) return ''; const xs=daList().filter(n=>!daEnd(n.p)), g=daGoi().filter(x=>x.id.startsWith('gt:')&&xs.some(n=>n.p.id===x.pid)), cv=sum(xs,'cv'), paid=sum(xs,'paid'), slow=xs.filter(n=>n.slow).length, al=alerts({all:true}).length;
  return `<div class="khb-nums">${daStat('Đang làm',xs.length+' dự án',g.filter(x=>x.cot<6).length+' gói thầu','','#du-an')}${daStat('Chậm',slow+' dự án','',slow?'bad':'','#du-an')}${can('goi-thau')?daStat('Giá trị hợp đồng',daTy(cv),'','','#goi-thau')+daStat('Đã thanh toán',daTy(paid),cv?fmtP(pct(paid,cv)):'','','#thanh-toan'):''}${daStat('Cảnh báo',al,'',al?'warn':'','#canh-bao')}</div>`; }
function daSide(){ if(!KHD.d) return '<div class="khb-side"></div>'; const xs=daList(), max=S.f.khdam?999:5;
  return `<div class="khb-side"><section class="card"><h2><a href="#du-an">Từng dự án</a></h2>${xs.slice(0,max).map(n=>`<a class="khb-pj" href="#da/${esc(n.p.id)}"><span>${esc(n.p.name)}</span>${daBar(n)}<small>${esc(n.txt)}</small>${n.bad||n.need||n.al?`<small class="bad">${[n.bad?n.bad+' gói trễ':'',n.need?n.need+' gói chờ làm':'',n.al?n.al+' cảnh báo':''].filter(Boolean).join(' · ')}</small>`:''}</a>`).join('')||'<div class="khb-no">Chưa có dự án đang làm</div>'}${xs.length>max?`<button class="btn ghost" data-act="khb-dam">Thêm ${xs.length-max} dự án</button>`:''}</section></div>`; }
ACT['khb-dam']=()=>{ S.f.khdam=1; render(); };

/* ---- Trang một dự án */
function daPage(pid){
  if(!khOn()){ setTimeout(()=>{ S.sel.project=pid; location.hash='du-an'; },0); return ''; }
  const p=projects().find(x=>x.id===pid); if(!p) return '<div class="khoi"><div class="card khb-none">Không tìm thấy dự án, hoặc bạn không được xem dự án này.</div></div>';
  if(!VP.st&&!VP.loading&&!VP.err) vpLoad();
  khData(); S.khDa=pid; const n=daNum(p), goi=n.goi, rows=khRows().filter(x=>x.pid===pid), al=alerts({all:true}).filter(a=>a.pid===pid), sp=((KHD.d&&KHD.d.chiDuAn)||[]).find(x=>x.id===pid), w=n.w, mgr=(D('users').find(u=>u.id===p.managerUserId)||{}).name;
  const seen=new Set(rows.map(x=>x.id)), max=S.f['khm_da']?999:8, gt=goi.filter(x=>x.id.startsWith('gt:')), qt=goi.find(x=>x.id.startsWith('qt:'));
  const goRow=x=>{ const k=get('packages',x.id.slice(3))||{}, t=k.id?pkgTrack(k):null, own=x.can&&x.mine&&!seen.has(x.id); return `<li class="khb-gt${x.bad&&x.cot<6?' bad':''}"><a href="#ct/${esc(encodeURIComponent(x.id))}"><b>${esc(x.t)}</b><span>${esc([k.code,k.id&&contractOfPkg(k.id)?daTy(contractValue(contractOfPkg(k.id))):'',t&&t.mode==='sched'?Math.round(t.v)+'%':''].filter(Boolean).join(' · '))}</span></a>
      <span class="khb-dots" role="img" aria-label="${x.cot>5?'Đã xong':`Bước ${x.cot+1} trên 6: ${DA_COT[x.cot]}`}">${DA_COT.map((_,i)=>`<i class="${i<x.cot?'ok':i===x.cot?'now':''}"></i>`).join('')}</span>
      <span class="khb-gn"><b>${esc(x.buoc)}</b><span>${esc([x.giu,x.due].filter(Boolean).join(' · '))}</span></span>${own?`<button class="btn primary" data-act="khb-do" data-id="${esc(x.act)}">${esc(x.actL)}</button>`:''}</li>`; };
  const mo=['goi-thau','cb-goi-thau','tien-do','nhat-ky','khoi-luong','nghiem-thu','thanh-toan','cb-thanh-toan','tv-thanh-toan','von','quyet-toan','gpmb','mo-hinh','bao-cao'].filter(r=>khShow(r)&&!(r==='goi-thau'&&khShow('cb-goi-thau')&&gt.length&&D('packages').every(k=>k.projectId!==pid||pkgPhase(k)==='cb'))&&(!/^(cb|tv)-/.test(r)||D('packages').some(k=>k.projectId===pid&&(r==='tv-thanh-toan'?phRoute('thanh-toan',pkgPhase(k))!=='cb-thanh-toan'&&/tư vấn/i.test(k.type||''):pkgPhase(k)==='cb'))));
  return `<div class="khoi"><div class="head"><div class="grow"><h1>${esc(p.name)}</h1><p class="khb-meta">${esc(p.code)} ${statusPill(p.status)}${mgr?` Phụ trách: ${esc(mgr)}`:''}</p></div><button class="btn" data-act="khb-hs" data-id="${esc(pid)}|info">Hồ sơ dự án</button>${can('cong-viec')&&!modHidden('cong-viec')?`<button class="btn primary" data-act="cv-add" data-id="${esc(pid)}|">+ Giao việc</button>`:''}</div>
    <ol class="khb-way7">${DA_COT.concat('Quyết toán').map((l,i)=>{ const c=i<6?gt.filter(x=>x.cot===i):qt?[qt]:[], done=i<6?gt.length>0&&gt.every(x=>x.cot>i):/đã quyết toán/i.test(p.status||''); return `<li class="${c.length?(c.some(x=>x.bad)?'bad':'now'):done?'ok':''}"><i>${done?'✓':c.length||''}</i><b>${l}</b><span>${c.length?(i<6?c.length+' gói':esc(qt.buoc)):''}</span></li>`; }).join('')}</ol>
    <div class="khb-nums">${daStat('Tiến độ',n.v==null?'Chưa lập':Math.round(n.v)+'%',n.plan!=null?'Kế hoạch '+Math.round(n.plan)+'%':n.v!=null?'Theo sản phẩm':'',n.plan!=null&&n.plan-n.v>10?'bad':'','#tien-do')}${can('goi-thau')?daStat('Giá trị hợp đồng',daTy(n.cv),'','','#goi-thau')+daStat('Đã thanh toán',daTy(n.paid),n.cv?fmtP(pct(n.paid,n.cv)):'','','#thanh-toan'):''}${w?daStat('Sản phẩm đã nghiệm thu',`${w.xong}/${w.tong}`,w.tre?w.tre+' việc trễ':'',w.tre?'bad':'','#cong-viec'):''}${sp?daStat('Chi qua đề xuất',daTy(sp.chi),sp.cho?'Chờ chi '+daTy(sp.cho):'',sp.cho?'warn':'','#theo-doi'):''}</div>
    <div class="khb-two"><div><section class="card khb-list"><h2 class="khb-lh">Cần xử lý</h2>${!KHD.d?'<div class="empty">Đang tải…</div>':rows.length?`<ul>${rows.slice(0,max).map(khRow).join('')}</ul>${rows.length>max?`<button class="btn ghost khb-more" data-act="khb-more" data-id="da">Xem thêm ${rows.length-max} việc</button>`:''}`:`<div class="khb-none">${ic('check')}<b>Không có việc đang chờ ở dự án này</b></div>`}</section>
      <section class="card khb-list"><h2 class="khb-lh">Gói thầu</h2>${gt.length?`<ul>${gt.map(goRow).join('')}</ul>`:`<div class="khb-none">Chưa có gói thầu${can('goi-thau','edit')?` <button class="btn" data-act="khb-mo" data-id="goi-thau">Lập gói thầu</button>`:''}</div>`}</section>${daVet(pid)}</div>
      <div class="khb-side">${al.length?`<section class="card"><h2>Cảnh báo (${al.length})</h2>${alertList(al,'',3)}</section>`:''}<section class="card"><h2>Mở trong dự án này</h2><div class="khb-mo"><button data-act="khb-hs" data-id="${esc(pid)}|tasks">${ic('kanban')}Công việc</button><button data-act="khb-hs" data-id="${esc(pid)}|legal">${ic('doc')}Hồ sơ pháp lý</button>${mo.map(r=>`<button data-act="khb-mo" data-id="${r}">${ic((MOI_IC[r]||['doc'])[0])}${esc(khNgan(r))}</button>`).join('')}</div></section></div></div></div>`;
}
/* Lưu vết: ai nhập, sửa gì trong dự án */
VP.vet={};
function daVet(pid){ const n=S.f.khvet===pid?200:8, key=pid+'|'+n; if(S._lastRoute!=='da/'+pid&&VP.vet[key]) delete VP.vet[key]; const d=vpFetch(VP.vet,key,`/api/vp/dong-viec/vet?da=${encodeURIComponent(pid)}&n=${n}`); if(!d||d.error||!d.rows.length) return '';
  return `<section class="card khb-list"><h2 class="khb-lh">Ai vừa cập nhật</h2><ul class="khb-vet">${d.rows.map(x=>`<li><time>${fmtDT(x.at)}</time><span><b>${esc(x.ai||'Hệ thống')}</b> ${esc(lcFirst(x.viec||''))} ${esc(lcFirst(x.muc||''))}<em>${esc(x.nd||'')}</em></span></li>`).join('')}</ul>${d.them&&n<200?`<button class="btn ghost khb-more" data-act="khb-vet" data-id="${esc(pid)}">Xem thêm</button>`:''}</section>`; }
ACT['khb-vet']=pid=>{ S.f.khvet=pid; render(); };
{ const _r=vpReset; vpReset=function(){ _r(); VP.vet={}; }; const _a=khAfter; khAfter=async function(b){ VP.vet={}; return _a(b); }; }

/* mở một mục đã lọc sẵn dự án đang xem */
const daLoc=pid=>{ S.pid=pid; S.khPid=pid; S.khDa=pid; S.sel={}; };
ACT['khb-mo']=r=>{ daLoc(khDaNow()); goRoute(r); }; const khDaNow=()=>/^da\//.test(S.route)?S.route.slice(3):S.khDa||'';
ACT['khb-hs']=x=>{ const [pid,t]=x.split('|'); S.khDa=pid; S.sel.project=pid; S.tab.proj=t; goRoute('du-an'); };
document.addEventListener('click',e=>{ const a=e.target.closest&&e.target.closest('.khb-num'); if(a&&/^da\//.test(S.route)) daLoc(S.route.slice(3)); },true);
{ const _o=ACT['open-project']; ACT['open-project']=(id,...a)=>khOn()? goRoute('da/'+id) : _o(id,...a); }
function daLinks(x){ if(!/^(gt|qt|pj|tt|hd):/.test(x.id)||!x.pid||x.pid==='*') return ''; const k=x.id.startsWith('gt:')&&x.id.slice(3);
  return `<div class="khb-link">${k&&can('goi-thau')&&!x.act.startsWith('goi|')?`<button class="btn" data-act="khb-do" data-id="goi|${esc(k)}">Mở gói thầu</button>`:''}<a class="btn" href="#da/${esc(x.pid)}">Trang dự án</a></div>`; }

/* ---- Nút làm bước kế của gói thầu: mở đúng biểu mẫu của phân hệ, điền sẵn dự án, gói, hợp đồng, số tiền còn lại */
const daPick=(cat,re,not)=>catalog(cat).find(x=>re.test(x)&&!(not&&not.test(x)))||'';
const KH_DO={
  goi:id=>goPkg(id),
  hdmoi:id=>ACT['add-contract'](id),
  'tt-moi':id=>{ const c=get('contracts',id); if(!c) return toast('Không tìm thấy hợp đồng.','err'); const left=Math.max(0,contractValue(c)-contractPaid(id)), pl=D('payplans').filter(p=>p.contractId===id&&!planPaid(p)).sort(by('planDate'))[0], k=payKinds(id), done=daGoi().some(x=>x.act==='tt-moi|'+id&&x.cot===4);
    openForm({wf:'payments', title:'Lập hồ sơ thanh toán', fields:payFields(id), value:{contractId:id, date:TODAY, kind:k.find(x=>/quyết toán/i.test(x)&&done)||k.find(x=>payIsVol({kind:x})||/sản phẩm/i.test(x))||k[0]||'', ...(done?{amount:left}:pl?{amount:N(pl.amount)}:{}), ...(pl?{payPlanId:pl.id}:{}), content:'Thanh toán '+((pkgOf(c.packageId)||{}).name||'')}, onSave:async v=>await payCheck(v)? save('payments',{...v,status:'Đề nghị'},v.number):false}); },
  nt:id=>{ const k=pkgOf(id); if(!k) return; openForm({wf:'acceptances', title:'Lập nghiệm thu', fields:accFields(), value:{projectId:k.projectId, packageId:id, date:TODAY, result:'Đạt', kind:daPick('Loại nghiệm thu, bàn giao',/hoàn thành/i,/hạng mục|giai đoạn/i), content:'Nghiệm thu hoàn thành '+k.name}, onSave:v=>accCheck(v)?save('acceptances',v,(v.number||v.kind)):false}); },
  nts:id=>{ const k=pkgOf(id); if(k) { S.pid=k.projectId; S.khPid=k.projectId; } goRoute('nghiem-thu'); },
  tl:id=>{ const k=pkgOf(id), c=k&&contractOfPkg(id); if(!c) return toast('Gói thầu chưa có hợp đồng.','err');
    openForm({title:'Thanh lý hợp đồng '+(c.number||''), narrow:true, submit:'Xác nhận thanh lý', fields:[{key:'info',type:'html',label:'',full:true,html:`<p style="margin:0">${esc(k.name)}<br>Giá trị ${fmtVND(contractValue(c))} đồng, đã thanh toán ${fmtVND(contractPaid(c.id))} đồng.</p>`},{key:'att',label:'Biên bản thanh lý',type:'attach',col:'contracts',kind:'Thanh lý hợp đồng',cur:null,full:true}], value:{},
      onSave:async()=>{ await save('packages',{...pkgOf(id), status:'Đã thanh lý hợp đồng'}); return get('contracts',c.id); }}); },
  'qt-moi':id=>ACT['add-settlements'](id), qt:id=>ACT['edit-settlements'](id),
  da:id=>goRoute('da/'+id), bang:id=>{ S.f.khqt=id; S.f.khqp=''; goRoute('quy-trinh'); } };
