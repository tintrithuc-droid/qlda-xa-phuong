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

function quyCard(f, on){
  const max=Math.max(f.inMonth, f.outMonth, 1);
  return `<button class="card quy-card${on?' on':''}" data-act="quy-sel" data-id="${esc(f.id)}">
    <div class="quy-n">${esc(f.name)}${f.closed?' '+pill('Đã đóng',''):''}</div>
    <div class="quy-b ${f.balance<0?'bad':''}">${qVnd(f.balance)}</div><div class="small muted">Tồn quỹ hiện tại</div>
    <div class="quy-bars"><div><span>Thu tháng</span><i style="width:${Math.round(f.inMonth*100/max)}%" class="in"></i><b>${qVnd(f.inMonth)}</b></div>
      <div><span>Chi tháng</span><i style="width:${Math.round(f.outMonth*100/max)}%" class="out"></i><b>${qVnd(f.outMonth)}</b></div></div>
    <div class="small">${f.keeperName?'Giữ quỹ: '+esc(f.keeperName):'<span class="muted">Chưa có người giữ quỹ</span>'}${f.debt>0?` · <span class="quy-debt">Đang cho ứng ${qVnd(f.debt)}</span>`:''}</div></button>`;
}

VIEWS['quy']=()=>{
  const d=quyData();
  if(d===null) return '<div class="empty">Đang tải…</div>';
  if(d.error) return `<div class="alert bad">${esc(d.error)}</div>`;
  const head=`<div class="head"><div class="grow"><h1>Sổ quỹ</h1></div>${quyMonthNav()}${d.canAdmin?'<button class="btn" data-act="quy-new">+ Lập quỹ</button>':''}</div>`;
  if(!d.funds.length) return head+`<div class="card"><div class="empty">${d.canAdmin?'Chưa có quỹ nào. Bấm "Lập quỹ" để tạo Quỹ công ty hoặc quỹ của phòng.':'Bạn chưa được xem quỹ nào.'}</div></div>`;
  const sel=d.funds.find(f=>f.id===S.f.quyf)||d.funds[0];
  const cards=`<div class="quy-cards">${d.funds.map(f=>quyCard(f, f.id===sel.id)).join('')}</div>`;
  const pend=d.pending.filter(p=>p.funds.includes(sel.id));
  const pendBox=pend.length? `<div class="card"><div class="ch"><h2>Đề xuất đã duyệt chờ chi (${pend.length})</h2></div>
    <div class="quy-pend">${pend.map(p=>`<div class="quy-pi"><span class="quy-t ${p.type==='Thanh toán'?'pay':'adv'}">${esc(p.type)}</span>
      <div class="grow"><b>${esc(p.name||'')}</b> · ${esc(p.title||p.reason||'')}<div class="small muted">${esc(p.code)} · ${esc(p.approverName||'')} duyệt ${fmtDate(p.decidedAt)}</div></div>
      <b class="quy-amt">${qVnd(p.amount)}</b>${sel.canEdit?`<button class="btn sm primary" data-act="quy-pay" data-id="${esc(p.id)}">Chi</button>`:''}</div>`).join('')}</div></div>` : '';
  const debts=d.debts.filter(x=>x.fundId===sel.id);
  const debtBox=debts.length? `<div class="card"><div class="ch"><h2>Đang ứng, chưa trả quỹ</h2></div>
    <div class="quy-pend">${debts.map(x=>`<div class="quy-pi"><span class="av">${esc((x.name||'?').split(' ').slice(-1)[0].slice(0,2).toUpperCase())}</span>
      <div class="grow"><b>${esc(x.name)}</b> · ${esc(x.type)} ${esc(x.code)}<div class="quy-prog"><i style="width:${Math.round(x.repaid*100/x.paid)}%"></i></div><div class="small muted">Đã trả ${qVnd(x.repaid)} / ${qVnd(x.paid)} · ứng ngày ${fmtDate(x.paidDate)}</div></div>
      <b class="quy-amt bad">${qVnd(x.left)}</b>${sel.canEdit?`<button class="btn sm" data-act="quy-back" data-id="${esc(x.requestId)}">Thu hoàn ứng</button>`:''}</div>`).join('')}</div></div>` : '';
  const b=quyBook(sel.id);
  const book = b===null? '<div class="empty">Đang tải sổ…</div>' : b.error? `<div class="alert bad">${esc(b.error)}</div>` :
    `<div class="quy-ob"><span>Tồn đầu tháng <b>${qVnd(b.open)}</b></span><span>Tồn cuối <b>${qVnd(b.close)}</b></span></div>`+
    (b.rows.length? table([{h:'Ngày',f:r=>fmtDate(r.date)},{h:'Nội dung',f:r=>esc(r.content)+(r.request?`<div class="small muted">${esc(r.request)}</div>`:'')},{h:'Người nộp / nhận',f:r=>esc(r.person||'')},
      {h:'Thu',f:r=>r.kind==='thu'?`<b class="quy-in">+${qVnd(r.amount)}</b>`:''},{h:'Chi',f:r=>r.kind==='chi'?`<b class="quy-out">−${qVnd(r.amount)}</b>`:''},{h:'Tồn',f:r=>qVnd(r.balance)},{h:'Người ghi',f:r=>esc(r.createdByName||'')}], b.rows,
      {actions:r=>r.canDelete?`<button class="btn sm ghost danger" data-act="quy-del" data-id="${esc(r.id)}">Xóa</button>`:''}) : '<div class="small muted" style="padding:8px 0">Tháng này chưa có dòng thu, chi nào.</div>');
  return head+cards+(pendBox||debtBox?`<div class="grid g2" style="margin-top:12px">${pendBox}${debtBox}</div>`:'')+`
    <div class="card" style="margin-top:12px"><div class="ch"><h2>${esc(sel.name)}: sổ thu chi</h2>
      ${sel.canEdit?`<div class="toolbar"><button class="btn primary" data-act="quy-thu">+ Nhập quỹ</button><button class="btn" data-act="quy-chi">− Chi khác</button>${d.canAdmin?`<button class="btn ghost" data-act="quy-edit" data-id="${esc(sel.id)}">Sửa quỹ</button>`:''}</div>`:''}</div>${book}</div>`;
};

