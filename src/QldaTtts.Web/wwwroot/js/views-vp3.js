/* ===== Công việc (bản 1.10.4, 1.10.17): Dự án › Gói thầu › Công việc › việc con, việc tự tạo, phối hợp, gia hạn, báo xong → chờ nghiệm thu (quá 3 ngày làm việc tự Đạt); nhắc việc và KPI tạm tính ===== */
VP.cv={}; VP.cvn={};
const CV_ST=[['open','Đang làm'],['overdue','Quá hạn'],['confirm','Việc tự tạo chờ xác nhận'],['review','Chờ nghiệm thu'],['done','Đã xong'],['all','Tất cả']];
const cvKey = () => { if(S.f._cvp0!==(S.f.cvp||'')){ S.f._cvp0=S.f.cvp||''; S.f.cvk=''; } const k=S.f.cvp&&S.f.cvp!=='-'? S.f.cvk||'' : ''; return [S.f.cvs||'my', S.f.cvt||'open', S.f.cvp||'', S.f.cvm||'', k, S.f.cvy||''].join('|'); };
const cvUrl = () => { const [sc,st,p,m,k,y]=cvKey().split('|'); return `/api/vp/viec?scope=${sc}&status=${st}`+(p?'&project='+encodeURIComponent(p):'')+(m?'&month='+m:'')+(k?'&package='+encodeURIComponent(k):'')+(y?'&type='+encodeURIComponent(y):''); };
const cvData = () => vpFetch(VP.cv, cvKey(), cvUrl());
function cvReset(){ VP.cv={}; VP.cvn={}; VP.kpi={}; VP.pj={}; }
const cvRow = id => { for(const k in VP.cv){ const d=VP.cv[k]; const r=d&&d.rows&&d.rows.find(x=>x.id===id); if(r) return r; } return null; };
const cvStars = q => q? '★'.repeat(q)+'☆'.repeat(5-q) : '';
/* Bản 1.10.18 (anh Trí 26/11/2026): quản lý theo kết quả sản phẩm (bật trong Thiết lập KPI): giao sản phẩm, nộp sản phẩm, nghiệm thu Đạt tốt / Đạt / Chưa đạt */
const cvMode = key => { for(const k in VP.cv){ const d=VP.cv[k]; if(d&&d[key]!=null) return !!d[key]; } return null; };
const cvRM = () => cvMode('resultMode')===true;
const cvTP = () => cvMode('trackProgress')!==false;
const cvQual = q => q==null? '' : cvRM()&&q===5? 'Đạt tốt' : cvRM()&&q===3? 'Đạt' : cvStars(q);
function cvStatus(r){
  if(r.arising && !r.arisingConfirmed && r.status!=='Đã hủy') return pill('Tự tạo, chờ xác nhận','warn');
  if(r.pendingReview) return pill('Chờ nghiệm thu','warn')+`<div class="small muted">${cvRM()?'đã nộp sản phẩm; ':''}quá 3 ngày làm việc tự Đạt</div>`;
  if(r.status==='Hoàn thành' && cvRM() && (r.quality==null||r.quality===5||r.quality===3)) return pill(r.quality===5?'Đạt tốt':'Đạt','ok')+(r.autoAccepted?'<div class="small muted">tự Đạt (không nghiệm thu)</div>':'');
  if(r.status==='Hoàn thành') return pill('Hoàn thành','ok')+(r.quality?` <span class="small" title="Nghiệm thu ${r.quality} sao">${cvStars(r.quality)}</span>`:r.autoAccepted?'<div class="small muted">tự Đạt (không nghiệm thu)</div>':'');
  if(r.status==='Đã hủy') return pill('Đã hủy','bad');
  if(r.overdue) return pill('Quá hạn','bad');
  if(r.dueSoon) return pill('Sắp đến hạn','warn');
  return pill(r.status, r.status==='Đang thực hiện'?'info':'');
}
function cvActs(r, full){
  const b=[];
  if(r.canConfirm) b.push(`<button class="btn sm primary" data-act="cv-confirm" data-id="${esc(r.id)}|1">Xác nhận</button><button class="btn sm ghost" data-act="cv-confirm" data-id="${esc(r.id)}|0">Không nhận</button>`);
  if(r.canUpdate && !r.hasChildren) b.push(`<button class="btn sm ghost" data-act="cv-upd" data-id="${esc(r.id)}">${cvRM()&&!cvTP()?'Trao đổi':'Cập nhật'}</button>`);
  if(full && r.canAskExtend) b.push(`<button class="btn sm ghost" data-act="cv-ext" data-id="${esc(r.id)}">Xin gia hạn</button>`);
  if(r.canCollabDone) b.push(`<button class="btn sm" data-act="cv-cdone" data-id="${esc(r.id)}">Xong phần tôi</button>`);
  if(r.canWork && !r.hasChildren && r.role!=='phoi-hop') b.push(`<button class="btn sm" data-act="cv-done" data-id="${esc(r.id)}">${cvRM()?'Nộp sản phẩm':'Báo xong'}</button>`);
  if(r.canReview) b.push(`<button class="btn sm primary" data-act="cv-review" data-id="${esc(r.id)}">Nghiệm thu</button>`);
  if(full && r.canEdit && r.assigneeUserId && r.status!=='Hoàn thành' && r.status!=='Đã hủy' && VP.st && (!VP.st.me || r.assigneeUserId!==(S.user&&S.user.id))) b.push(`<button class="btn sm ghost" data-act="nh-task" data-id="${esc(r.id)}" title="Gửi tin nhắc người làm">Nhắc</button>`);
  if(!full && r.extendPending) b.push(`<span class="pill warn" title="Có đề nghị gia hạn chờ duyệt">Xin gia hạn</span>`);
  return b.join(' ');
}
function cvRemindHTML(n, full, home){
  if(!n || n.error) return '';
  const it=x=>`<a href="#" data-act="cv-view" data-id="${esc(x.id)}">${esc(x.name)}</a> <span class="muted">(${x.late?'trễ '+x.late+' ngày':'hạn '+fmtDate(x.due)})</span>`;
  const parts=[];
  if(n.overdue.length) parts.push(`<div><b style="color:var(--red)">Quá hạn ${n.overdue.length} việc:</b> ${n.overdue.slice(0,full?20:3).map(it).join(' · ')}${!full&&n.overdue.length>3?' …':''}</div>`);
  if(n.soon.length) parts.push(`<div><b>Sắp đến hạn (${n.remindDays} ngày tới) ${n.soon.length} việc:</b> ${n.soon.slice(0,full?20:3).map(it).join(' · ')}${!full&&n.soon.length>3?' …':''}</div>`);
  if(n.myPending) parts.push(`<div class="small muted">${n.myPending} việc tự tạo của bạn đang chờ xác nhận (chưa tính KPI).</div>`);
  if(n.kpi && n.kpi.estimate && !home) parts.push(`<div class="small muted">KPI tháng này: chưa có điểm công việc nên chưa xếp loại (chuyên cần tạm tính ${fmtN(n.kpi.total,1)}).</div>`);
  else if(n.kpi && !home && n.kpi.grade==='Chưa đủ dữ liệu') parts.push(`<div class="small muted">KPI tháng này: chưa có dữ liệu để tính (không chấm công và chưa có sản phẩm).</div>`);
  else if(n.kpi && !home){ const k=n.kpi, ok=k.total>=k.targetMin;
    parts.push(`<div>KPI tạm tính tháng này: <b>${fmtN(k.total,1)}</b> điểm${k.grade?' ('+esc(k.grade)+')':''}, ${ok?`<span style="color:var(--green,#16a34a)">đạt mức ${esc(k.target)} (từ ${fmtN(k.targetMin)})</span>`:`<span style="color:var(--red)">dưới mức ${esc(k.target)} (cần từ ${fmtN(k.targetMin)})</span>`}${k.missing&&k.missing.length?` <span class="small muted">· chưa có: ${esc(k.missing.join(', '))}</span>`:''}</div>`); }
  const t=n.team;
  if(t && (t.overdue||t.confirm||t.review||(t.lowKpi.length&&!home))) parts.push(`<div style="margin-top:4px;padding-top:4px;border-top:1px dashed var(--line,#ddd)"><b>Việc của phòng, người bạn giao:</b>
    ${t.overdue?`<a href="#" data-act="cv-goto" data-id="dept|overdue">${t.overdue} việc quá hạn</a>${t.byPerson.length?' ('+t.byPerson.slice(0,5).map(p=>esc(p.name)+' '+p.n).join(', ')+')':''}`:''}
    ${t.confirm?` · <a href="#" data-act="cv-goto" data-id="all|confirm">${t.confirm} việc tự tạo chờ xác nhận</a>`:''}
    ${t.review?` · <a href="#" data-act="cv-goto" data-id="all|review">${t.review} việc chờ nghiệm thu</a>`:''}
    ${t.lowKpi.length&&!home?`<div class="small">KPI tạm tính dưới mức ${esc(n.kpi?n.kpi.target:'B')}: ${t.lowKpi.map(p=>esc(p.name)+' '+fmtN(p.total,1)).join(', ')}</div>`:''}</div>`);
  if(!parts.length) return full? `<div class="alert ok" style="margin-bottom:10px">Không có việc quá hạn hay sắp đến hạn.</div>` : '';
  return `<div class="alert ${n.overdue.length||(t&&t.overdue)?'bad':'info'} cv-remind" style="margin-bottom:10px">${parts.join('')}${full?'':' <a class="small" href="#cong-viec">Xem công việc</a>'}</div>`;
}
const cvRemind = () => vpFetch(VP.cvn, TODAY, '/api/vp/viec/nhac');
ACT['cv-goto']=id=>{ const [sc,st]=id.split('|'); S.f.cvs=sc; S.f.cvt=st; goRoute('cong-viec'); };

/* Trang Điểm danh: nhắc việc ngay dưới lời chúc */
const _vpHome3=VIEWS['van-phong'];
VIEWS['van-phong']=()=>{
  const html=_vpHome3(); if(!VP.st) return html;
  const box=cvRemindHTML(cvRemind(), false, true); if(!box) return html;
  const i=html.indexOf('<div class="grid g2 vp-top">'); return i<0? html : html.slice(0,i)+box+html.slice(i);
};

