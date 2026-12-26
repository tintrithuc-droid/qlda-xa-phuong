/* Bản 1.10.44 (anh Trí 24/12/2026): Sổ quỹ của phòng và của công ty.
   Nhập quỹ trước rồi mới chi. Đề xuất tạm ứng, ứng lương, thanh toán đã duyệt: người giữ quỹ bấm Chi.
   Ứng lương, tạm ứng là xuất quỹ, lương vẫn nhận đủ; người ứng tự trả lại quỹ (Thu hoàn ứng). Sổ hiện ai còn nợ quỹ. */
EXTRA_ROUTES.push('quy');
VP.quy={};
const quyKey = () => S.f.quym || TODAY.slice(0,7);
const quyData = () => vpFetch(VP.quy, quyKey(), '/api/vp/quy?month='+quyKey());
function quyReset(){ VP.quy={}; VP.quyBook={}; }
VP.quyBook={};
const quyBook = id => vpFetch(VP.quyBook, id+'|'+quyKey(), `/api/vp/quy/${encodeURIComponent(id)}/so?month=${quyKey()}`);
const qVnd = v => (Number(v)||0).toLocaleString('vi-VN')+' đ';
function quyMonthNav(){ const m=quyKey(); const [y,mo]=m.split('-').map(Number); const sh=k=>{ const d=new Date(y,mo-1+k,1); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); };
  return `<div class="db-mnav"><button class="btn sm ghost" data-act="quy-m" data-id="${sh(-1)}" aria-label="Tháng trước">‹</button><b>Tháng ${mo}/${y}</b><button class="btn sm ghost" data-act="quy-m" data-id="${sh(1)}" aria-label="Tháng sau"${m>=TODAY.slice(0,7)?' disabled':''}>›</button></div>`; }
ACT['quy-m']=m=>{ S.f.quym=m; render(); };
ACT['quy-sel']=id=>{ S.f.quyf=id; render(); };

const quyShort = v => { const n=Math.abs(v); return n>=1e9? fmtN(v/1e9,2)+' tỷ' : n>=1e6? fmtN(v/1e6,2)+' triệu' : qVnd(v); };
/* Bản 1.10.45: chuyển quỹ bằng dãy thẻ nhỏ, quỹ đang xem hiện to một khung (tồn, thu, chi, chờ chi, đang ứng) kèm nút ghi sổ;
   chờ chi, sổ thu chi, đang ứng là ba thẻ dùng hết chiều ngang */
function quyHero(f, pend, debts, admin){
  const need=sum(pend,p=>N(p.amount)), lack=need-f.balance, st=(l,v,c)=>`<div class="${c||''}"><span>${l}</span><b>${v}</b></div>`;
  return `<section class="quy-hero quy-card" aria-label="${esc(f.name)}">
    <div class="quy-main"><div class="quy-n">${esc(f.name)}${f.closed?' '+pill('Đã đóng',''):''}</div>
      <div class="quy-b">${qVnd(f.balance)}</div>
      <div class="quy-k">Tồn quỹ hiện tại · ${f.keeperName?'Giữ quỹ: '+esc(f.keeperName):'Chưa có người giữ quỹ'}</div>
      ${f.canEdit&&!f.closed||admin?`<div class="quy-act">${f.canEdit?`<button class="btn primary" data-act="quy-thu"${lack>0?` data-id="${lack}"`:''}>${ic('down')}Nhập quỹ</button><button class="btn" data-act="quy-chi">${ic('up')}Chi khác</button>`:''}${admin?`<button class="btn" data-act="quy-edit" data-id="${esc(f.id)}">Sửa quỹ</button>`:''}</div>`:''}</div>
    <div class="quy-sts">${st('Thu trong tháng',qVnd(f.inMonth),'in')}${st('Chi trong tháng',qVnd(f.outMonth),'out')}${st('Chờ chi'+(pend.length?` (${pend.length})`:''),qVnd(need))}${st('Đang cho ứng'+(debts.length?` (${debts.length})`:''),qVnd(f.debt))}</div></section>
    ${lack>0&&pend.length?`<div class="quy-lack">${ic('wallet')}<span>${f.balance>0?'Quỹ chưa đủ chi hết.':'Quỹ đang hết tiền.'} Cần nhập thêm <b>${qVnd(lack)}</b> để chi đủ ${pend.length} đề xuất đang chờ.</span></div>`:''}`;
}
const quyAv = n => `<span class="av" aria-hidden="true">${esc(initials(n||'?'))}</span>`;