function quyFund(){ const d=VP.quy[quyKey()]; return d&&d.funds? (d.funds.find(f=>f.id===S.f.quyf)||d.funds[0]) : null; }
async function quyPost(f, body, msg){ await api('POST',`/api/vp/quy/${encodeURIComponent(f.id)}/ghi`, body); quyReset(); VP.reqs={}; toast(msg); render(); }
const quyFields = (extra=[]) => [{key:'date',label:'Ngày',type:'date',req:true},{key:'amount',label:'Số tiền',type:'money',req:true},...extra,
  {key:'content',label:'Nội dung',full:true,req:true,ph:'Ví dụ: Công ty cấp quỹ phòng tháng 12'},{key:'person',label:'Người nộp / người nhận',full:true}];
ACT['quy-thu']=()=>{ const f=quyFund(); if(!f) return;
  openForm({title:'Nhập quỹ: '+f.name, narrow:true, submit:'Ghi thu', value:{date:TODAY}, fields:quyFields(),
    onSave:v=>quyPost(f,{kind:'thu', date:v.date, amount:v.amount, content:v.content, person:v.person}, 'Đã nhập quỹ '+qVnd(v.amount))}); };
ACT['quy-chi']=()=>{ const f=quyFund(); if(!f) return;
  openForm({title:'Chi quỹ: '+f.name, narrow:true, submit:'Ghi chi', value:{date:TODAY}, fields:quyFields().map(x=>x.key==='content'?{...x,ph:'Ví dụ: Mua mực in cho phòng'}:x),
    onSave:v=>quyPost(f,{kind:'chi', date:v.date, amount:v.amount, content:v.content, person:v.person}, 'Đã chi '+qVnd(v.amount))}); };