/* Bản 1.10.17 (anh Trí 26/11/2026): cây Dự án (cấp cha) › Gói thầu (cấp con, không bắt buộc) › Công việc › việc con.
   Mỗi dự án, mỗi gói thầu có dòng tổng hợp; thêm việc ngay ở dự án hoặc ở gói thầu; "Việc của tôi" hay "Giao cho người khác" chọn rõ trên biểu mẫu. */
/* Bản 1.10.17 (như e-work): trạng thái riêng từng người phối hợp */
const cvCollab = r => (r.collabStates||[]).map(c=>esc(c.name)+(c.status==='Hoàn thành'?' <span style="color:var(--green,#16a34a)" title="Đã xong phần phối hợp">✓</span>':c.status==='Đang thực hiện'?` <span class="muted">(đang làm${c.progress?' '+c.progress+'%':''})</span>`:' <span class="muted">(chưa làm)</span>')).join(', ');
const cvChips = s => !s? '' : cvRM()? `<span class="cv-sum"><b>${s.accepted!=null?s.accepted:s.done}/${s.total}</b> sản phẩm đã nghiệm thu${s.overdue?` · <span style="color:var(--red)">${s.overdue} quá hạn</span>`:''}${s.review?` · ${s.review} chờ nghiệm thu`:''}</span>` : `<span class="cv-sum"><b>${s.total}</b> việc · ${s.done} xong (${s.pct}%)${s.overdue?` · <span style="color:var(--red)">${s.overdue} quá hạn</span>`:''}${s.review?` · ${s.review} chờ nghiệm thu`:''}</span>`;
const CV_COLORS=['#2563eb','#16a34a','#d97706','#9333ea','#0891b2','#db2777'];
/* tên việc con: bỏ phần lặp tên việc chính, "Mốc N" thành nhãn màu */
function cvChildName(r){
  let n=String(r.name||''); const pn=String(r._pname||'');
  if(pn && n.toLowerCase().startsWith(pn.toLowerCase())){ const rest=n.slice(pn.length).replace(/^[\s\-–—:.,]+/,''); if(rest) n=rest; }
  const m=/^(Mốc\s*\d+)\s*[:.\-–—]?\s*(.*)$/i.exec(n);
  if(m) return `<span class="pill" style="background:${r._col};color:#fff;border-color:${r._col};font-weight:600">${esc(m[1])}</span> <b style="font-weight:600">${esc(m[2]||'')}</b>`;
  return `<b style="font-weight:600">${esc(n)}</b>`;
}
function cvTask(r, lvl){
  const pad=12+lvl*22, col=r._col;
  const trSt=col? (r._par? `background:${col}14` : `background:${col}0a`) : '';
  const tdSt=col? `;box-shadow:inset ${r._par?5:4}px 0 0 ${col}` : '';
  return `<tr class="click${r._par?' cv-par':''}${r._child&&col?' cv-kid':''}" data-act="cv-view" data-id="${esc(r.id)}"${trSt?` style="${trSt}"`:''}><td data-label="Công việc" style="padding-left:${pad}px${tdSt}">${r.parentId&&lvl>0&&r._child?`<span style="color:${col||'inherit'}" class="${col?'':'muted'}">↳ </span>`:''}${r._child&&col? cvChildName(r) : `<b style="font-weight:${r._par?700:600}">${esc(r.name)}</b>`}${r.taskType?` <span class="small muted">· ${esc(r.taskType)}</span>`:''}${r.role==='phoi-hop'?' <span class="pill">Phối hợp</span>':r.role==='theo-doi'?' <span class="pill">Theo dõi</span>':''}${r.hasChildren?(cvRM()?' <span class="pill info" title="Đã chia sản phẩm thành phần: KPI tính theo từng sản phẩm thành phần">Có sản phẩm thành phần</span>':' <span class="pill info" title="Đã chia việc con: KPI tính theo việc con">Có việc con</span>'):''}${r.parentName&&!r._child?`<div class="small muted">thuộc: ${esc(r.parentName)}</div>`:''}</td>
    <td data-label="Người làm">${esc(r.assignee||'—')}${(r.collabStates||[]).length?`<div class="small muted">Phối hợp: ${cvCollab(r)}</div>`:''}</td>
    ${cvRM()? `<td data-label="Sản phẩm bàn giao">${r.deliverable?esc(r.deliverable):'<span class="small muted">chưa ghi</span>'}${r.level&&r.level!=='Bình thường'?` <span class="pill warn">${esc(r.level)}</span>`:''}</td>` : `<td data-label="Mức độ">${esc(r.level||'')}</td>`}
    <td data-label="Hạn"><span class="num" style="${r.overdue?'color:var(--red);font-weight:600':''}">${fmtDate(r.due)}</span>${r.extendCount?`<div class="small muted" title="Hạn ban đầu ${fmtDate(r.originalDue)}">gia hạn ${r.extendCount} lần</div>`:''}${r.doneDate?`<div class="small muted">xong ${fmtDate(r.doneDate)}</div>`:''}</td>
    <td data-label="Trạng thái">${cvStatus(r)}${cvTP()&&r.status!=='Hoàn thành'&&r.status!=='Đã hủy'&&r.progress?`<div>${cvBar(r.progress)}</div>`:''}${r.reopenCount?`<div class="small muted">${cvRM()?'trả lại sửa':'mở lại'} ${r.reopenCount} lần</div>`:''}</td>
    <td class="acts">${cvActs(r)}</td></tr>`;
}
/* rows: các việc đã lọc; summary: tổng hợp của máy chủ; o.packages: gói thầu cần hiện cả khi chưa có việc (tab dự án); o.add: có nút thêm việc */
function cvTree(rows, summary, o={}){
  const sumOf=(pid,kid)=>{ const p=(summary||[]).find(x=>(x.projectId||'')===(pid||'')); if(!p) return null; if(kid===undefined) return p.sum; const k=p.packages.find(x=>(x.packageId||'')===(kid||'')); return k&&k.sum; };
  const byProj=new Map(); rows.forEach(r=>{ const k=r.projectId||''; if(!byProj.has(k)) byProj.set(k,[]); byProj.get(k).push(r); });
  (o.projects||[]).forEach(p=>{ if(!byProj.has(p.id)) byProj.set(p.id,[]); });
  const keys=[...byProj.keys()].sort((a,b)=>a===''?1:b===''?-1:String((byProj.get(a)[0]||{}).projectName||(o.projects||[]).find(p=>p.id===a)?.name||'').localeCompare(String((byProj.get(b)[0]||{}).projectName||(o.projects||[]).find(p=>p.id===b)?.name||''),'vi'));
  const addBtn=(pid,kid)=> o.add? `<button class="btn sm ghost" data-act="cv-add" data-id="${esc((pid||'-')+'|'+(kid||''))}">+ Thêm việc</button>` : '';
  const list=xs=>{ /* việc cha rồi đến việc con ngay dưới */
    const ids=new Set(xs.map(x=>x.id)), out=[];
    /* 1.10.37 (chị Quyên 03/12): việc con xếp theo số mốc (Mốc 1, 2, 3), rồi theo hạn; mỗi việc chính có một màu, việc con mang vạch cùng màu */
    const mocN=x=>{ const m=/Mốc\s*(\d+)/i.exec(x.name||''); return m? +m[1] : 999; };
    const kids=id=>xs.filter(x=>x.parentId===id).sort((a,b)=>mocN(a)-mocN(b)||String(a.due||'').localeCompare(String(b.due||''))||String(a.name).localeCompare(String(b.name),'vi'));
    let ci=0;
    const walk=(x,l,col,pn)=>{ const has=kids(x.id).length; const c=col||(has?CV_COLORS[ci++%CV_COLORS.length]:null);
      out.push([{...x,_col:c,_pname:pn,_par:has&&!col},l]); kids(x.id).forEach(k=>walk({...k,_child:true}, l+1, c, x.name)); };
    xs.filter(x=>!x.parentId||!ids.has(x.parentId)).forEach(x=>walk(x,0)); return out; };
  let body='';
  for(const pid of keys){
    const xs=byProj.get(pid); const pname=pid? ((xs[0]||{}).projectName || ((o.projects||[]).find(p=>p.id===pid)||{}).name || '') : 'Việc nội bộ (không thuộc dự án)';
    if(!o.hideProject) body+=`<tr class="grp cv-p"><td colspan="6"><div class="cv-h"><span><span class="cv-lv">${pid?'Dự án':'Nội bộ'}</span> ${esc(pname)}</span>${cvChips(sumOf(pid))}<span style="flex:1"></span>${pid?addBtn(pid,''):addBtn('','')}</div></td></tr>`;
    const pk=new Map(); xs.forEach(r=>{ const k=r.packageId||''; if(!pk.has(k)) pk.set(k,[]); pk.get(k).push(r); });
    if(pid) (o.packages||[]).filter(k=>k.projectId===pid).forEach(k=>{ if(!pk.has(k.id)) pk.set(k.id,[]); });
    const named=[...pk.keys()].filter(k=>k).sort((a,b)=>String(cvPkgName(a,pk,o)).localeCompare(String(cvPkgName(b,pk,o)),'vi'));
    const common=pk.get('')||[];
    if(pid && named.length){
      if(common.length || o.packages) body+=`<tr class="grp cv-k"><td colspan="6"><div class="cv-h" style="padding-left:18px"><span><span class="cv-lv">Việc chung</span> của dự án (không thuộc gói thầu)</span>${cvChips(sumOf(pid,''))}<span style="flex:1"></span>${o.hideProject?addBtn(pid,''):''}</div></td></tr>`;
      list(common).forEach(([r,l])=>body+=cvTask(r,l+1));
      for(const k of named){ body+=`<tr class="grp cv-k"><td colspan="6"><div class="cv-h" style="padding-left:18px"><span><span class="cv-lv">Gói thầu</span> ${esc(cvPkgName(k,pk,o))}</span>${cvChips(sumOf(pid,k))}<span style="flex:1"></span>${addBtn(pid,k)}</div></td></tr>`;
        const ks=pk.get(k); if(!ks.length) body+=`<tr><td colspan="6" class="small muted" style="padding-left:46px">Chưa có việc.</td></tr>`; list(ks).forEach(([r,l])=>body+=cvTask(r,l+1)); }
    } else { if(!xs.length) body+=`<tr><td colspan="6" class="small muted" style="padding-left:24px">Chưa có việc.</td></tr>`; list(xs).forEach(([r,l])=>body+=cvTask(r,pid?l+1:l+1)); }
  }
  if(!body) return emptyBox(o.empty||'Không có công việc.');
  return `<div class="tw rt cv-tree"><table><thead><tr><th>Công việc</th><th>Người làm</th><th>${cvRM()?'Sản phẩm bàn giao':'Mức độ'}</th><th>Hạn</th><th>Trạng thái</th><th></th></tr></thead><tbody>${body}</tbody></table></div>`;
}
function cvPkgName(k, pk, o){ const r=(pk.get(k)||[])[0]; return r&&r.packageName || ((o.packages||[]).find(x=>x.id===k)||{}).name || 'Gói thầu'; }