VIEWS['quy']=()=>{
  const d=quyData();
  if(d===null) return '<div class="empty">Đang tải…</div>';
  if(d.error) return `<div class="alert bad">${esc(d.error)}</div>`;
  const head=`<div class="head"><div class="grow"><h1>Sổ quỹ</h1></div>${quyMonthNav()}${d.canAdmin?'<button class="btn" data-act="quy-new">+ Lập quỹ</button>':''}</div>`;
  if(!d.funds.length) return head+`<div class="card"><div class="empty">${d.canAdmin?'Chưa có quỹ nào. Bấm "Lập quỹ" để tạo Quỹ công ty hoặc quỹ của phòng.':'Bạn chưa được xem quỹ nào.'}</div></div>`;
  const sel=d.funds.find(f=>f.id===S.f.quyf)||d.funds[0];
  const pend0=d.pending.filter(p=>p.funds.includes(sel.id)), pend=pend0.filter(p=>p.type!=='Nhập quỹ'), inq=pend0.filter(p=>p.type==='Nhập quỹ'), debts=d.debts.filter(x=>x.fundId===sel.id);
  const pick=d.funds.length>1?`<div class="quy-pick" role="group" aria-label="Chọn quỹ">${d.funds.map(f=>`<button type="button" class="${f.id===sel.id?'on':''}" aria-pressed="${f.id===sel.id}" data-act="quy-sel" data-id="${esc(f.id)}"><span>${esc(f.name)}</span><b>${quyShort(f.balance)}</b></button>`).join('')}</div>`:'';
  const tabs=[['cho',inq.length?'Chờ chi, chờ nhập':'Chờ chi',pend.length+inq.length],['so','Sổ thu chi',0],['ung','Đang ứng, chưa trả',debts.length]];
  const t=tabs.some(x=>x[0]===S.tab.quy)? S.tab.quy : pend.length||inq.length?'cho':'so';
  let body='';
  const selIds=VP.quySel||(VP.quySel=new Set());
  const start=sel.canEdit&&pend.length? `<details class="card quy-start"${sel.balance<=0&&!sel.inMonth&&!sel.outMonth?' open':''}><summary><b>Chốt sổ: xử lý các khoản tồn</b> <span class="small muted">làm một lần khi bắt đầu dùng sổ quỹ</span></summary>
      <ol class="small" style="margin:8px 0 4px 18px;padding:0;line-height:1.6"><li><b>Nhập quỹ</b> số tiền quỹ đang thực có hôm nay (theo sổ tay, Excel), nội dung "Tồn quỹ đầu kỳ".</li>
      <li>Khoản nào <b>đã đưa tiền rồi</b> (đã trừ trong số tồn ở bước 1): tích chọn rồi bấm <b>Đã chi trước</b>. Phần mềm chỉ ghi nhận đã chi, không trừ quỹ lần nữa.</li>
      <li>Khoản <b>chưa đưa tiền</b>: để nguyên. Khi đưa tiền thì bấm <b>Chi</b> ở dòng đó, quỹ tự trừ.</li></ol></details>` : '';
  /* Bản 1.10.49: đề xuất nhập quỹ Giám đốc đã duyệt: người giữ quỹ nhận tiền rồi bấm Ghi nhập */
  const inqBox=inq.length? `<div class="card quy-list quy-inq"><h3 class="quy-h">Nhập quỹ đã duyệt, chờ ghi thu</h3>${inq.map(p=>`<div class="quy-pi">${quyAv(p.name)}
      <div class="quy-w"><b>${esc(p.name||'')}</b><span class="quy-t in">Nhập quỹ</span></div>
      <div class="quy-d">${esc(p.title||p.reason||'')}<div class="small muted">${esc(p.code)} · ${esc(p.approverName||'')} duyệt ${fmtDate(p.decidedAt)}</div></div>
      <b class="quy-amt quy-in">+${qVnd(p.amount)}</b>${sel.canEdit?`<button class="btn primary" data-act="quy-in" data-id="${esc(p.id)}" aria-label="Ghi nhập ${esc(p.code)}">Ghi nhập</button>`:''}</div>`).join('')}</div>` : '';
  if(t==='cho') body=inqBox+(pend.length? start+`<div class="card quy-list">${sel.canEdit?`<div class="quy-bulk"><label><input type="checkbox" data-act="quy-all"${pend.every(p=>selIds.has(p.id))?' checked':''}> Chọn tất cả</label><span class="grow"></span>${selIds.size?`<span class="small">Đã chọn ${[...selIds].filter(i=>pend.some(p=>p.id===i)).length} khoản · ${qVnd(sum(pend.filter(p=>selIds.has(p.id)),p=>N(p.amount)))}</span><button class="btn" data-act="quy-pre">Đã chi trước (không ghi sổ)</button>`:''}</div>`:''}${pend.map(p=>`<div class="quy-pi">${sel.canEdit?`<input type="checkbox" class="quy-ck" data-act="quy-ck" data-id="${esc(p.id)}"${selIds.has(p.id)?' checked':''} aria-label="Chọn ${esc(p.code)}">`:''}${quyAv(p.name)}
      <div class="quy-w"><b>${esc(p.name||'')}</b><span class="quy-t ${p.type==='Thanh toán'||p.type==='Xăng xe'?'pay':'adv'}">${esc(p.type)}</span></div>
      <div class="quy-d">${esc(p.title||p.reason||'')}<div class="small muted">${esc(p.code)} · ngày ${fmtDate(p.date)} · ${esc(p.approverName||'')} duyệt ${fmtDate(p.decidedAt)}</div></div>
      <b class="quy-amt">${qVnd(p.amount)}</b>${sel.canEdit?`<button class="btn primary" data-act="quy-pay" data-id="${esc(p.id)}" aria-label="Chi ${esc(p.code)}">Chi</button>`:''}</div>`).join('')}
      <div class="quy-sum"><span>Tổng chờ chi</span><b>${qVnd(sum(pend,p=>N(p.amount)))}</b></div></div>` : emptyBox('Không có đề xuất nào chờ chi.'));
  else if(t==='ung') body=debts.length? `<div class="card quy-list">${debts.map(x=>`<div class="quy-pi">${quyAv(x.name)}
      <div class="quy-w"><b>${esc(x.name)}</b><span class="quy-t adv">${esc(x.type)}</span></div>
      <div class="quy-d"><div class="quy-prog"><i style="width:${Math.round(x.repaid*100/x.paid)}%"></i></div><div class="small muted">${esc(x.code)} · đã trả ${qVnd(x.repaid)} / ${qVnd(x.paid)} · ứng ngày ${fmtDate(x.paidDate)}</div></div>
      <b class="quy-amt bad">${qVnd(x.left)}</b>${sel.canEdit?`<button class="btn" data-act="quy-back" data-id="${esc(x.requestId)}">Thu hoàn ứng</button>`:''}</div>`).join('')}</div>` : emptyBox('Không ai còn nợ quỹ.');
  else { const b=quyBook(sel.id);
    body= b===null? '<div class="empty">Đang tải sổ…</div>' : b.error? `<div class="alert bad">${esc(b.error)}</div>` :
    `<div class="quy-ob"><span>Tồn đầu tháng <b>${qVnd(b.open)}</b></span><span>Tồn cuối <b>${qVnd(b.close)}</b></span></div>`+
    (b.rows.length? table([{h:'Ngày',f:r=>fmtDate(r.date)},{h:'Nội dung',f:r=>esc(r.content)+(r.request?`<div class="small muted">${esc(r.request)}</div>`:'')},{h:'Người nộp / nhận',f:r=>esc(r.person||'')},
      {h:'Thu',r:1,f:r=>r.kind==='thu'?`<b class="quy-in">+${qVnd(r.amount)}</b>`:''},{h:'Chi',r:1,f:r=>r.kind==='chi'?`<b class="quy-out">−${qVnd(r.amount)}</b>`:''},{h:'Tồn',r:1,f:r=>qVnd(r.balance)},{h:'Người ghi',f:r=>esc(r.createdByName||'')}], b.rows,
      {actions:r=>r.canDelete?`<button class="btn sm ghost danger" data-act="quy-del" data-id="${esc(r.id)}">Xóa</button>`:''}) : emptyBox('Tháng này chưa có dòng thu, chi nào.'))
    + (b.locked?`<p class="small muted">${pill('Sổ tháng này đã khóa','')} Qua ngày 5 tháng sau sổ khóa: không ghi, không xóa; cần sửa thì ghi dòng điều chỉnh vào tháng hiện tại.</p>`:`<p class="small muted">Người giữ quỹ tự xóa được dòng mình ghi trong ngày; dòng cũ hơn nhờ Kế toán hoặc Giám đốc xóa (ghi lý do). Qua ngày 5 tháng sau sổ tháng trước tự khóa.</p>`)
    + (b.cutoff?`<p class="small muted">${pill('Đã chốt sổ '+new Date(b.cutoff).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric'}),'ok')} Các dòng ghi trước mốc chốt đã làm sạch, khóa, không tính vào thu chi tháng; tồn chuyển sang tính tiếp.</p>`:'')
    + ((b.before||[]).length?`<details class="card quy-deleted"><summary><b>Dòng trước mốc chốt sổ (${b.before.length}, chỉ tra cứu)</b></summary>${table([{h:'Ngày',f:r=>fmtDate(r.date)},{h:'Nội dung',f:r=>esc(r.content)},{h:'Thu',f:r=>r.kind==='thu'?qVnd(r.amount):''},{h:'Chi',f:r=>r.kind==='chi'?qVnd(r.amount):''},{h:'Người ghi',f:r=>esc(r.createdByName||'')}],b.before)}</details>`:'')
    + ((b.deleted||[]).length?`<details class="card quy-deleted"><summary><b>Dòng đã xóa (${b.deleted.length})</b></summary>${table([{h:'Ngày',f:r=>fmtDate(r.date)},{h:'Nội dung',f:r=>esc(r.content)+(r.request?`<div class="small muted">${esc(r.request)}</div>`:'')},
      {h:'Thu / chi',r:1,f:r=>(r.kind==='thu'?'+':'−')+qVnd(r.amount)},{h:'Người ghi',f:r=>esc(r.createdByName||'')},{h:'Người xóa',f:r=>esc(r.deletedBy)+`<div class="small muted">${fmtDT(r.deletedAt)}</div>`},{h:'Lý do',f:r=>esc(r.reason||'Xóa trong ngày, ghi nhầm')}], b.deleted, {nopage:true})}</details>`:''); }
  return head+pick+quyHero(sel,pend,debts,d.canAdmin)+`<div class="tabs">${tabs.map(([k,l,n])=>`<button class="${t===k?'on':''}" data-act="tab" data-g="quy" data-id="${k}">${l}${n?` <span class="cnt">${n}</span>`:''}</button>`).join('')}</div>`+body;
};