ACT['quy-pay']=id=>{ const f=quyFund(), d=VP.quy[quyKey()]; const p=d&&d.pending.find(x=>x.id===id); if(!f||!p) return;
  openForm({title:`Chi ${p.type.toLowerCase()} ${p.code}`, narrow:true, submit:'Chi', value:{date:TODAY, amount:p.amount, content:`Chi ${p.type.toLowerCase()} ${p.code}: ${p.title||p.reason||''}`.trim(), person:p.name},
    fields:[{key:'info',label:'',type:'html',full:true,html:`<div class="small muted">Tồn quỹ ${qVnd(f.balance)}.${p.type!=='Thanh toán'?' Đây là khoản ứng: lương vẫn nhận đủ, người ứng trả lại quỹ sau (Thu hoàn ứng).':''}</div>`},...quyFields()],
    onSave:v=>quyPost(f,{kind:'chi', date:v.date, amount:v.amount, content:v.content, person:v.person, requestId:id}, 'Đã chi '+qVnd(v.amount))}); };
ACT['quy-back']=rid=>{ const f=quyFund(), d=VP.quy[quyKey()]; const x=d&&d.debts.find(y=>y.requestId===rid); if(!f||!x) return;
  openForm({title:`Thu hoàn ứng: ${x.name}`, narrow:true, submit:'Ghi thu', value:{date:TODAY, amount:x.left, content:`Hoàn ứng ${x.code}`, person:x.name}, fields:quyFields(),
    onSave:v=>quyPost(f,{kind:'thu', date:v.date, amount:v.amount, content:v.content, person:v.person, requestId:rid}, 'Đã thu hoàn ứng '+qVnd(v.amount))}); };
ACT['quy-del']=async id=>{ if(!await confirmBox('Xóa dòng sổ quỹ này?')) return;
  try{ await api('DELETE','/api/vp/quy/dong/'+encodeURIComponent(id)); quyReset(); toast('Đã xóa'); render(); }catch(e){ toast(errText(e),'err'); } };
function quyFundForm(f){ const d=VP.quy[quyKey()]||{};
  openForm({title:f?'Sửa quỹ':'Lập quỹ', narrow:true, value:f? {name:f.name, departmentId:f.departmentId||'', keeperUserId:f.keeperUserId||'', closed:f.closed?'1':''} : {name:'Quỹ công ty'},
    fields:[{key:'name',label:'Tên quỹ',req:true,full:true,ph:'Ví dụ: Quỹ Phòng Dự án - Kỹ thuật'},
      {key:'departmentId',label:'Của phòng',type:'select',full:true,options:()=>[['','Quỹ công ty (mọi phòng)'],...(d.departments||[]).map(x=>[x.id,x.name])],hint:'Quỹ phòng: chi cho đề xuất của người trong phòng; người trong phòng xem được sổ.'},
      {key:'keeperUserId',label:'Người giữ quỹ',type:'select',full:true,options:()=>[['','— Chưa chọn —'],...(d.people||[]).map(x=>[x.id,x.name])],hint:'Người giữ quỹ được nhập quỹ, chi, thu hoàn ứng.'},
      ...(f?[{key:'closed',label:'Đóng quỹ (không ghi thêm)',type:'select',options:[['','Đang dùng'],['1','Đóng quỹ']]}]:[])],
    onSave:async v=>{ const id=f?f.id:'quy-'+Math.random().toString(36).slice(2,12); await api('PUT','/api/vp/quy/'+id,{name:v.name, departmentId:v.departmentId||null, keeperUserId:v.keeperUserId||null, closed:v.closed==='1'}); S.f.quyf=id; quyReset(); toast('Đã lưu quỹ'); render(); }}); }
ACT['quy-new']=()=>quyFundForm(null);
ACT['quy-edit']=id=>{ const d=VP.quy[quyKey()]; quyFundForm(d.funds.find(f=>f.id===id)); };

/* Đề xuất có tiền: hiện "Đã chi" / "Chờ chi" ở danh sách đề xuất */
function quyReqTag(r){ if(!r||r.status!=='Đã duyệt'||!['Tạm ứng','Ứng lương','Thanh toán'].includes(r.type)) return ''; return r.paidAt? pill('Đã chi','ok') : pill('Chờ chi','warn'); }