VIEWS['cong-viec']=()=>{
  if(!VP.st){ vpLoad(); return `<div class="head"><div class="grow"><h1>Công việc</h1></div></div>`+vpWait(); }
  const d=cvData(), sc=S.f.cvs||'my', st=S.f.cvt||'open', q=fold(S.f.cvq||'');
  const pm=d&&d.perms||{}, canGive=pm.boss || (pm.managed||[]).length>0;
  const cn=d&&d.counts||{}, cnt=n=>n?` <span class="cnt">${n}</span>`:'';
  const tabs=[['my','Việc của tôi'+cnt(cn.my)],['duoc','Được giao'+cnt(cn.duoc)],['giao','Tôi giao'+cnt(cn.giao)]].concat(canGive?[['dept','Phòng tôi phụ trách']]:[]).concat(pm.seeAll?[['all','Tất cả']]:[]);
  let body;
  if(d===null) body='<div class="empty">Đang tải…</div>';
  else if(d.error) body=emptyBox(esc(d.error));
  else {
    const rows=d.rows.filter(r=>!q || fold(r.name+' '+(r.assignee||'')+' '+(r.parentName||'')+' '+(r.projectName||'')+' '+(r.packageName||'')).includes(q));
    body=cvTree(rows, d.summary, {add:true, empty: st==='open'&&sc==='my'? 'Không có việc đang làm.' : 'Không có công việc.'});
    if(d.total>=1000) body=`<p class="small muted">Hiện 1.000 việc đầu; lọc theo dự án hoặc tháng để xem thêm.</p>`+body;
  }
  const pkOpts=((d&&d.packages)||[]).filter(k=>!S.f.cvp||k.projectId===S.f.cvp);
  const nMore=['cvp','cvk','cvy','cvm'].filter(k=>S.f[k]).length;
  return `<div class="head"><div class="grow"><h1>Công việc</h1></div>
    <div class="toolbar"><button class="btn primary" data-act="cv-add" data-id="|">+ Thêm việc</button></div></div>
  ${cvRemindHTML(cvRemind(), true)}
  <div class="tabs">${tabs.map(([k,l])=>`<button class="${sc===k?'on':''}" data-act="cv-tab" data-id="${k}">${l}</button>`).join('')}</div>
  <p class="small muted" style="margin:6px 0 0">${{my:'Việc tôi tự tạo và tự làm.',duoc:'Việc người khác giao cho tôi: làm chính, phối hợp hoặc theo dõi.',giao:cvRM()?'Việc tôi giao cho người khác: sản phẩm chờ nghiệm thu ở đầu, duyệt gia hạn.':'Việc tôi giao cho người khác: theo dõi tiến độ, duyệt gia hạn, nghiệm thu.',dept:'Việc của người trong phòng tôi phụ trách.',all:'Mọi việc trong phạm vi được xem.'}[sc]||''}</p>
  <div class="toolbar cv-fbar ${S.f.cvmore?'more':''}" style="margin:8px 0 10px"><input type="search" class="cv-q" data-f="cvq" value="${esc(S.f.cvq||'')}" placeholder="Tìm việc, người làm…" aria-label="Tìm"><select data-f="cvt" aria-label="Trạng thái">${opts(CV_ST, st)}</select>
    <button class="btn sm cv-morebtn" data-act="cv-more">${S.f.cvmore?'Ẩn bộ lọc':'Lọc thêm'}${nMore?` (${nMore})`:''}</button>
    <span class="cv-x"><select data-f="cvp" aria-label="Dự án">${opts([['-','Việc nội bộ (không thuộc dự án)']].concat(((d&&d.projects)||[]).map(p=>[p.id,p.name])), S.f.cvp||'', 'Tất cả dự án')}</select></span>
    ${S.f.cvp&&S.f.cvp!=='-'&&pkOpts.length?`<span class="cv-x"><select data-f="cvk" aria-label="Gói thầu">${opts([['-','Việc chung của dự án']].concat(pkOpts.map(k=>[k.id,k.name])), S.f.cvk||'', 'Mọi gói thầu')}</select></span>`:''}
    ${((d&&d.types)||[]).length?`<span class="cv-x"><select data-f="cvy" aria-label="Loại công việc">${opts([['-','Chưa phân loại']].concat(d.types), S.f.cvy||'', 'Mọi loại việc')}</select></span>`:''}
    <span class="cv-x cv-m">${monthSel('cvm', S.f.cvm||'', 'Mọi tháng', 'Tháng (theo hạn hoặc ngày xong)')}</span>
    <span style="flex:1"></span><button class="btn sm ghost cv-x" data-act="cv-xlsx">Xuất Excel</button></div>${body}`;
};
ACT['cv-tab']=k=>{ S.f.cvs=k; render(); };
ACT['cv-more']=()=>{ S.f.cvmore=!S.f.cvmore; render(); };
/* Bản 1.10.18: ô ít dùng (more:true) ẩn sau nút "Thêm chi tiết" của biểu mẫu */
ACT['form-more']=(x,el)=>{ const f=el&&el.closest('form'); if(f){ f.classList.add('show-more'); el.closest('.fld').remove(); } };
ACT['cv-add']=x=>{ const [p,k]=String(x||'|').split('|'); ACT['cv-new'](null,null,null,null,{projectId:p||'', packageId:k||''}); };