function quyFund(){ const d=VP.quy[quyKey()]; return d&&d.funds? (d.funds.find(f=>f.id===S.f.quyf)||d.funds[0]) : null; }
async function quyPost(f, body, msg){ await api('POST',`/api/vp/quy/${encodeURIComponent(f.id)}/ghi`, body); quyReset(); VP.reqs={}; toast(msg); render(); }
const quyFields = (extra=[]) => [{key:'date',label:'Ngày',type:'date',req:true},{key:'amount',label:'Số tiền',type:'money',req:true},...extra,
  {key:'content',label:'Nội dung',full:true,req:true,ph:'Ví dụ: Công ty cấp quỹ phòng tháng 12'},{key:'person',label:'Người nộp / người nhận',full:true}];
ACT['quy-thu']=lack=>{ const f=quyFund(); if(!f) return; const d=VP.quy[quyKey()]||{};
  /* Bản 1.10.49: người giữ quỹ (không phải Kế toán, Giám đốc) nhập quỹ qua đề xuất "Nhập quỹ" Giám đốc duyệt */
  if(!d.canAdmin && d.fundCheck){ ACT['vp-req-form']('Nhập quỹ',null,null,{type:'Nhập quỹ', amount:N(lack)>0?N(lack):null, title:'Nhập quỹ '+f.name}); return; }
  openForm({title:'Nhập quỹ: '+f.name, narrow:true, submit:'Ghi thu', value:{date:TODAY}, fields:[...(N(lack)>0?[{key:'info',label:'',type:'html',full:true,html:`<div class="small muted">Cần thêm ${qVnd(lack)} để chi đủ các đề xuất đang chờ.</div>`}]:[]),...quyFields()],
    onSave:v=>quyPost(f,{kind:'thu', date:v.date, amount:v.amount, content:v.content, person:v.person}, 'Đã nhập quỹ '+qVnd(v.amount))}); };
