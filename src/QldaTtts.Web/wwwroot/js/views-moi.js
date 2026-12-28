/* Bản 1.10.45 (anh Trí 24/12/2026): giao diện mới cho phong cách Công nghệ.
   Dựng thêm trên khung sẵn có: menu chia nhóm mở/gọn, biểu tượng riêng từng mục, ô tìm nhanh (Ctrl+K), biểu tượng đầu trang và ô số liệu, ảnh chữ trong bảng.
   Mọi mục menu giữ đủ trong trang; phong cách Hành chính không đi qua tệp này. */
Object.assign(ICON,{
  home:'<path d="m3 11 9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5"/>',
  tick:'<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/>',
  send:'<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>',
  kanban:'<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="10" rx="1.5"/><rect x="17" y="4" width="4" height="13" rx="1.5"/>',
  alarm:'<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M4 4 2 6.5M20 4l2 2.5"/>',
  horn:'<path d="M4 10v4h3l9 5V5l-9 5zM19.5 9a4 4 0 0 1 0 6M8 14l1.5 6H12"/>',
  sheet:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 14.7h18M9 9.5V20"/>',
  safe:'<rect x="3" y="4" width="18" height="15" rx="2"/><circle cx="12" cy="11.5" r="3.5"/><path d="M12 8v1.2M12 13.8V15M6 19v2M18 19v2"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  cash:'<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 10v4M18 10v4"/>',
  team:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4a6.5 6.5 0 0 1 3.5 5.6"/>',
  idcard:'<rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8.5" cy="11" r="2.2"/><path d="M5 16a3.6 3.6 0 0 1 7 0M14.5 10h4M14.5 14h4"/>',
  warn:'<path d="M12 3.5 2.5 20h19zM12 10v4.5M12 17.4v.1"/>',
  building:'<path d="M4 21V5l8-2v18M12 8l8 2v11M2 21h20M7.5 8.5h1M7.5 12.5h1M7.5 16.5h1M15.5 13h1M15.5 17h1"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5"/>',
  bill:'<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6"/>',
  list:'<path d="M9 6h12M9 12h12M9 18h12M4 6h.1M4 12h.1M4 18h.1"/>',
  chev:'<path d="m6 9 6 6 6-6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>', down:'<path d="M12 5v14m0 0-5-5m5 5 5-5"/>', up:'<path d="M12 19V5m0 0-5 5m5-5 5 5"/>'
});
/* [biểu tượng, tông màu]: cùng nhóm việc cùng tông, dùng chung cho menu, đầu trang, ô tìm */
const MOI_IC={'trang-chu':['home',1],'van-phong':['tick',3],'de-xuat':['send',2],'lich-hop':['cal',4],'cong-viec':['kanban',1],'nhac-nho':['alarm',2],'thong-bao':['horn',6],'diem-danh':['sheet',5],
  quy:['safe',3],'ai-o-dau':['team',2],kpi:['target',4],luong:['cash',3],'nhan-su':['team',1],'ho-so':['idcard',5],'tong-quan':['chart',1],'trinh-duyet':['stamp',4],'canh-bao':['warn',2],'du-an':['proj',1],'danh-muc-don-vi':['building',5],von:['wallet',3],
  'cb-goi-thau':['layers',1],'cb-thanh-toan':['bill',3],'goi-thau':['doc',1],'tv-thanh-toan':['bill',5],'tien-do':['gantt',4],'nhat-ky':['book',2],'khoi-luong':['ruler',5],'nghiem-thu':['tick',3],'thanh-toan':['coin',3],'quyet-toan':['seal',4],
  gpmb:['map',2],'mo-hinh':['cube',1],'bao-cao':['chart',5],'quan-tri':['gear',1],'hien-truong':['phone',5],'huong-dan':['help',1],'doi-chieu':['list',5],'ework-cu':['book',5]};
const moiOn=()=>document.documentElement.dataset.style==='tech';
const mi=(n,t)=>`<span class="mi t${t||1}" aria-hidden="true">${ic(n)}</span>`;
const moiTone=s=>{ let h=0; for(const ch of String(s)) h=(h*31+ch.codePointAt(0))>>>0; return h%6+1; };