function cvAssignees(d){
  const pm=d.perms||{}; const me=VP.st.me;
  const list=VP.emps.filter(e=>e.userId && vpWorking(e) && (!me||e.userId!==me.userId) && (pm.boss || (pm.assignable||[]).includes(e.userId)));
  return list.map(e=>[e.userId, e.name]);
}
ACT['cv-new']=async (mode, el, ev, base, preset)=>{
  const d=VP.cv[cvKey()] || await api('GET','/api/vp/viec?scope=my&status=open');
  const me=VP.st.me, r=base||null, pre=preset||{};
  const others=cvAssignees(d), canGive=others.length>0, hasMe=!!(me&&me.userId);
  // Tài khoản quản trị chưa gắn hồ sơ nhân sự vẫn giao việc được, chỉ không có "Việc của tôi"
  if(!r && !hasMe && !canGive) return toast('Tài khoản chưa gắn hồ sơ nhân sự.','err');
  const projOpts=[['-','Việc nội bộ (không thuộc dự án)']].concat((d.projects||[]).map(p=>[p.id,p.name]));
  const pkFor=pid=> !pid||pid==='-'? [['','— (việc nội bộ không có gói thầu)']] : [['','Việc chung của dự án (không chọn gói thầu)']].concat((d.packages||[]).filter(k=>k.projectId===pid).map(k=>[k.id,k.name]));
  const parFor=pid=> d.parents.filter(p=>(!r||p.id!==r.id) && (p.projectId||'-')===(pid||'-')).map(p=>[p.id,(p.packageName?p.packageName+' › ':'')+p.name]);
  const rm=!!d.resultMode, emps=VP.emps.filter(e=>e.userId&&vpWorking(e)).map(e=>[e.userId,e.name]);
  const F={
    projectId:{key:'projectId',label:'Dự án (cấp cha)',type:'select',options:projOpts,req:true},
    packageId:{key:'packageId',label:'Gói thầu (cấp con)',type:'select',options:pkFor,dep:'projectId',req:true,allowEmpty:true,hint:'Dự án chưa có gói thầu hoặc việc chung của dự án thì để "Việc chung của dự án".'},
    name:{key:'name',label:rm?'Tên việc':'Tên công việc',req:true,full:true},
    deliverable:{key:'deliverable',label:'Sản phẩm bàn giao',req:rm&&!(r&&!r.deliverable),full:true,ph:'Ví dụ: Máy chủ đã cài Kaspersky, Windows đã kích hoạt  ·  Báo cáo KTKT được phê duyệt',hint:'Kết quả kiểm tra được khi xong. Không bắt buộc phải có biên bản: việc kỹ thuật ghi trạng thái đạt được là đủ.'},
    criteria:{key:'criteria',label:'Tiêu chí đạt (không bắt buộc)',type:'textarea',rows:2,keepLines:true,ph:'Ví dụ: đủ chức năng theo hợp đồng; khách hàng ký, đóng dấu'},
    who:{key:'who',label:'Ai làm',type:'select',req:true,options:[hasMe&&['me','Việc của tôi (tôi tự làm)'], canGive&&['give','Giao cho người khác']].filter(Boolean)},
    assigneeUserId:{key:'assigneeUserId',label:'Người thực hiện',type:'select',dep:'who',options:w=>w==='give'? others : [['', (me&&me.name)||'Tôi']]},
    parentId:{key:'parentId',label:rm?'Là sản phẩm thành phần của (không bắt buộc)':'Là việc con của (không bắt buộc)',type:'select',options:parFor,dep:'projectId',full:true,hint:rm?'Chỉ chia khi phần này có sản phẩm riêng, người làm riêng.':'Việc con theo dự án, gói thầu của việc cha.'},
    level:{key:'level',label:'Mức độ',type:'select',options:d.levels||['Bình thường','Quan trọng','Khẩn cấp'],req:true},
    taskType:{key:'taskType',label:'Loại công việc',suggest:d.types||[],ph:'Chọn hoặc gõ loại mới'},
    startDate:{key:'startDate',label:'Ngày bắt đầu',type:'date'}, due:{key:'due',label:rm?'Hạn bàn giao':'Hạn hoàn thành',type:'date',req:true},
    collaborators:{key:'collaborators',label:'Người phối hợp',type:'checks',options:emps},
    watchers:{key:'watchers',label:'Người theo dõi (xem, nhận nhắc, không tính KPI)',type:'checks',options:emps},
    scale:{key:'scale',label:'Quy mô sản phẩm',type:'select',options:[['1','Nhỏ (hệ số 1)'],['2','Vừa (hệ số 2)'],['4','Lớn (hệ số 4)']],hint:'Xác định một lần lúc giao, dùng để tính KPI.'},
    approval:{key:'approval',label:'Sản phẩm cần cơ quan phê duyệt',type:'select',options:[['0','Không: một mốc, nghiệm thu là xong'],['1','Có: tự chia 3 mốc Dự thảo 40% / Trình thẩm định 30% / Được phê duyệt 30%']],full:true,hint:'Chọn "Có" thì phần mềm tự tạo 3 mốc, tự đặt hạn từng mốc; mỗi mốc tính KPI vào tháng của mốc.'},
    note:{key:'note',label:rm?'Ghi chú':'Nội dung, yêu cầu, sản phẩm cần có',type:'textarea',keepLines:true}};
  /* Bản 1.10.18 (theo kết quả): các ô chính trước; ô ít dùng thu vào "Thêm chi tiết" */
  const fields= rm
    ? [F.projectId,F.packageId,F.name,F.deliverable,F.criteria,F.who,F.assigneeUserId,F.startDate,F.due,F.level,F.scale,...(r?[]:[F.approval]),
       {key:'_more',type:'html',full:true,html:'<div class="fld full"><a href="#" data-act="form-more">+ Thêm chi tiết (phối hợp, theo dõi, sản phẩm thành phần, loại công việc, ghi chú)</a></div>'},
       ...[F.parentId,F.taskType,F.collaborators,F.watchers,F.note].map(f=>({...f,more:true}))]
    : [F.projectId,F.packageId,F.name,F.who,F.assigneeUserId,F.parentId,F.level,F.taskType,F.startDate,F.due,F.collaborators,F.watchers,F.note];
  if(!r) fields.push({key:'files',label:'Tệp đính kèm (văn bản giao việc, tài liệu)',type:'files',multiple:true,more:rm});
  if(r && r.canEdit && d.perms && d.perms.boss) fields.push({key:'correct',label:'Đổi hạn',type:'select',options:[['0','Gia hạn (đếm số lần gia hạn)'],['1','Sửa nhầm hạn (không tính gia hạn)']]});
  const mine=r? r.assigneeUserId===(me&&me.userId) : true;
  const value=r? {projectId:r.projectId||'-', packageId:r.packageId||'', name:r.name, who:mine?'me':'give', assigneeUserId:mine?'':r.assigneeUserId, parentId:r.parentId||'', level:r.level||'', taskType:r.taskType||'', deliverable:r.deliverable||'', criteria:r.criteria||'', scale:String(r.scale||1), startDate:r.startDate||'', due:r.due||'', collaborators:r.collaborators, watchers:r.watchers||[], note:r.note||'', correct:'0'}
    : {projectId:pre.projectId||'-', packageId:pre.packageId||'', who:(mode==='give'&&canGive)||!hasMe?'give':'me', level:(d.levels||[])[0]||'', scale:'1', approval:'0', startDate:TODAY, collaborators:[], watchers:[]};
  openForm({title:r?'Sửa công việc':'Thêm việc', value, fields,
    onSave:async v=>{ const pid=v.projectId==='-'?'':v.projectId;
      if(v.who==='give' && !v.assigneeUserId) throw new Error('Chọn người thực hiện.');
      const body={name:v.name, parentId:v.parentId||'', projectId:v.parentId?null:pid, packageId:v.parentId?null:(v.packageId||''), assigneeUserId:v.who==='give'?v.assigneeUserId:(me&&me.userId), level:v.level, startDate:v.startDate||null, due:v.due, taskType:v.taskType||'', deliverable:v.deliverable||'', criteria:v.criteria||'', collaborators:v.collaborators||[], watchers:v.watchers||[], note:v.note||'', correct:v.correct==='1', scale:v.parentId?null:(+v.scale||1), approval:!r&&!v.parentId&&v.approval==='1'};
      const res= r? await api('PUT','/api/vp/viec/'+encodeURIComponent(r.id), body) : await api('POST','/api/vp/viec', body);
      if(!r && v.files && v.files.length) await cvUpload(res.id, v.files, null, 'Văn bản giao việc');
      cvReset(); if(!r && res.arising) setTimeout(()=>toast('Đã tạo việc của bạn: trưởng phòng hoặc Ban giám đốc xác nhận thì việc được tính KPI'),400); return {id:res.id||r.id}; }});
};
ACT['cv-edit']=id=>{ const r=cvRow(id)||(VP.pj&&VP.pj.rows||[]).find(x=>x.id===id); if(r) ACT['cv-new'](null, null, null, r); };
async function cvPost(id, path, body, msg){ await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/${path}`, body); cvReset(); render(); if(msg) toast(msg); }
ACT['cv-start']=id=>cvPost(id,'trang-thai',{status:'Đang thực hiện'},'Đã chuyển sang đang thực hiện').catch(ex=>toast(errText(ex),'err'));
ACT['cv-done']=id=>{ const r=cvRow(id)||VP.cvd&&VP.cvd.row; if(!r) return;
  const left=(r.collabStates||[]).filter(c=>c.status!=='Hoàn thành').map(c=>c.name);
  if(cvRM()) return openForm({title:'Nộp sản phẩm: '+r.name, narrow:true, submit:'Nộp sản phẩm', value:{doneDate:TODAY},
    fields:[{key:'_p',type:'html',full:true,html:`<div class="fld full"><label>Sản phẩm cần bàn giao</label><div>${r.deliverable?esc(r.deliverable):'<span class="muted">chưa ghi</span>'}</div>${r.criteria?`<div class="small muted" style="white-space:pre-wrap">Tiêu chí đạt: ${esc(r.criteria)}</div>`:''}</div>`},
      ...(left.length?[{key:'_i',type:'html',html:`<div class="fld full small" style="color:var(--amber,#b45309)">Người phối hợp chưa báo xong phần mình: ${esc(left.join(', '))}. Vẫn nộp được; nhật ký sẽ ghi lại.</div>`}]:[]),
      {key:'files',label:'Tệp sản phẩm',type:'files',multiple:true},{key:'link',label:'Hoặc ghi kết quả, nơi kiểm tra',full:true,ph:'Ví dụ: Đã cài Kaspersky, kích hoạt Windows trên máy chủ 10.0.0.5  ·  https://…',hint:'Việc không có biên bản: ghi kết quả và nơi kiểm tra (có thể kèm ảnh chụp màn hình). Chỉ cần một trong ba: tệp, đường dẫn, hoặc kết quả.'},
      {key:'result',label:'Ghi chú cho người nghiệm thu',type:'textarea',rows:2,keepLines:true},{key:'doneDate',label:'Ngày nộp',type:'date',req:true}],
    onSave:async v=>{ const fs=[...(v.files||[])];
      if(!fs.length && !String(v.link||'').trim()) throw new Error('Đính kèm tệp, ảnh chụp, hoặc ghi kết quả và nơi kiểm tra.');
      const res=[fs.length?'Tệp: '+fs.map(f=>f.name).join(', '):'', String(v.link||'').trim(), String(v.result||'').trim()].filter(Boolean).join('\n');
      await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/trang-thai`,{status:'Hoàn thành', doneDate:v.doneDate, result:res}); await cvUpload(id, fs, null, 'Sản phẩm');
      setTimeout(()=>cvAfter(id, r.role==='tu-lam'?'Đã nộp sản phẩm':'Đã nộp sản phẩm: chờ người giao nghiệm thu'),50); return {id}; }});
  openForm({title:'Báo xong: '+r.name, narrow:true, submit:'Báo xong', value:{doneDate:TODAY},
    fields:[...(left.length?[{key:'_i',type:'html',html:`<div class="fld full small" style="color:var(--amber,#b45309)">Người phối hợp chưa báo xong phần mình: ${esc(left.join(', '))}. Vẫn báo xong được; nhật ký sẽ ghi lại.</div>`}]:[]),{key:'doneDate',label:'Ngày hoàn thành',type:'date',req:true,full:true},{key:'result',label:'Kết quả, sản phẩm',type:'textarea',keepLines:true},{key:'files',label:'Tệp kết quả (nếu có)',type:'files',multiple:true}],
    onSave:async v=>{ await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/trang-thai`,{status:'Hoàn thành', doneDate:v.doneDate, result:v.result||''}); await cvUpload(id, v.files, null, 'Kết quả'); setTimeout(()=>cvAfter(id, r.role==='tu-lam'?'Đã báo xong':'Đã báo xong: chờ người giao nghiệm thu'),50); return {id}; }}); };
ACT['cv-cdone']=id=>{ const r=cvRow(id)||VP.cvd&&VP.cvd.row; if(!r) return;
  openForm({title:'Xong phần phối hợp: '+r.name, narrow:true, submit:'Báo xong phần tôi', value:{},
    fields:[{key:'_i',type:'html',html:`<div class="fld full small">Người làm chính ${esc(r.assignee||'')} thấy bạn đã xong phần mình. Việc vẫn do người làm chính báo xong.</div>`},{key:'result',label:'Đã làm được gì',type:'textarea',keepLines:true,full:true},{key:'files',label:'Tệp kèm (nếu có)',type:'files',multiple:true}],
    onSave:async v=>{ const res=await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/phoi-hop-xong`,{result:v.result||''}); await cvUpload(id, v.files, res.logId, 'Phối hợp'); setTimeout(()=>cvAfter(id,'Đã báo xong phần phối hợp'),50); return {id}; }}); };