ACT['quy-chi']=()=>{ const f=quyFund(); if(!f) return;
  openForm({title:'Chi quỹ: '+f.name, narrow:true, submit:'Ghi chi', value:{date:TODAY}, fields:quyFields().map(x=>x.key==='content'?{...x,ph:'Ví dụ: Mua mực in cho phòng'}:x),
    onSave:v=>quyPost(f,{kind:'chi', date:v.date, amount:v.amount, content:v.content, person:v.person}, 'Đã chi '+qVnd(v.amount))}); };
ACT['quy-pay']=id=>{ const f=quyFund(), d=VP.quy[quyKey()]; const p=d&&d.pending.find(x=>x.id===id); if(!f||!p) return;
  openForm({title:`Chi ${p.type.toLowerCase()} ${p.code}`, narrow:true, submit:'Chi', value:{date:TODAY, amount:p.amount, content:`Chi ${p.type.toLowerCase()} ${p.code}: ${p.title||p.reason||''}`.trim(), person:p.name},
    fields:[{key:'info',label:'',type:'html',full:true,html:`<div class="small muted">Tồn quỹ ${qVnd(f.balance)}.${p.type!=='Thanh toán'?' Đây là khoản ứng: lương vẫn nhận đủ, người ứng trả lại quỹ sau (Thu hoàn ứng).':''}</div>`},...quyFields()],
    onSave:v=>quyPost(f,{kind:'chi', date:v.date, amount:v.amount, content:v.content, person:v.person, requestId:id}, 'Đã chi '+qVnd(v.amount))}); };