/* ---- Menu: nhóm mở/gọn, nhớ theo máy. Nhóm đang đứng luôn mở; Nghiệp vụ dự án gọn sẵn, bấm là mở */
const moiGrp=()=>{ try{ return JSON.parse(lsGet('qlda-navgrp')||'{}')||{}; }catch{ return {}; } };
function moiNav(){
  const nav=$('#nav'); if(!nav||!moiOn()) return;
  nav.querySelectorAll('a[href^="#"]').forEach(a=>{ const x=MOI_IC[a.getAttribute('href').slice(1)], s=a.querySelector('svg'); if(x&&s) s.outerHTML=ic(x[0]); });
  const st=moiGrp();
  nav.querySelectorAll(':scope > .grp').forEach(g=>{
    const name=g.textContent, box=document.createElement('div'); box.className='ng-b'; let n=g.nextElementSibling, sum=0;
    while(n && !n.classList.contains('grp')){ const m=n.nextElementSibling; const c=n.querySelector&&n.querySelector('.cnt'); if(c) sum+=parseInt(c.textContent)||0; box.append(n); n=m; }
    const has=!!box.querySelector('a.on'), open=has||(st[name]!==undefined? !!st[name] : name!=='Nghiệp vụ');
    const b=document.createElement('button'); b.type='button'; b.className='ng-h'; b.dataset.act='nav-grp'; b.dataset.id=name; b.setAttribute('aria-expanded',open);
    b.innerHTML=`<span>${esc(name)}</span>${sum?`<span class="cnt" aria-label="${sum} mục cần xem">${sum}</span>`:''}${ic('chev')}`;
    box.hidden=!open; g.replaceWith(b); b.after(box);
  });
}
ACT['nav-grp']=(name,b)=>{ const open=b.getAttribute('aria-expanded')!=='true'; b.setAttribute('aria-expanded',open); b.nextElementSibling.hidden=!open; lsSet('qlda-navgrp',JSON.stringify({...moiGrp(),[name]:open?1:0})); };
const _navGoc=renderNav; renderNav=function(){ const s=$('#side'), y=s?s.scrollTop:0; _navGoc(); moiNav(); if(s) s.scrollTop=y; };

/* ---- Thanh trên: ô tìm nhanh chức năng, dự án */
const _topGoc=renderTop; renderTop=function(){ _topGoc(); if(!moiOn()) return; const t=$('#top .title');
  if(t) t.insertAdjacentHTML('afterend',`<button type="button" class="mfind" data-act="mfind">${ic('search')}<span>Tìm chức năng, dự án…</span><kbd>Ctrl K</kbd></button>`); };
const _tabGoc=renderTabbar; renderTabbar=function(){ _tabGoc(); if(!moiOn()) return;
  document.querySelectorAll('#tabbar a[href^="#"]').forEach(a=>{ const x=MOI_IC[a.getAttribute('href').slice(1)], s=a.querySelector('svg'); if(x&&s) s.outerHTML=ic(x[0]); }); };
const moiKhongDau=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/đ/gi,'d').toLowerCase();
function moiFindItems(q){
  const k=moiKhongDau(q).trim().split(/\s+/).filter(Boolean), hit=s=>{ const x=moiKhongDau(s); return k.every(w=>x.includes(w)); };
  const cum=k.join(' '), diem=x=>{ const l=moiKhongDau(x.l); return !cum?0: l.startsWith(cum)?2 : l.includes(cum)?1 : 0; };
  const fn=[...document.querySelectorAll('#nav a')].map(a=>{ const r=a.getAttribute('href').slice(1), g=a.closest('.ng-b'), act=a.dataset.act||''; return {r, act, l:(a.querySelector('span')||a).textContent, g:g?g.previousElementSibling.dataset.id:'', x:MOI_IC[r]||['palette',4]}; }).filter(x=>hit(x.l+' '+x.g)).sort((a,b)=>diem(b)-diem(a));
  const pj=k.length&&can('du-an')? D('projects').filter(p=>pidOk(p.id)&&hit((p.code||'')+' '+(p.name||''))).slice(0,8).map(p=>({pid:p.id,l:p.name,g:p.code||'',x:['proj',1]})) : [];
  return {fn, pj};
}
function moiFindDraw(q){ const {fn,pj}=moiFindItems(q); let i=0;
  const row=x=>`<a href="#${esc(x.r||'du-an')}" class="mf-it${i++===0?' on':''}" data-act="mfgo" data-id="${esc(x.pid?'p:'+x.pid:x.act?'a:'+x.act:'r:'+x.r)}">${mi(...x.x)}<span>${esc(x.l)}</span><small>${esc(x.g)}</small></a>`;
  return (fn.length?`<div class="mf-g">Chức năng</div>${fn.map(row).join('')}`:'')+(pj.length?`<div class="mf-g">Dự án</div>${pj.map(row).join('')}`:'')||'<div class="empty">Không tìm thấy.</div>'; }
ACT['mfind']=()=>{ if(!S.user) return; const ov=openModal(`<div class="mform mf" role="dialog" aria-modal="true" aria-label="Tìm nhanh"><div class="mf-in">${ic('search')}<input type="text" id="mf_q" placeholder="Tìm chức năng, dự án…" aria-label="Tìm chức năng, dự án" autocomplete="off"><button type="button" class="icon-btn" data-close aria-label="Đóng">×</button></div><div class="mf-list" id="mf_l">${moiFindDraw('')}</div></div>`);
  const inp=ov.querySelector('#mf_q'), box=ov.querySelector('#mf_l');
  inp.addEventListener('input',()=>{ box.innerHTML=moiFindDraw(inp.value); });
  inp.addEventListener('keydown',e=>{ const L=[...box.querySelectorAll('.mf-it')], n=L.findIndex(x=>x.classList.contains('on')); if(!L.length) return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); const m=(n+(e.key==='ArrowDown'?1:-1)+L.length)%L.length; L[n].classList.remove('on'); L[m].classList.add('on'); L[m].scrollIntoView({block:'nearest'}); }
    else if(e.key==='Enter'){ e.preventDefault(); L[n].click(); } }); };