ACT['cv-review']=id=>{ const r=cvRow(id)||VP.cvd&&VP.cvd.row; if(!r) return;
  if(cvRM()) return openForm({title:'Nghiệm thu: '+r.name, narrow:true, submit:'Xác nhận', value:{kind:'5', newDue:''},
    fields:[{key:'_i',type:'html',full:true,html:`<div class="fld full"><label>Sản phẩm</label><div>${r.deliverable?esc(r.deliverable):'<span class="muted">chưa ghi</span>'}</div>${r.criteria?`<div class="small muted" style="white-space:pre-wrap">Tiêu chí đạt: ${esc(r.criteria)}</div>`:''}<div class="small muted">${esc(r.assignee||'')} nộp ${fmtDate(r.doneDate)} (hạn ${fmtDate(r.due)}). Tệp, đường dẫn xem trong nhật ký của việc.</div></div>`},
      {key:'kind',label:'Kết quả nghiệm thu',type:'select',req:true,full:true,options:[['5','Đạt tốt: đúng tiêu chí, không cần sửa'],['3','Đạt: dùng được, còn điểm nhỏ'],['reopen','Chưa đạt: trả lại sửa']]},
      {key:'newDue',label:'Hạn sửa (khi chưa đạt)',type:'date'},{key:'note',label:'Nhận xét (chưa đạt thì ghi rõ cần sửa gì)',type:'textarea',keepLines:true}],
    onSave:async v=>{ if(v.kind==='reopen' && !String(v.note||'').trim()) throw new Error('Chưa đạt: ghi rõ cần sửa gì.');
      await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/nghiem-thu`, v.kind==='reopen'? {reopen:true, newDue:v.newDue||null, note:v.note||''} : {quality:+v.kind, note:v.note||''}); setTimeout(()=>cvAfter(id, v.kind==='reopen'?'Đã trả lại sửa':'Đã nghiệm thu'),50); return {id}; }});
  openForm({title:'Nghiệm thu: '+r.name, narrow:true, value:{kind:'5', newDue:''},
    fields:[{key:'_i',type:'html',html:`<div class="fld full small">${esc(r.assignee||'')} báo xong ${fmtDate(r.doneDate)} (hạn ${fmtDate(r.due)}).</div>`},
      {key:'kind',label:'Kết quả nghiệm thu',type:'select',req:true,full:true,options:[['5','5 sao: xuất sắc'],['4','4 sao: tốt'],['3','3 sao: đạt'],['2','2 sao: cần sửa nhỏ'],['1','1 sao: chưa đạt'],['reopen','Mở lại: yêu cầu làm lại']]},
      {key:'newDue',label:'Hạn mới khi mở lại (không tính gia hạn)',type:'date'},{key:'note',label:'Nhận xét',type:'textarea',keepLines:true}],
    onSave:async v=>{ await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/nghiem-thu`, v.kind==='reopen'? {reopen:true, newDue:v.newDue||null, note:v.note||''} : {quality:+v.kind, note:v.note||''}); setTimeout(()=>cvAfter(id),50); return {id}; }}); };
ACT['cv-confirm']=async x=>{ const [id,a]=x.split('|');
  if(a==='0' && !await confirmBox('Không xác nhận việc tự tạo này? Việc chuyển sang Đã hủy, không tính KPI.','Không xác nhận')) return;
  await cvPost(id,'xac-nhan',{accept:a==='1'}, a==='1'?'Đã xác nhận việc':'Đã ghi không xác nhận').catch(ex=>toast(errText(ex),'err')); };
ACT['cv-del']=async id=>{ if(!await confirmBox('Xóa công việc này?')) return; await api('DELETE','/api/vp/viec/'+encodeURIComponent(id)); closeModal(); cvReset(); render(); toast('Đã xóa'); };
/* Chi tiết việc (bản 1.10.17): thông tin, việc con, tệp, nhật ký (giao, cập nhật tiến độ, gia hạn, báo xong, nghiệm thu, mở lại) và các nút xử lý */
const CV_LOG={giao:'Giao việc','cap-nhat':'Cập nhật tiến độ','xin-gia-han':'Xin gia hạn','gia-han':'Gia hạn','bao-xong':'Báo xong','nghiem-thu':'Nghiệm thu','mo-lai':'Mở lại','xac-nhan':'Xác nhận việc','huy':'Không xác nhận','phoi-hop-xong':'Xong phần phối hợp'};
const CV_LOG_RM={'cap-nhat':'Trao đổi','bao-xong':'Nộp sản phẩm','mo-lai':'Chưa đạt, trả lại sửa'};
const cvBar = p => `<span class="cv-bar" title="Tiến độ ${p||0}%"><i style="width:${Math.max(0,Math.min(100,p||0))}%"></i></span><span class="small muted">${p||0}%</span>`;
async function cvUpload(id, files, ref, kind){ for(const f of files||[]){ const fd=new FormData(); fd.append('file',f); if(ref) fd.append('ref',ref); if(kind) fd.append('kind',kind); await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/tep`, fd); } }
ACT['cv-view']=async (id,el,ev)=>{ if(ev&&ev.preventDefault) ev.preventDefault(); if(ev&&ev.target&&ev.target.closest&&ev.target.closest('button')) return;
  let d; try{ d=await api('GET','/api/vp/viec/'+encodeURIComponent(id)); }catch(ex){ return toast(errText(ex),'err'); }
  const r=d.row; VP.cvd=d; VP.cv['_d|'+r.id]={rows:[r], resultMode:d.resultMode, trackProgress:d.trackProgress};
  const li=(k,v)=>v?`<div class="fld"><label>${k}</label><div>${v}</div></div>`:'';
  const fileRow=f=>`<div class="cv-file"><a href="/api/files/${esc(f.fileId)}" target="_blank" rel="noopener">${esc(f.fileName)}</a> <span class="small muted">${fmtSize(f.size)} · ${esc(f.uploadedBy||'')} · ${nhDT(f.uploadedAt)}</span></div>`;
  const logFiles=lid=>d.files.filter(f=>f.ref===lid).map(fileRow).join('');
  const logs=d.logs.slice().reverse().map(l=>`<li><div><b>${esc((cvRM()&&CV_LOG_RM[l.kind])||CV_LOG[l.kind]||l.kind)}</b>${l.progress!=null&&l.kind==='cap-nhat'?` · ${l.progress}%`:''}${l.newDue?` · hạn mới ${fmtDate(l.newDue)}`:''}${l.state?` · ${pill(l.state, l.state==='Đã duyệt'?'ok':l.state==='Từ chối'?'bad':'warn')}`:''}
      <span class="small muted"> · ${esc(l.byName||'')} · ${nhDT(l.at)}${l.decidedBy?` · duyệt: ${esc(l.decidedBy)}`:''}</span></div>${l.content?`<div style="white-space:pre-wrap">${esc(l.content)}</div>`:''}${logFiles(l.id)}
      ${l.canDecide?`<div style="margin-top:4px"><button class="btn sm primary" data-act="cv-ext-ok" data-id="${esc(r.id+'|'+l.id+'|1')}">Duyệt gia hạn</button> <button class="btn sm ghost" data-act="cv-ext-ok" data-id="${esc(r.id+'|'+l.id+'|0')}">Từ chối</button></div>`:''}</li>`).join('');
  const gen=d.files.filter(f=>!f.ref);
  openModal(`<div class="mform wide"><header><h3>${esc(r.name)}</h3><button type="button" class="icon-btn" data-close aria-label="Đóng">×</button></header>
    <div style="padding:16px;max-height:calc(100vh - 200px);overflow:auto;display:grid;gap:14px">
    ${cvRM()?`<div class="cv-prod"><div class="eyebrow">Sản phẩm bàn giao</div><div style="font-weight:600">${r.deliverable?esc(r.deliverable):'<span class="muted">chưa ghi</span>'}</div>${r.criteria?`<div class="small" style="white-space:pre-wrap;margin-top:2px"><span class="muted">Tiêu chí đạt:</span> ${esc(r.criteria)}</div>`:''}</div>`:''}
    <div class="fgrid" style="padding:0">${li('Dự án', esc(r.projectName||'Việc nội bộ'))}${r.projectId?li('Gói thầu', esc(r.packageName||'Việc chung của dự án')):''}${li(cvRM()?'Là sản phẩm thành phần của':'Là việc con của', r.parentName?esc(r.parentName):'')}
    ${li('Người làm', esc(r.assignee||''))}${li('Người giao', esc(r.assignedBy||'')+(r.role==='tu-lam'?' (việc của tôi)':''))}${li('Phối hợp', cvCollab(r))}${li('Theo dõi', esc((r.watcherNames||[]).join(', ')))}
    ${li('Mức độ', esc(r.level||''))}${li('Loại công việc', esc(r.taskType||''))}${li('Thời gian', `${fmtDate(r.startDate)} → ${fmtDate(r.due)}${r.extendCount?` (hạn ban đầu ${fmtDate(r.originalDue)}, gia hạn ${r.extendCount} lần)`:''}`)}
    ${li('Trạng thái', cvStatus(r)+(r.doneDate?' xong '+fmtDate(r.doneDate):'')+(r.reopenCount?`, ${cvRM()?'trả lại sửa':'mở lại'} ${r.reopenCount} lần`:'')+(r.fromEwork?' <span class="small muted">· chuyển từ e-work</span>':''))}${cvTP()?li('Tiến độ', cvBar(r.progress)):''}</div>
    ${r.note?`<div><div class="eyebrow">${cvRM()?'Ghi chú, kết quả':'Nội dung, yêu cầu'}</div><div style="white-space:pre-wrap">${esc(r.note)}</div></div>`:''}
    ${d.children.length?`<div><div class="eyebrow">${cvRM()?'Sản phẩm thành phần':'Việc con'} (${d.children.length})</div>${d.children.map(c=>`<div><a href="#" data-act="cv-view" data-id="${esc(c.id)}">${esc(c.name)}</a> <span class="small muted">· ${esc(c.assignee||'')} · hạn ${fmtDate(c.due)} · ${esc(c.status||'')}</span></div>`).join('')}</div>`:''}
    ${(d.overtime||[]).length?`<div><div class="eyebrow">Tăng ca cho việc này (${fmtN(r.overtimeHours,1)} giờ)</div>${d.overtime.map(o=>`<div>${esc(o.code)} · ${esc(o.name||'')} · ${nhDT(o.fromAt)} · <b>${fmtN(o.hours,1)} giờ</b> · ${vpStatus(o.status)}${o.reason?` <span class="small muted">${esc(o.reason)}</span>`:''}</div>`).join('')}</div>`:''}
    <div><div class="eyebrow">Tệp đính kèm</div>${gen.length?gen.map(fileRow).join(''):'<div class="small muted">Chưa có tệp.</div>'}${d.canAttach?`<label class="btn sm ghost" style="margin-top:6px">+ Thêm tệp<input type="file" multiple hidden data-cvfile="${esc(r.id)}"></label>`:''}</div>
    <div><div class="eyebrow">Nhật ký xử lý</div>${logs?`<ul class="cv-log">${logs}</ul>`:'<div class="small muted">Chưa có.</div>'}</div></div>
    <footer>${r.canEdit&&!r.hasChildren?`<button class="btn ghost danger" data-act="cv-del" data-id="${esc(r.id)}">Xóa</button>`:''}<span style="flex:1"></span>${cvActs(r,true)}${r.canEdit?`<button class="btn" data-act="cv-edit" data-id="${esc(r.id)}">Sửa</button>`:''}</footer></div>`);
  const fi=document.querySelector('[data-cvfile]'); if(fi) fi.addEventListener('change', async()=>{ try{ await cvUpload(r.id,[...fi.files]); toast('Đã thêm tệp'); ACT['cv-view'](r.id); }catch(ex){ toast(errText(ex),'err'); } });
};
async function cvAfter(id, msg){ cvReset(); render(); if(msg) toast(msg); if(!$('#ov').hidden && VP.cvd && VP.cvd.row.id===id) ACT['cv-view'](id); }
ACT['cv-upd']=id=>{ const r=cvRow(id)||VP.cvd&&VP.cvd.row; if(!r) return;
  if(!cvTP()) return openForm({title:'Trao đổi: '+r.name, narrow:true, submit:'Gửi', value:{},
    fields:[{key:'content',label:'Nội dung',type:'textarea',req:true,full:true,keepLines:true,ph:'Hỏi, báo vướng mắc, gửi tài liệu tham khảo… (không bắt buộc báo tiến độ)'},{key:'files',label:'Tệp kèm (nếu có)',type:'files',multiple:true}],
    onSave:async v=>{ const res=await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/cap-nhat`,{content:v.content, progress:null}); await cvUpload(id, v.files, res.logId, 'Trao đổi'); setTimeout(()=>cvAfter(id),50); return {id}; }});
  openForm({title:'Cập nhật tiến độ: '+r.name, narrow:true, submit:'Lưu cập nhật', value:{progress:r.progress||0},
    fields:[{key:'content',label:'Đã làm được gì',type:'textarea',req:true,full:true,keepLines:true},{key:'progress',label:'Tiến độ (%)',type:'number',hint:'0–99; xong hẳn thì bấm Báo xong.'},{key:'files',label:'Tệp kèm (nếu có)',type:'files',multiple:true}],
    onSave:async v=>{ const res=await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/cap-nhat`,{content:v.content, progress:v.progress==null?null:Math.round(v.progress)}); await cvUpload(id, v.files, res.logId, 'Cập nhật tiến độ'); setTimeout(()=>cvAfter(id),50); return {id}; }}); };
ACT['cv-ext']=id=>{ const r=cvRow(id)||VP.cvd&&VP.cvd.row; if(!r) return;
  openForm({title:'Xin gia hạn: '+r.name, narrow:true, submit:r.role==='tu-lam'?'Gia hạn':'Gửi xin gia hạn', value:{},
    fields:[{key:'_i',type:'html',html:`<div class="fld full small">Hạn hiện tại ${fmtDate(r.due)}.${r.role==='tu-lam'?' Việc của tôi: gia hạn ngay, vẫn đếm số lần gia hạn.':' Người giao việc duyệt; được duyệt thì tính một lần gia hạn.'}</div>`},{key:'newDue',label:'Hạn mới',type:'date',req:true},{key:'reason',label:'Lý do',type:'textarea',req:true,full:true}],
    onSave:async v=>{ await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/xin-gia-han`,{newDue:v.newDue, reason:v.reason}); setTimeout(()=>cvAfter(id, r.role==='tu-lam'?'Đã gia hạn':'Đã gửi xin gia hạn'),50); return {id}; }}); };