ACT['quy-in']=id=>{ const f=quyFund(), d=VP.quy[quyKey()]; const p=d&&d.pending.find(x=>x.id===id); if(!f||!p) return;
  openForm({title:`Ghi nhập quỹ ${p.code}`, narrow:true, submit:'Ghi thu', value:{date:TODAY, amount:p.amount, content:`Nhập quỹ theo ${p.code}: ${p.title||p.reason||''}`.trim(), person:p.approverName||''},
    fields:[{key:'info',label:'',type:'html',full:true,html:'<div class="small muted">Ghi khi đã nhận tiền. Quỹ tăng ngay, các đề xuất chi gửi được theo số quỹ mới.</div>'},...quyFields()],
    onSave:v=>quyPost(f,{kind:'thu', date:v.date, amount:v.amount, content:v.content, person:v.person, requestId:id}, 'Đã nhập quỹ '+qVnd(v.amount))}); };
ACT['quy-back']=rid=>{ const f=quyFund(), d=VP.quy[quyKey()]; const x=d&&d.debts.find(y=>y.requestId===rid); if(!f||!x) return;
  openForm({title:`Thu hoàn ứng: ${x.name}`, narrow:true, submit:'Ghi thu', value:{date:TODAY, amount:x.left, content:`Hoàn ứng ${x.code}`, person:x.name}, fields:quyFields(),
    onSave:v=>quyPost(f,{kind:'thu', date:v.date, amount:v.amount, content:v.content, person:v.person, requestId:rid}, 'Đã thu hoàn ứng '+qVnd(v.amount))}); };
ACT['quy-del']=async id=>{ const f=quyFund(); const b=f&&VP.quyBook[f.id+'|'+quyKey()]; const r=b&&b.rows&&b.rows.find(x=>x.id===id);
  const go=async reason=>{ await api('DELETE','/api/vp/quy/dong/'+encodeURIComponent(id)+(reason?'?ly-do='+encodeURIComponent(reason):'')); quyReset(); VP.reqs={}; toast('Đã xóa, dòng vẫn xem lại được ở "Dòng đã xóa"'); render(); };
  if(r&&r.needReason){ openForm({title:'Xóa dòng sổ quỹ', narrow:true, submit:'Xóa', value:{}, fields:[{key:'info',type:'html',full:true,html:`<div class="small">${esc(r.content)} · ${(r.kind==='thu'?'+':'−')+qVnd(r.amount)}${r.request?'<div class="small muted">Đề xuất gắn với dòng chi này sẽ trở về Chờ chi.</div>':''}</div>`},{key:'reason',label:'Lý do xóa',type:'textarea',req:true,full:true}],
    onSave:v=>go(v.reason)}); return; }
  if(!await confirmBox('Xóa dòng sổ quỹ ghi nhầm hôm nay?'+(r&&r.request?' Đề xuất gắn với dòng chi này sẽ trở về Chờ chi.':''))) return;
  try{ await go(''); }catch(e){ toast(errText(e),'err'); } };