ACT['mfgo']=(id,el)=>{ const t=id.slice(0,1), v=id.slice(2); closeModal();
  if(t==='p'){ if(ACT['open-project']) return ACT['open-project'](v,el); S.pid=v; return goRoute('du-an'); }
  if(t==='a'&&ACT[v]) return ACT[v](undefined,el);
  goRoute(v); };
document.addEventListener('keydown',e=>{ if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&(e.key==='k'||e.key==='K')&&moiOn()&&S.user&&$('#app')&&$('#ov').hidden){ e.preventDefault(); ACT['mfind'](); } });

/* ---- Sau khi dựng trang: biểu tượng đầu trang, ô số liệu, ảnh chữ của người trong bảng */
const MOI_KPI=[[/quá hạn|trễ|muộn|cảnh báo|vướng|chưa/i,'warn',2],[/vốn|tiền|giá trị|thanh toán|giải ngân|quỹ|thưởng|lương|tạm ứng/i,'wallet',3],[/dự án/i,'proj',1],[/gói thầu|hợp đồng|hồ sơ|văn bản/i,'doc',1],[/online/i,'phone',5],[/công ty/i,'building',1],[/công tác/i,'map',4],[/phép|nghỉ/i,'cal',4],[/người|nhân sự|nhân viên/i,'team',1],[/đạt|hoàn thành|xong|đã /i,'tick',3],[/tiến độ|%|tỷ lệ/i,'gantt',4],[/ngày|tháng/i,'cal',5]];
function moiPage(c,r){
  if(!moiOn()) return;
  const h=c.querySelector(':scope > .head')||c.querySelector(':scope > div > .head'), x=MOI_IC[r];
  if(h){ /* khung nhận nhiệm vụ, xác nhận lương đứng dưới tiêu đề trang */
    let at=h; [...h.parentElement.children].filter(e=>e.classList.contains('vp-quick')&&(e.compareDocumentPosition(h)&Node.DOCUMENT_POSITION_FOLLOWING)).forEach(e=>{ at.after(e); at=e; });
    const f=h.firstElementChild; if(x&&f&&f.querySelector(':scope > h1')){ h.classList.add('mh'); f.insertAdjacentHTML('afterbegin',mi(...x)); } }
  if(c.querySelector('#vp_quickpay')) c.querySelectorAll('.alert.warn [data-act="pay-goto"]').forEach(e=>e.closest('.alert').remove()); /* đã có khung Xác nhận lương ngay trên */
  c.querySelectorAll('.kpis > .kpi, .grid > .kpi').forEach(k=>{ const e=k.querySelector(':scope > .eyebrow'); if(!e||k.querySelector('svg')||k.closest('.vp-monthly,.vp-top')) return;
    const m=MOI_KPI.find(z=>z[0].test(e.textContent))||[0,'chart',5]; k.classList.add('mk'); k.insertAdjacentHTML('afterbegin',mi(m[1],m[2])); });
  c.querySelectorAll('.kpis > .card').forEach(k=>{ const e=k.querySelector(':scope > .small.muted:first-child'); if(!e||k.querySelector('svg')) return;
    const m=MOI_KPI.find(z=>z[0].test(e.textContent))||[0,'cash',1]; k.classList.add('kpi','mk'); k.removeAttribute('style'); k.insertAdjacentHTML('afterbegin',mi(m[1],m[2])); });
  c.querySelectorAll('.tw > table').forEach(t=>{ const th=t.tHead&&t.tHead.rows[0]&&t.tHead.rows[0].cells[0]; if(!th||!/^(họ tên|họ và tên|nhân viên|người dùng)$/i.test(th.textContent.trim())) return;
    [...t.tBodies].forEach(b=>[...b.rows].forEach(tr=>{ const d=tr.cells[0], n=d&&(d.querySelector('b,a')||d).textContent.trim(); if(!n||tr.cells.length<2||d.querySelector('.mav')) return;
      d.classList.add('mavc'); d.insertAdjacentHTML('afterbegin',`<span class="mav t${moiTone(n)}" data-i="${esc(initials(n))}" aria-hidden="true"></span>`); })); });
}
const _introGoc=introAdd; introAdd=function(c,r){ _introGoc(c,r); try{ moiPage(c,r); }catch(e){ console.error(e); } };