ACT['cv-ext-ok']=async x=>{ const [id,lid,a]=x.split('|'); try{ await api('POST',`/api/vp/viec/${encodeURIComponent(id)}/duyet-gia-han`,{logId:lid, accept:a==='1'}); cvAfter(id, a==='1'?'Đã duyệt gia hạn':'Đã từ chối gia hạn'); }catch(ex){ toast(errText(ex),'err'); } };
ACT['cv-xlsx']=()=>{ const d=VP.cv[cvKey()]; if(!d||!d.rows) return;
  const rows=d.rows.map((r,i)=>[i+1, r.projectName||'Việc nội bộ', r.projectId?(r.packageName||'Việc chung'):'', r.parentName||'', r.name, r.taskType||'', r.assignee||'', (r.collabStates||[]).map(c=>c.name+(c.status==='Hoàn thành'?' (xong)':'')).join(', '), r.level||'', r.startDate?fmtDate(r.startDate):'', r.due?fmtDate(r.due):'', r.originalDue?fmtDate(r.originalDue):'', r.extendCount||'', r.doneDate?fmtDate(r.doneDate):'',
    r.arising&&!r.arisingConfirmed&&r.status!=='Đã hủy'?'Tự tạo, chờ xác nhận':r.pendingReview?'Chờ nghiệm thu':r.overdue?'Quá hạn':r.status, r.quality?(cvRM()&&(r.quality===5||r.quality===3)?cvQual(r.quality):r.quality+' sao'):(r.status==='Hoàn thành'&&!r.pendingReview&&cvRM()?'Đạt':''), r.reopenCount||'', r.overtimeHours||'', r.deliverable||'', r.criteria||'']);
  exportXlsx(`CongViec_${TODAY}.xlsx`, [{name:'Công việc', title:'DANH SÁCH CÔNG VIỆC', sub:'Ngày xuất '+fmtDate(TODAY),
    head:['STT','Dự án','Gói thầu','Thuộc việc','Công việc','Loại công việc','Người thực hiện','Phối hợp','Mức độ','Bắt đầu','Hạn','Hạn ban đầu','Số lần gia hạn','Ngày xong','Trạng thái','Kết quả nghiệm thu','Số lần mở lại, trả lại','Tăng ca (giờ)','Sản phẩm bàn giao','Tiêu chí đạt'], rows}]); };

/* Bản 1.10.17: đơn vị dùng Văn phòng thì tab Công việc của dự án là cây Gói thầu › Công việc lấy từ mục Công việc (một nguồn, cùng biểu mẫu, cùng nút báo xong, nghiệm thu) */
VP.pj={};
function pjTasks(p){
  if(modHidden('cong-viec') || typeof cvTree!=='function') return '';
  const d=vpFetch(VP.pj, p.id, '/api/vp/viec?scope=all&status=all&project='+encodeURIComponent(p.id));
  if(d===null) return '<div class="empty">Đang tải…</div>';
  if(d.error || !d.unified) return '';
  if(!VP.st){ vpLoad(); return vpWait(); }
  VP.cv['pj|'+p.id]=d;
  const pk=D('packages').filter(k=>k.projectId===p.id).map(k=>({id:k.id, projectId:p.id, name:(k.code?k.code+' · ':'')+k.name}));
  const ps=(d.summary||[]).find(x=>x.projectId===p.id);
  return `<div class="card"><div class="ch"><h2>Công việc của dự án</h2>${ps?`<span class="small muted" style="flex:1;margin-left:12px">${cvChips(ps.sum)}</span>`:''}<span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn primary sm" data-act="cv-add" data-id="${esc(p.id)}|">+ Thêm việc</button></span></div>
    ${cvTree(d.rows.filter(r=>r.status!=='Đã hủy'), d.summary, {add:true, hideProject:true, packages:pk, projects:[{id:p.id,name:p.name}], empty:'Chưa có công việc.'})}</div>`;
}

/* ===== Bản 1.10.32 (anh Trí 01/12/2026): "Nhắc nhở của tôi": danh sách việc cần làm của từng người, tin nhắn nhắc việc gửi ngay hoặc hẹn giờ,
   tự gửi lên điện thoại 07:50 (gộp nhắc nhận nhiệm vụ; sáng đầu tuần kèm cảnh báo dự án) và 16:30 (việc hạn hôm nay chưa nộp) ===== */
EXTRA_ROUTES.push('nhac-nho');
VP.nh={};
const nhData = () => vpFetch(VP.nh, TODAY, '/api/nhac');
function nhReset(){ VP.nh={}; }
function nhCount(){ const d=VP.nh[TODAY]; if(d===undefined && S.user && !VP._nhReq){ VP._nhReq=1; setTimeout(()=>nhData(),1500); } if(!d||d.error) return 0;
  return (d.unread||0)+d.items.filter(x=>x.lvl==='bad'||x.kind==='nhan-nhiem-vu'||x.kind==='viec-hom-nay').length; }