function quyFundForm(f){ const d=VP.quy[quyKey()]||{};
  openForm({title:f?'Sửa quỹ':'Lập quỹ', narrow:true, value:f? {name:f.name, departmentId:f.departmentId||'', keeperUserId:f.keeperUserId||'', closed:f.closed?'1':''} : {name:'Quỹ công ty'},
    fields:[{key:'name',label:'Tên quỹ',req:true,full:true,ph:'Ví dụ: Quỹ Phòng Dự án - Kỹ thuật'},
      {key:'departmentId',label:'Của phòng',type:'select',full:true,options:()=>[['','Quỹ công ty (mọi phòng)'],...(d.departments||[]).map(x=>[x.id,x.name])],hint:'Quỹ phòng: chi cho đề xuất của người trong phòng; người trong phòng xem được sổ.'},
      {key:'keeperUserId',label:'Người giữ quỹ',type:'select',full:true,options:()=>[['','— Chưa chọn —'],...(d.people||[]).map(x=>[x.id,x.name])],hint:'Người giữ quỹ được nhập quỹ, chi, thu hoàn ứng.'},
      ...(f?[{key:'closed',label:'Đóng quỹ (không ghi thêm)',type:'select',options:[['','Đang dùng'],['1','Đóng quỹ']]}]:[])],
    onSave:async v=>{ const id=f?f.id:'quy-'+Math.random().toString(36).slice(2,12); await api('PUT','/api/vp/quy/'+id,{name:v.name, departmentId:v.departmentId||null, keeperUserId:v.keeperUserId||null, closed:v.closed==='1'}); S.f.quyf=id; quyReset(); toast('Đã lưu quỹ'); render(); }}); }
ACT['quy-ck']=(id,el)=>{ const S2=VP.quySel||(VP.quySel=new Set()); if(el&&el.checked) S2.add(id); else S2.delete(id); render(); };
ACT['quy-all']=(_,el)=>{ const d=VP.quy[quyKey()], f=quyFund(); if(!d||!f) return; const S2=VP.quySel||(VP.quySel=new Set()); const ids=d.pending.filter(p=>p.funds.includes(f.id)).map(p=>p.id);
  if(el&&el.checked) ids.forEach(i=>S2.add(i)); else ids.forEach(i=>S2.delete(i)); render(); };
ACT['quy-pre']=async()=>{ const d=VP.quy[quyKey()], f=quyFund(); if(!d||!f) return; const ps=d.pending.filter(p=>p.funds.includes(f.id)&&VP.quySel.has(p.id)); if(!ps.length) return;
  if(!await confirmBox(`Ghi nhận ${ps.length} khoản (${qVnd(sum(ps,p=>N(p.amount)))}) đã chi trước đây, không trừ quỹ lần nữa? Chỉ chọn khoản đã thực sự đưa tiền.`)) return;
  try{ const r=await api('POST',`/api/vp/quy/${encodeURIComponent(f.id)}/da-chi-truoc`,{ids:ps.map(p=>p.id)}); VP.quySel=new Set(); quyReset(); VP.reqs={}; toast(`Đã ghi ${r.n} khoản đã chi trước`); render(); }catch(e){ toast(errText(e),'err'); } };
ACT['quy-new']=()=>quyFundForm(null);
ACT['quy-edit']=id=>{ const d=VP.quy[quyKey()]; quyFundForm(d.funds.find(f=>f.id===id)); };

/* Đề xuất có tiền: hiện "Đã chi" / "Chờ chi" ở danh sách đề xuất */
function quyReqTag(r){ if(r&&r.status==='Đã duyệt'&&r.type==='Nhập quỹ') return r.paidAt? pill('Đã nhập quỹ','ok') : pill('Chờ ghi nhập quỹ','warn');
  if(!r||r.status!=='Đã duyệt'||!['Tạm ứng','Ứng lương','Thanh toán','Xăng xe'].includes(r.type)) return '';
  if(r.paidAt) return /^(Trả qua lương|Đã trả qua lương)/.test(r.paidByName||'')? pill('Đã trả qua lương','ok') : pill('Đã chi','ok');
  if((r.type==='Xăng xe'&&r.payroll!==false)||(r.type==='Tạm ứng'&&r.payroll===true)) return pill('Trả qua lương','');
  return pill('Chờ chi','warn'); }