const NH_GRP=[['Hôm nay',['nhan-nhiem-vu','luong','viec-qua-han','viec-hom-nay']],['Sắp đến hạn',['viec-sap-han']],['Chờ bạn xử lý',['nghiem-thu','xac-nhan-viec','de-xuat']],['Cảnh báo dự án bạn phụ trách',['hop-dong']]];
const nhLvl = l => l==='bad'? pill('Gấp','bad') : l==='warn'? pill('Cần làm','warn') : pill('Theo dõi','');
function nhItem(x){ return `<div class="alr ${x.lvl==='bad'?'bad':'warn'}"><span class="alr-d">${x.lvl==='bad'?'Gấp':x.lvl==='warn'?'Cần làm':'Theo dõi'}</span><span class="alr-t">${esc(x.text)}</span>${x.url?`<a class="btn sm ghost" href="${esc(x.url)}">Xem</a>`:''}</div>`; }
VIEWS['nhac-nho']=()=>{
  const d=nhData();
  if(d===null) return '<div class="empty">Đang tải…</div>';
  if(d.error) return `<div class="alert bad">${esc(d.error)}</div>`;
  const grp=NH_GRP.map(([t,ks])=>{ const xs=d.items.filter(x=>ks.includes(x.kind)); return xs.length? `<h3 style="margin:12px 0 6px">${esc(t)} (${xs.length})</h3><div class="alrs">${xs.map(nhItem).join('')}</div>` : ''; }).join('');
  const msgs=d.messages.length? d.messages.map(m=>`<div class="nh-msg" style="padding:8px 0;border-top:1px solid var(--line)${m.readAt?'':';font-weight:600'}">
      <div class="small muted">${esc(m.fromName||'Hệ thống')} · ${nhDT(m.sentAt)}${m.readAt?'':' · <span style="color:var(--accent)">mới</span>'}</div>
      <div style="white-space:pre-line">${esc(m.text)}</div>
      <div class="small">${m.url?`<a href="${esc(m.url)}" data-act="nh-read" data-id="${esc(m.id)}">Mở việc liên quan</a> · `:''}${m.readAt?'':`<a href="#" data-act="nh-read" data-id="${esc(m.id)}">Đã xem</a>`}</div></div>`).join('') : '<div class="small muted">Chưa có tin nhắc nào.</div>';
  const sent=d.canSend? `<div class="card"><div class="ch"><h2>Nhắc đã gửi</h2><button class="btn sm primary" data-act="nh-send">Gửi nhắc</button></div>
      ${d.sent.length? table([{h:'Người nhận',k:'to'},{h:'Nội dung',f:r=>`<span style="white-space:pre-line">${esc(r.text)}</span>`},{h:'Gửi lúc',f:r=>r.sentAt? nhDT(r.sentAt) : `<span class="pill warn">Hẹn ${nhDT(r.sendAt)}</span>`},{h:'Đã xem',f:r=>r.readAt? nhDT(r.readAt) : '<span class="muted">chưa</span>'}], d.sent, {actions:r=>r.sentAt?'':`<button class="btn sm ghost danger" data-act="nh-cancel" data-id="${esc(r.id)}">Hủy</button>`}) : '<div class="small muted">Bạn chưa gửi tin nhắc nào. Bấm "Gửi nhắc" để nhắc người trong phòng hoặc người bạn đã giao việc.</div>'}</div>` : '';
  const off=new Set(d.off||[]);
  return `<div class="head"><div class="grow"><h1>Nhắc nhở của tôi</h1></div>${d.canSend?'<button class="btn primary" data-act="nh-send">Gửi nhắc</button>':''}</div>
  <div class="grid g2">
    <div class="card"><h2 style="margin-top:0">Việc cần làm</h2>${grp || '<div class="alert ok">Không có việc nào cần nhắc. Tốt lắm!</div>'}</div>
    <div class="card"><h2 style="margin-top:0">Tin nhắc việc${d.unread?` <span class="pill warn">${d.unread} mới</span>`:''}</h2>${msgs}</div>
  </div>
  ${sent}
  <div class="card"><h2 style="margin-top:0">Nhận nhắc trên điện thoại</h2>
    <p class="small muted" style="margin-top:0">Ngày làm việc, phần mềm tự gửi tin lên điện thoại đã bật nhắc. Không có việc gì cần nhắc thì không gửi.</p>
    <label class="small" style="display:block"><input type="checkbox" data-act="nh-off" data-id="sang" ${off.has('sang')?'':'checked'}> Bản tin buổi sáng${d.times.sang?' ('+esc(d.times.sang)+')':''}: việc quá hạn, đến hạn, chờ duyệt; sáng đầu tuần kèm cảnh báo dự án</label>
    ${d.times.chieu?`<label class="small" style="display:block"><input type="checkbox" data-act="nh-off" data-id="chieu" ${off.has('chieu')?'':'checked'}> Nhắc cuối ngày (${esc(d.times.chieu)}): việc hạn hôm nay chưa nộp</label>`:''}
    <div class="small muted">Nhắc nhận nhiệm vụ buổi sáng luôn được gửi.</div>
    ${typeof vpPushHTML==='function'? vpPushHTML() : ''}</div>`;
};
const nhDT = t => { if(!t) return ''; const d=new Date(t); return d.toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',timeZone:'Asia/Ho_Chi_Minh'}); };
ACT['nh-read']=async id=>{ try{ await api('POST',`/api/nhac/${encodeURIComponent(id)}/doc`); }catch(e){} const d=VP.nh[TODAY]; const m=d&&d.messages&&d.messages.find(x=>x.id===id);
  if(m){ if(!m.readAt){ m.readAt=new Date().toISOString(); d.unread=Math.max(0,(d.unread||1)-1); } if(m.url){ location.hash=m.url.replace(/^\//,''); return; } } if(S.route==='trang-chu'){ location.hash='#nhac-nho'; return; } render(); };
ACT['nh-cancel']=async id=>{ try{ await api('DELETE',`/api/nhac/${encodeURIComponent(id)}`); nhReset(); toast('Đã hủy tin hẹn giờ'); render(); }catch(e){ toast(errText(e),'err'); } };
ACT['nh-off']=async (slot, el)=>{ const d=VP.nh[TODAY]; if(!d) return; const off=new Set(d.off||[]); const cb=el||document.querySelector(`[data-act="nh-off"][data-id="${slot}"]`);
  if(cb && cb.checked) off.delete(slot); else off.add(slot);
  try{ const r=await api('PUT','/api/nhac/tuy-chon',{off:[...off]}); d.off=r.off; toast(cb&&cb.checked?'Đã bật':'Đã tắt'); }catch(e){ toast(errText(e),'err'); } };
/* Mẫu soạn tin nhắc: to (mã tài khoản hoặc mảng), text, url */
function nhCompose(pre={}){
  const go=d=>{ const ppl=d.people||[]; if(!ppl.length){ toast('Bạn chưa nhắc được ai (chỉ trưởng phòng, Ban giám đốc, người giao việc gửi nhắc).','err'); return; }
    const to=[].concat(pre.to||[]).filter(u=>ppl.some(p=>p.id===u));
    const now=new Date(Date.now()+7*3600e3); const def=new Date(now.getTime()+3600e3).toISOString().slice(0,16);
    openForm({title:'Gửi nhắc việc', narrow:true, submit:'Gửi', value:{to, text:pre.text||'', when:'ngay', day:def.slice(0,10), at:def.slice(11)},
      fields:[{key:'to',label:'Người nhận',type:'checks',req:true,full:true,options:()=>ppl.map(p=>[p.id, p.name+(p.dept?' · '+p.dept:'')+(p.head?' (phụ trách dự án)':'')])},
        {key:'text',label:'Nội dung nhắc',type:'textarea',req:true,full:true,ph:'Ví dụ: Anh/chị cập nhật số hợp đồng và ngày ký gói TV04 trong hôm nay.'},
        {key:'when',label:'Thời gian gửi',type:'select',options:[['ngay','Gửi ngay'],['hen','Hẹn giờ gửi']]},
        {key:'day',label:'Ngày gửi (nếu hẹn giờ)',type:'date'},{key:'at',label:'Giờ gửi (nếu hẹn giờ)',type:'time',hint:'Nên hẹn đầu giờ làm việc (08:00) hoặc đầu giờ chiều (13:30).'}],
      onSave:async v=>{ const to=[].concat(v.to||[]); if(!to.length) throw new Error('Chọn người nhận.');
        let at=null; if(v.when==='hen'){ if(!v.day||!v.at) throw new Error('Chọn ngày và giờ gửi.'); at=v.day+'T'+String(v.at).slice(0,5); }
        const r=await api('POST','/api/nhac',{to, text:v.text, url:pre.url||null, sendAt:at}); nhReset(); setTimeout(()=>{ toast(r.scheduled?`Đã hẹn gửi ${r.count} người`:`Đã gửi nhắc ${r.count} người`); render(); },50); return r; }}); };
  const d=VP.nh[TODAY]; if(d&&!d.error) go(d); else api('GET','/api/nhac').then(r=>{ VP.nh[TODAY]=r; go(r); }).catch(e=>toast(errText(e),'err'));
}
ACT['nh-send']=()=>nhCompose();
/* Nút "Nhắc" ở Trung tâm cảnh báo: soạn sẵn nội dung cảnh báo, chọn sẵn người phụ trách dự án */
ACT['nh-alert']=i=>{ const a=(VP._alr||[])[+i]; if(!a) return; const d=VP.nh[TODAY]; const heads=d&&d.people? d.people.filter(p=>p.head).map(p=>p.id) : [];
  nhCompose({to:heads, text:'Đề nghị cập nhật: '+cellText(a.text).trim(), url:'/#canh-bao'}); };
/* Nút "Nhắc" ở chi tiết công việc (người giao việc, trưởng phòng) */
ACT['nh-task']=id=>{ const r=cvRow(id)||VP.cvd&&VP.cvd.row; if(!r) return; nhCompose({to:r.assigneeUserId?[r.assigneeUserId]:[], text:`Nhắc việc: ${r.name}${r.due?' (hạn '+fmtDate(r.due)+')':''}. Anh/chị cập nhật tiến độ, nộp sản phẩm đúng hạn.`, url:'/#cong-viec'}); };

/* Bản 1.10.34 (anh Trí 03/12/2026: "có nhắc nhưng nút nhận nhiệm vụ phải đi tìm"): chưa nhận nhiệm vụ trong ngày làm việc thì đầu trang có ngay
   khung Nhận nhiệm vụ một chạm (chọn nơi làm là ghi luôn), trước mọi thông báo, tổng kết tháng, nhắc việc */
/* Bản 1.10.46: nơi nhận nhiệm vụ ngoài công ty cần đề xuất đã duyệt hôm nay; không có thì nút mờ, chạm vào thì báo lý do và mở tạo đề xuất */
function vpGate(k){ const g=VP.st&&VP.st.day&&VP.st.day.placeGate; if(!g||k==='office') return null; const x=g[k]; return x&&!x.ok? x : null; }
function vpPlaceBtn(k,label,cls,inner){ const g=vpGate(k); return g? `<button class="${cls} place-lock" data-act="vp-gate" data-id="${k}" title="${esc(g.msg||'')}">${inner||esc(label)}<span class="place-why">Cần đề xuất đã duyệt</span></button>` : null; }
ACT['vp-gate']=async k=>{ const g=vpGate(k); if(!g) return; if(await confirmBox((g.msg||'Cần đề xuất đã duyệt.')+(/đang chờ duyệt/.test(g.msg||'')?'':' Tạo đề xuất bây giờ?'))&&!/đang chờ duyệt/.test(g.msg||'')) ACT['vp-req-new'](); };
function vpNeedIn(){ const st=VP.st; if(!st||!st.me||!st.me.attendance||!vpSimple()) return false; if(st.day && st.day.canCheck===false) return false; return !(st.attendance&&st.attendance.inAt); }
function vpQuickIn(){
  if(!vpNeedIn()) return '';
  return `<div class="card vp-quick" id="vp_quick" style="margin:0 0 12px;border:2px solid var(--accent)">
    <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;justify-content:space-between"><h2 style="margin:0">Hôm nay bạn làm việc ở đâu?</h2><span class="small muted">Trước ${esc(VP.st.settings.checkIn)}</span></div>
    <div class="vp-qbtns" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-top:10px">${[['office','Ở công ty'],['online','Làm việc online'],['congtac','Đi công tác…'],['khac','Khác…']].map(([k,l],i)=>vpPlaceBtn(k,l,'btn vp-big')||`<button class="btn ${i===0?'primary':''} vp-big" data-act="vp-quick" data-id="${k}">${esc(l)}</button>`).join('')}</div></div>`;
}
/* Bản 1.10.55 (anh Trí 31/12/2026): Ở công ty thì gửi vị trí để máy chủ kiểm phạm vi (đang nối mạng công ty thì khỏi); nơi khác không lấy vị trí */
async function vpPos(mode, el){
  /* Bản 1.10.56: trang mở sẵn từ trước khi đổi thiết lập thì hỏi lại máy chủ, không thì không gửi vị trí và bị báo thiếu định vị */
  if(mode==='office') try{ const n=await api('GET','/api/vp/state'); if(VP.st){ VP.st.settings=n.settings; VP.st.day=n.day; } }catch(e){}
  const st=VP.st; if(mode!=='office'||!st.settings.officeInRange||(st.day&&st.day.ipInside)||!navigator.geolocation) return {};
  if(el) el.textContent='Đang lấy vị trí…';
  const c=await new Promise(res=>navigator.geolocation.getCurrentPosition(p=>res(p.coords), ()=>res(null), {enableHighAccuracy:true, timeout:12000, maximumAge:30000}));
  return c? {lat:c.latitude, lng:c.longitude, accuracy:c.accuracy} : {};
}
ACT['vp-quick']=async(mode,el)=>{
  if(mode==='khac'||mode==='congtac'){ const box=mode==='khac'?'#vp_note':'#vp_place'; S.f.vpmode=mode; S.f.vpopen=true; render(); setTimeout(()=>{ const n=$(box); if(n && S.f.vpmode===mode){ n.scrollIntoView({behavior:'smooth',block:'center'}); n.focus(); } },50); return; }
  const btns=[...document.querySelectorAll('[data-act="vp-quick"]')]; btns.forEach(b=>b.disabled=true);
  try{ const pos=await vpPos(mode,el); if(el) el.textContent='Đang ghi…';
    const a=await api('POST','/api/vp/check',{kind:'in', mode, note:null, taskIds:[], ...pos});
    VP.st.attendance=a; delete VP.att['me|'+vpMonth()]; dbReset(); if(typeof nhReset==='function') nhReset();
    toast(`Đã ${vpW().toLowerCase()} lúc ${vpHM(a.inAt)}`+(a.lateMinutes>0?` · muộn ${a.lateMinutes} phút`:'')); render();
  }catch(e){ toast(errText(e),'err'); btns.forEach(b=>b.disabled=false); render(); }
};
const _vpHome4=VIEWS['van-phong'];
VIEWS['van-phong']=()=>{
  const html=_vpHome4(); const q=vpQuickIn(); if(!q) return html;
  /* đặt ngay dưới tiêu đề trang (trước nhắc lương, tổng kết tháng, thông báo quan trọng, nhắc việc) */
  const k=html.indexOf('</div></div>', html.indexOf('<div class="head">')); if(k<0) return q+html;
  const cut=k+'</div></div>'.length; return html.slice(0,cut)+q+html.slice(cut);
};
/* Trang Nhắc nhở và các trang khác: chưa nhận nhiệm vụ thì có khung một chạm ngay đầu trang Nhắc nhở */
const _nhView=VIEWS['nhac-nho'];
VIEWS['nhac-nho']=()=>{ const html=_nhView(); const q=VP.st? vpQuickIn() : ''; return q? q+html : html; };

/* Bản 1.10.34 (anh Trí 02/12/2026: "nút xác nhận lương ở đâu tôi tìm ko ra"): phiếu lương đã chốt, đang trong hạn xác nhận, chưa xác nhận,
   chưa gửi kiến nghị thì đầu trang Nhận nhiệm vụ và Nhắc nhở có khung "Xác nhận lương" với nút bấm thẳng */
function vpQuickPay(){
  const st=VP.st, p=st&&st.payConfirm; if(!p||p.feedbackStatus==='Chờ xử lý') return '';
  const mm=`${esc(p.month.slice(5))}/${esc(p.month.slice(0,4))}`;
  return `<div class="card vp-quick" id="vp_quickpay" style="margin:0 0 12px;border:2px solid var(--warn,#d97706)">
    <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;justify-content:space-between"><h2 style="margin:0">Xác nhận lương tháng ${mm}</h2><span class="small muted">Hạn đến hết ${fmtDate(p.to)}</span></div>
    <p class="small muted" style="margin:4px 0 10px">${p.feedbackStatus==='Đã trả lời'?'Kiến nghị của bạn đã được trả lời (xem ở phiếu lương). ':''}Xem phiếu lương rồi bấm Đồng ý. Sai sót thì gửi kiến nghị. Quá hạn không xác nhận thì coi như đồng ý.</p>
    <div class="vp-qbtns" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px">
      <button class="btn vp-big" data-act="pay-goto" data-id="${esc(p.month)}">Xem phiếu lương</button>
      <button class="btn primary vp-big" data-act="pay-quick" data-id="1">Đồng ý, xác nhận lương</button>
      <button class="btn vp-big" data-act="pay-quick" data-id="0">Gửi kiến nghị</button></div></div>`;
}
ACT['pay-quick']=async a=>{ const p=VP.st&&VP.st.payConfirm; if(!p) return;
  if(a==='0'){ S.f.plm=p.month; const go=()=>{ const f=$('#pc_fb'); if(f){ f.scrollIntoView({behavior:'smooth',block:'center'}); f.focus(); } };
    if(location.hash!=='#luong'){ location.hash='#luong'; setTimeout(go,600); } else { render(); setTimeout(go,100); } return; }
  if(!await confirmBox(`Xác nhận bạn đồng ý với phiếu lương tháng ${p.month.slice(5)}/${p.month.slice(0,4)}?`,'Xác nhận')) return;
  try{ await api('POST',`/api/vp/luong/${p.month}/xac-nhan`,{agree:true, feedback:null}); if(VP.pay) delete VP.pay[p.month]; VP.st.payConfirm=null; toast('Đã xác nhận lương'); render(); }
  catch(e){ toast(errText(e),'err'); } };
const _vpHome5=VIEWS['van-phong'];
VIEWS['van-phong']=()=>{
  const html=_vpHome5(); const q=vpQuickPay(); if(!q) return html;
  /* sau khung Nhận nhiệm vụ (nếu có), trước mọi phần khác */
  const qi=vpQuickIn(), a=qi? html.indexOf(qi) : -1; if(a>=0){ const e=a+qi.length; return html.slice(0,e)+q+html.slice(e); }
  const k=html.indexOf('</div></div>', html.indexOf('<div class="head">')); if(k<0) return q+html;
  const cut=k+'</div></div>'.length; return html.slice(0,cut)+q+html.slice(cut);
};
const _nhView2=VIEWS['nhac-nho'];
VIEWS['nhac-nho']=()=>{ const html=_nhView2(); const q=VP.st? vpQuickPay() : ''; if(!q) return html; const qi=vpQuickIn();
  return qi&&html.startsWith(qi)? qi+q+html.slice(qi.length) : q+html; };

/* Bản 1.10.36 (anh Trí 03/12/2026): máy tính mở mặc định trang Tổng quan, nên khung Nhận nhiệm vụ, Xác nhận lương cũng hiện đầu trang Tổng quan */
const _tqView=VIEWS['tong-quan'];
VIEWS['tong-quan']=()=>{ const html=_tqView();
  if(!can('van-phong')) return html;
  if(!VP.st){ if(!VP.loading&&!VP.err) vpLoad(); return html; }
  const q=vpQuickIn()+vpQuickPay(); return q? q+html : html; };
