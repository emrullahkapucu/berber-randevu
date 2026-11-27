'use strict';
/* ============================================================
   9. UYGULAMA (butonların çağırdığı işlemler)
   ============================================================ */
const App = {
  state:{ tab:'home', day:today(), km:'gun', ko:0, staff:'all' },
  setStaff(s){ this.transition(()=>{ this.state.staff=s; this.render(); }); },

  /* ----- Profil ve PIN ----- */
  askPin(i){
    const p=S().profiles[i]; this._pin=''; this._pinFor=p.id;
    UI.sheet(`<div class="pinbox"><span class="pk-av ${p.role}" style="margin:6px auto 10px">${face(p)}</span>
      <h2 style="text-align:center">${esc(p.name)}</h2><p class="muted small" style="text-align:center">4 haneli PIN'ini gir</p>
      <div class="pindots" id="pindots">${'<i></i>'.repeat(4)}</div><div class="pinerr" id="pinerr"></div>
      <div class="pinpad">${[1,2,3,4,5,6,7,8,9,'',0,'⌫'].map(k=>k===''?'<span></span>':`<button onclick="App.pinKey('${k}')">${k}</button>`).join('')}</div></div>`);
  },
  pinKey(k){
    const lock=this._lockUntil||0; if(Date.now()<lock){ $('pinerr').textContent=`Çok fazla yanlış deneme. ${Math.ceil((lock-Date.now())/1000)} sn bekle.`; return; }
    if(k==='⌫') this._pin=this._pin.slice(0,-1); else if(this._pin.length<4) this._pin+=k;
    [...$('pindots').children].forEach((d,i)=>d.classList.toggle('on',i<this._pin.length));
    if(this._pin.length<4) return;
    const p=S().profiles.find(x=>x.id===this._pinFor), owner=S().profiles.find(x=>x.role==='owner');
    if(SERVER) return this.pinServer(p);
    if(this._pin===p.pin && p.mustChange){ this._fails=0; return this.newPinFlow(p,true); }
    if(this._pin===p.pin || this._pin===owner?.pin){
      this._fails=0; this.state.profileId=p.id; this.state.tab='home'; this.state.staff='all'; UI.close(); this.render(); window.scrollTo({top:0});
      UI.toast(`Hoş geldin ${p.name}`);
    } else {
      this._fails=(this._fails||0)+1; this._pin='';
      if(this._fails>=5){ this._lockUntil=Date.now()+5*60e3; this._fails=0; }
      const d=$('pindots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake');
      [...d.children].forEach(x=>x.classList.remove('on')); $('pinerr').textContent='PIN yanlış';
    }
  },
  async pinServer(p){
    const pin=this._pin, d=$('pindots'); this._pin=''; d.classList.add('busy'); $('pinerr').textContent='';
    const fail=m=>{ d.classList.remove('busy','shake'); void d.offsetWidth; d.classList.add('shake'); [...d.children].forEach(x=>x.classList.remove('on')); $('pinerr').textContent=m; };
    try{
      const r=await Remote.rpc('enter_profile',{p_profile:p.id,p_pin:pin});
      if(!r.ok) return fail(r.error||'PIN yanlış');
      this.state.profileId=p.id; await Remote.load(); Remote.live();
      if(r.must_change){ this.state.profileId=null; return this.newPinFlow(p,true); }
      this.enterDone(p);
    }catch(e){ fail(e.message||'Bağlantı hatası'); }
  },
  enterDone(p){ this.state.profileId=p.id; this.state.tab='home'; this.state.staff='all'; this.state.day=today(); UI.close(); this.render(); window.scrollTo({top:0}); UI.toast(`Hoş geldin ${p.name}`); },
  /* Kendi PIN'ini belirleme (ilk giriş ya da menüden) */
  newPinFlow(p,first){
    this._np={id:p.id,step:1,a:'',first}; this._pin='';
    UI.sheet(`<div class="pinbox"><span class="pk-av ${p.role}" style="margin:6px auto 10px">${face(p)}</span>
      <h2 style="text-align:center" id="nptitle">Kendi PIN'ini belirle</h2>
      <p class="muted small" style="text-align:center;max-width:280px" id="npsub">${first?'Sana verilen geçici PIN ile girdin. Sadece senin bileceğin 4 haneli yeni bir PIN seç.':'Yeni 4 haneli PIN\'ini gir.'}</p>
      <div class="pindots" id="pindots">${'<i></i>'.repeat(4)}</div><div class="pinerr" id="pinerr"></div>
      <div class="pinpad">${[1,2,3,4,5,6,7,8,9,'',0,'⌫'].map(k=>k===''?'<span></span>':`<button onclick="App.newPinKey('${k}')">${k}</button>`).join('')}</div></div>`);
  },
  newPinKey(k){
    const n=this._np; if(k==='⌫') this._pin=this._pin.slice(0,-1); else if(this._pin.length<4) this._pin+=k;
    const dots=$('pindots'); [...dots.children].forEach((d,i)=>d.classList.toggle('on',i<this._pin.length));
    if(this._pin.length<4) return;
    const err=m=>{ this._pin=''; dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake'); [...dots.children].forEach(x=>x.classList.remove('on')); $('pinerr').textContent=m; };
    if(n.step===1){
      const v=this._pin;
      if(/^(\d)\1{3}$/.test(v)||['1234','4321','0123','9876','2580'].includes(v)) return err('Bu PIN tahmin edilmesi çok kolay, başka bir PIN seç');
      if(S().profiles.some(x=>x.id!==n.id && x.pin===v)) return err('Bu PIN kullanılamaz, başka bir PIN seç');
      n.a=v; n.step=2; this._pin=''; [...dots.children].forEach(x=>x.classList.remove('on')); $('pinerr').textContent='';
      $('nptitle').textContent='Tekrar gir'; $('npsub').textContent='Aynı PIN\'i bir kez daha gir.'; return;
    }
    if(this._pin!==n.a){ n.step=1; n.a=''; $('nptitle').textContent="Kendi PIN'ini belirle"; $('npsub').textContent='İki PIN aynı değil, baştan seç.'; return err(''); }
    const p=S().profiles.find(x=>x.id===n.id);
    if(SERVER){ const v=n.a; this._pin=''; dots.classList.add('busy');
      Remote.rpc('set_own_pin',{p_new:v}).then(r=>{ dots.classList.remove('busy');
        if(!r.ok){ n.step=1; n.a=''; $('nptitle').textContent="Kendi PIN'ini belirle"; $('npsub').textContent='Başka bir PIN seç.'; return err(r.error); }
        this._np=null; if(n.first) this.enterDone(p); else { UI.close(); } UI.toast("PIN'in kaydedildi. Artık sadece sen biliyorsun.");
      }).catch(e=>{ dots.classList.remove('busy'); err(e.message); }); return; }
    p.pin=n.a; p.mustChange=false; DB.save();
    this._np=null; this._pin=''; UI.close();
    if(n.first){ this.state.profileId=p.id; this.state.tab='home'; this.state.staff='all'; this.render(); window.scrollTo({top:0}); }
    UI.toast('PIN\'in kaydedildi. Artık sadece sen biliyorsun.');
  },
  async logout(){ UI.close(); if(SERVER){ try{ await Remote.rpc('leave_profile'); }catch(e){} Remote.stop(); } this.state.profileId=null; this.render(); window.scrollTo({top:0}); },
  signOutAsk(){ UI._yes=async()=>{ await Remote.signOut(); location.reload(); };
    UI.sheet(`<h2>Çıkış yapılsın mı?</h2><p class="muted" style="margin:6px 0 10px">Tekrar girmek için dükkânın kullanıcı adı ve şifresi gerekecek.</p><button class="btn danger" onclick="UI.close();UI._yes()">Çıkış Yap</button><button class="btn" onclick="UI.close()">Vazgeç</button>`); },
  menu(){
    const me=this.me(); if(!me) return;
    UI.sheet(`<div class="flex" style="display:flex;align-items:center;gap:12px;margin-top:4px"><span class="pk-av ${me.role}" style="width:52px;height:52px;font-size:17px">${face(me)}</span>
      <div><h2 style="margin:0">${esc(me.name)}</h2><span class="muted small">${me.role==='owner'?'Dükkân sahibi':'Berber'} · ${esc(S().settings.shop)}</span></div></div>
      <div style="height:8px"></div>${me.role==='owner'?`<button class="btn" onclick="App.settings()">Ayarlar</button>`:''}
      <button class="btn" style="margin-top:12px" onclick="App.newPinFlow(App.me(),false)">PIN'imi Değiştir</button>
      <button class="btn solid" style="margin-top:12px" onclick="App.logout()">Profil Değiştir</button>
      ${SERVER&&Remote.st?.admin?`<button class="btn" style="margin-top:12px" onclick="App.showAdmin()">Yönetim Paneli</button>`:''}`);
  },

  me(){ return S().profiles.find(p=>p.id===this.state.profileId)||null; },
  isOwner(){ return this.me()?.role==='owner'; },

  render(){
    if(SERVER && !Remote.ready) return;
    const st=S().settings, me=this.me();
    $('brandName').textContent=st.shop; if(!$('brandMark').innerHTML) $('brandMark').innerHTML=MARK;
    document.body.classList.toggle('locked',!me);
    document.body.classList.toggle('staffmode',!!me && me.role!=='owner');
    if(!me){ $('view').innerHTML=Views.picker(); return; }
    if(!this.isOwner() && !['home','kazanc'].includes(this.state.tab)) this.state.tab='home';
    if(this.isOwner() && this.state.tab==='kazanc') this.state.tab='home';
    $('view').innerHTML=Views[this.state.tab]();
    document.querySelectorAll('.dock .tab').forEach(b=>b.classList.toggle('on',b.dataset.tab===this.state.tab));
    this.onScroll(); this.countUp(); this.bindSwipes(); this.pushRefresh();
    if(this.state.tab==='home') this.initHero();
  },
  go(tab){
    if(!this.isOwner() && !['home','kazanc'].includes(tab)) return UI.toast('Bu bölüm sadece dükkân sahibine açık');
    if(tab===this.state.tab) return window.scrollTo({top:0,behavior:'smooth'});
    this.transition(()=>{ this.state.tab=tab; this.state.ko=0; this.render(); window.scrollTo({top:0}); });
  },
  /* Ekranlar arası yumuşak geçiş (destekleyen tarayıcıda View Transitions, diğerlerinde CSS) */
  transition(fn){ if(document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(fn); else fn(); },
  countUp(){
    document.querySelectorAll('.big,.kpi b,.slide h2').forEach(el=>{
      const m=el.textContent.match(/^([\d.]+) ₺$/); if(!m) return; const to=+m[1].replace(/\./g,''); if(to<10) return;
      const t0=performance.now(), d=650; const step=t=>{ const k=Math.min(1,(t-t0)/d), e=1-Math.pow(1-k,3); el.textContent=tl(to*e); if(k<1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  },
  setDay(d){ this.transition(()=>{ this.state.day=d; this.render(); }); },
  async pushRefresh(){
    const b=$('pushbtn'); if(!b) return;
    const st=await Push.state(); this._pushState=st;
    const t={on:'✓ Bildirimler açık', off:'Bildirimleri Aç', browser:'Önce ana ekrana ekle', unsupported:'Bu telefon desteklemiyor', demo:'Bildirimleri Aç'};
    b.textContent=t[st]||'Bildirimleri Aç'; b.classList.toggle('solid',st==='off'); b.classList.toggle('on',st==='on');
  },
  async pushToggle(){
    const st=this._pushState;
    if(st==='browser') return UI.sheet(`<h2>Önce ana ekrana ekle</h2><p class="muted" style="margin:8px 0 4px;line-height:1.5">iPhone'da bildirimler, uygulama ana ekrana eklendiğinde çalışır.</p>
      <div class="group"><div class="row"><div class="f"><b>1. Safari'de Paylaş simgesine dokun</b><span>Kare ve yukarı ok</span></div></div>
        <div class="row"><div class="f"><b>2. Ana Ekrana Ekle'yi seç</b><span>Listeyi aşağı kaydırman gerekebilir</span></div></div>
        <div class="row"><div class="f"><b>3. Ana ekrandaki ikondan aç</b><span>Sonra buradan bildirimleri aç</span></div></div></div>`);
    if(st==='unsupported') return UI.toast('Bildirimler için iOS 16.4 veya üstü gerekiyor','err');
    if(st==='on'){ UI._yes=async()=>{ await Push.disable(); this.pushRefresh(); UI.toast('Bu telefonda bildirimler kapatıldı'); };
      return UI.sheet(`<h2>Bildirimler kapatılsın mı?</h2><p class="muted" style="margin:6px 0 10px">Bu telefona sabah özeti ve hatırlatma gelmeyecek.</p><button class="btn danger" onclick="UI.close();UI._yes()">Kapat</button><button class="btn" onclick="UI.close()">Vazgeç</button>`); }
    const b=$('pushbtn'); if(b){ b.disabled=true; b.textContent='Açılıyor…'; }
    try{ await Push.enable(); UI.toast('Bildirimler açıldı'); }catch(e){ UI.toast(e.message,'err'); }
    if(b) b.disabled=false; this.pushRefresh();
  },
  setView(v){ this.transition(()=>{ this.state.view=v; this.render(); }); },
  /* Satırı sola kaydırınca hızlı eylemler (iOS Mail gibi) */
  bindSwipes(){
    document.querySelectorAll('.sw').forEach(sw=>{
      const row=sw.querySelector('.appt'), W=216; let x0=null,y0=null,dx=0,base=0,mode=null;
      const set=(x,anim)=>{ row.style.transition=anim?'transform .35s cubic-bezier(.16,1,.3,1)':'none'; row.style.transform=`translateX(${x}px)`; };
      row.addEventListener('touchstart',e=>{ document.querySelectorAll('.sw.open').forEach(o=>{ if(o!==sw){ o.classList.remove('open'); o.querySelector('.appt').style.transform=''; } });
        x0=e.touches[0].clientX; y0=e.touches[0].clientY; base=sw.classList.contains('open')?-W:0; dx=0; mode=null; },{passive:true});
      row.addEventListener('touchmove',e=>{ if(x0===null) return; const mx=e.touches[0].clientX-x0, my=e.touches[0].clientY-y0;
        if(!mode) mode=Math.abs(mx)>Math.abs(my)+4?'x':(Math.abs(my)>6?'y':null);
        if(mode==='x'){ dx=mx; set(Math.min(0,Math.max(-W-40,base+dx))); } },{passive:true});
      row.addEventListener('touchend',()=>{ if(x0===null) return;
        if(mode==='x'){ const open=base+dx<-W/2; sw.classList.toggle('open',open); set(open?-W:0,true); }
        x0=null; });
      row.addEventListener('click',()=>{ if(sw.classList.contains('open')){ sw.classList.remove('open'); set(0,true); return; } if(mode!=='x') App.editAppt(sw.dataset.id); });
    });
  },
  onScroll(){
    const t=$('top'), home=this.state.tab==='home', y=window.scrollY;
    t.classList.toggle('solid', !home || y>window.innerHeight*.45);
    const titles={kasa:'Kasa',veresiye:'Veresiye',kazanc:'Kazancım'}, small=!home && y>120 && this.me();
    t.classList.toggle('titled', !!small); $('topTitle').textContent=small?titles[this.state.tab]:'';
  },

  /* Vitrin kaydırma + otomatik geçiş */
  initHero(){
    const el=$('slides'), dots=[...$('dots').children]; clearInterval(this._auto);
    const bgs=[...$('herobg').children];
    const sync=()=>{ const i=Math.round(el.scrollLeft/el.clientWidth); dots.forEach((d,k)=>d.classList.toggle('on',k===i)); bgs.forEach((d,k)=>d.classList.toggle('on',k===i)); };
    el.addEventListener('scroll',sync,{passive:true});
    el.addEventListener('touchstart',()=>clearInterval(this._auto),{passive:true,once:true});
    this._auto=setInterval(()=>{ if(!document.body.contains(el)) return clearInterval(this._auto);
      const i=Math.round(el.scrollLeft/el.clientWidth), n=(i+1)%dots.length; el.scrollTo({left:n*el.clientWidth,behavior:'smooth'}); },6000);
    const on=$('dates')?.querySelector('.on'); on?.scrollIntoView({inline:'center',block:'nearest'});
  },

  /* ----- Randevu ----- */
  newAppt(time){
    const s=S().settings.services[0]||{n:'',p:0};
    const st=S().settings.staff, pre=!this.isOwner()?this.me().name:st.includes(this.state.staff)?this.state.staff:st[0]||'';
    this.apptForm({date:this.state.day,time:time||'',service:s.n,price:s.p,staff:pre,pay:'bekliyor'});
  },
  editAppt(id){
    const a=S().appointments.find(x=>x.id===id); if(!a) return;
    if(!this.isOwner() && a.staff!==this.me()?.name) return UI.toast('Bu randevu sana ait değil','err');
    const c=Q.customer(a.name), phone=a.phone||Q.phone(a.name);
    UI.sheet(`<div class="dt-hero" style="--ph:url('${photo(srvPhoto(a.service),900)}')">
        <span class="eyebrow">${dayLabel(a.date).toLocaleUpperCase('tr')} · ${esc(a.staff).toLocaleUpperCase('tr')}</span>
        <div class="dt-time">${a.time}</div><div class="dt-srv">${esc(a.service)} · ${tl(a.price)}</div></div>
      <button class="dt-cust" data-n="${esc(a.name)}" onclick="App.customer(this.dataset.n)"><span class="av">${initials(a.name)}</span>
        <div class="f"><b>${esc(a.name)}</b><span>${c.visits}. ziyaret${c.last&&c.last!==a.date?' · son: '+short(c.last):''}${c.debt>0?' · borç '+tl(c.debt):''}</span></div><span class="chev">${icon('right')}</span></button>
      <div class="glabel">ÖDEME</div>
      <div class="paygrid">${[['nakit','cash','Nakit'],['kart','card','Kart'],['veresiye','book','Veresiye']].map(([v,ic,l])=>`<button class="${a.pay===v?'on':''} ${v}" onclick="App.quickPay('${a.id}','${v}',true)">${icon(ic)}<span>${l}</span></button>`).join('')}</div>
      ${a.pay!=='bekliyor'?`<button class="linkbtn" onclick="App.quickPay('${a.id}','bekliyor',true)">Ödemeyi geri al</button>`:''}
      <div class="actions">
        <button onclick="App.waCustomer('${a.id}')">${icon('wa')}<span>WhatsApp</span></button>
        ${phone?`<a href="tel:${esc(phone.replace(/\s/g,''))}">${icon('phone')}<span>Ara</span></a>`:`<button onclick="App.apptForm(S().appointments.find(x=>x.id==='${a.id}'))">${icon('phone')}<span>Numara ekle</span></button>`}
        <button onclick="App.apptForm(S().appointments.find(x=>x.id==='${a.id}'))">${icon('edit')}<span>Düzenle</span></button>
        <button class="danger" onclick="App.delAppt('${a.id}')">${icon('trash')}<span>Sil</span></button>
      </div>`,'detail');
  },
  /* Hızlı ödeme: listeden kaydırarak ya da detaydan tek dokunuş */
  quickPay(id,pay,reopen){
    const a=S().appointments.find(x=>x.id===id); if(!a) return;
    a.pay=pay; DB.save();
    UI.toast(pay==='bekliyor'?'Ödeme geri alındı':`${a.name} · ${tl(a.price)} ${pay==='veresiye'?'veresiyeye yazıldı':pay==='kart'?'kartla ödendi':'nakit ödendi'}`);
    if(reopen){ this.render(); this.editAppt(id); } else { this.render(); }
  },
  customer(name){
    const c=Q.customer(name), phone=Q.phone(name);
    UI.sheet(`<div class="cu-head"><span class="cu-av">${initials(name)}</span><h2>${esc(name)}</h2><span class="muted small">${phone?fmtPhone(phone):'Telefon kayıtlı değil'}</span></div>
      <div class="stats3"><div><b>${c.visits}</b><span>Ziyaret</span></div><div><b>${tl(c.spent)}</b><span>Toplam</span></div><div><b class="${c.debt>0?'amb':''}">${tl(c.debt)}</b><span>Borç</span></div></div>
      <div class="actions two">
        <button data-n="${esc(name)}" onclick="WA.open(Q.phone(this.dataset.n),'Merhaba '+this.dataset.n.split(' ')[0]+',')">${icon('wa')}<span>WhatsApp</span></button>
        ${phone?`<a href="tel:${esc(phone.replace(/\s/g,''))}">${icon('phone')}<span>Ara</span></a>`:`<button disabled>${icon('phone')}<span>Ara</span></button>`}
      </div>
      <div class="glabel">GEÇMİŞ</div>
      <div class="group">${c.list.map(a=>`<div class="row" onclick="App.editAppt('${a.id}')"><div class="thumb sm" style="background-image:url('${photo(srvPhoto(a.service),120)}')"></div><div class="f"><b>${esc(a.service)}</b><span>${short(a.date)} · ${a.time} · ${esc(a.staff)}</span></div><div style="text-align:right"><div class="v">${tl(a.price)}</div><span class="st ${a.pay}">${a.pay==='bekliyor'?'Bekliyor':cap(a.pay)}</span></div></div>`).join('')}</div>`);
  },
  apptForm(a){
    const isNew=!a.id, sv=[...S().settings.services];
    if(a.service && !sv.some(s=>s.n===a.service)) sv.push({n:a.service,p:a.price});
    this._f={id:a.id||'', service:a.service||sv[0]?.n, price:a.price??sv[0]?.p??0, staff:a.staff, date:a.date||this.state.day, time:a.time||'', pay:a.pay||'bekliyor'};
    const staffList=this.isOwner()?S().settings.staff:[this.me().name], T=today();
    const days=Array.from({length:14},(_,i)=>addDays(T,i)); if(!days.includes(this._f.date)) days.unshift(this._f.date);
    UI.sheet(`<h2>${isNew?'Yeni Randevu':'Randevuyu Düzenle'}</h2>
      <div class="fgroup">
        <div class="frow"><span class="fl">Müşteri</span><input id="f_name" value="${esc(a.name||'')}" placeholder="Ad Soyad" autocomplete="off" oninput="App.suggest()"></div>
        <div id="f_sug" class="sug"></div>
        <div class="frow"><span class="fl">Telefon</span><input id="f_phone" type="tel" inputmode="tel" placeholder="05xx xxx xx xx" value="${esc(a.phone||Q.phone(a.name))}"></div>
      </div>
      <div class="glabel">HİZMET</div>
      <div class="srvpick" id="f_srv">${sv.map(s=>`<button class="${s.n===this._f.service?'on':''}" data-n="${esc(s.n)}" data-p="${s.p}" onclick="App.fSrv(this)" style="--ph:url('${photo(srvPhoto(s.n),300)}')"><b>${esc(s.n)}</b><span>${tl(s.p)}</span></button>`).join('')}</div>
      ${staffList.length>1?`<div class="glabel">BERBER</div><div class="staffpick" id="f_staff">${staffList.map(s=>`<button class="${s===this._f.staff?'on':''}" data-s="${esc(s)}" onclick="App.fStaff(this)"><span class="av">${face(profileOf(s)||{name:s})}</span>${esc(s)}</button>`).join('')}</div>`:''}
      <div class="glabel">GÜN</div>
      <div class="daypick" id="f_days">${days.map(d=>`<button class="${d===this._f.date?'on':''}" data-d="${d}" onclick="App.fDay(this)"><small>${D(d).toLocaleDateString('tr-TR',{weekday:'short'}).replace('.','')}</small><b>${D(d).getDate()}</b></button>`).join('')}</div>
      <div class="glabel">SAAT</div>
      <div class="slotpick" id="f_slots"></div>
      <div class="fgroup" style="margin-top:12px">
        <div class="frow"><span class="fl">Başka saat</span><input id="f_time" type="time" value="${this._f.time}" onchange="App._f.time=this.value;App.fSlots()"></div>
        <div class="frow"><span class="fl">Ücret</span><input id="f_price" type="number" inputmode="numeric" value="${this._f.price}"><span class="muted">₺</span></div>
      </div>
      ${isNew?'':`<div class="glabel">ÖDEME</div>${UI.segment('f_pay',[['bekliyor','Bekliyor'],['nakit','Nakit'],['kart','Kart'],['veresiye','Veresiye']],this._f.pay)}`}
      <button class="btn solid" style="margin-top:22px" onclick="App.saveAppt('${a.id||''}')">${isNew?'Randevuyu Oluştur':'Kaydet'}</button>`,'form');
    this.fSlots();
  },
  suggest(){
    const v=L($('f_name').value.trim()), box=$('f_sug'); if(!v){ box.innerHTML=''; return; }
    const m=Q.names().filter(n=>L(n).includes(v)&&L(n)!==v).slice(0,4);
    box.innerHTML=m.map(n=>`<button data-n="${esc(n)}" onclick="$('f_name').value=this.dataset.n;$('f_phone').value=Q.phone(this.dataset.n)||$('f_phone').value;$('f_sug').innerHTML=''"><span class="av">${initials(n)}</span>${esc(n)}</button>`).join('');
  },
  fSrv(b){ UI.pick(b); this._f.service=b.dataset.n; this._f.price=+b.dataset.p; $('f_price').value=b.dataset.p; },
  fStaff(b){ UI.pick(b); this._f.staff=b.dataset.s; this.fSlots(); },
  fDay(b){ UI.pick(b); this._f.date=b.dataset.d; this.fSlots(); },
  fSlots(){
    const f=this._f, now=nowTime(), taken=new Set(S().appointments.filter(x=>x.date===f.date&&x.staff===f.staff&&x.id!==f.id).map(x=>x.time));
    const sl=Q.slots().filter(s=>f.date!==today()||s>=now);
    $('f_slots').innerHTML=sl.map(s=>`<button class="${s===f.time?'on':''} ${taken.has(s)?'busy':''}" ${taken.has(s)?'disabled':''} onclick="App._f.time='${s}';$('f_time').value='${s}';App.fSlots()">${s}</button>`).join('') || '<span class="muted small">Bu gün için uygun saat kalmadı</span>';
  },
  srvPrice(){ const s=S().settings.services.find(x=>x.n===$('f_srv').value); if(s) $('f_price').value=s.p; },
  fillPhone(){ const p=Q.phone($('f_name').value); if(p && !$('f_phone').value) $('f_phone').value=p; },
  saveAppt(id){
    const f=this._f, name=Q.match($('f_name').value); if(!name) return UI.toast('Müşteri adını yaz','err');
    const time=f.time||$('f_time').value; if(!time) return UI.toast('Saat seç','err');
    const a={name, phone:$('f_phone').value.trim(), date:f.date, time, service:f.service, price:+$('f_price').value||0, staff:f.staff||S().settings.staff[0], pay:UI.seg('f_pay')||f.pay||'bekliyor'};
    Q.setPhone(name,a.phone);
    const i=S().appointments.findIndex(x=>x.id===id);
    if(i>=0) S().appointments[i]={...S().appointments[i],...a}; else S().appointments.push({id:uid(),...a});
    DB.save(); UI.close(); this.state.day=a.date; this.render(); UI.toast(`${dayLabel(a.date)} ${a.time} · ${a.name}`);
  },
  delAppt(id){ UI.ask('Randevu silinecek.',()=>{ S().appointments=S().appointments.filter(a=>a.id!==id); DB.save(); this.render(); UI.toast('Randevu silindi'); }); },
  waCustomer(id){
    const a=S().appointments.find(x=>x.id===id); if(!a) return;
    WA.open(a.phone||Q.phone(a.name), `Merhaba ${a.name.split(' ')[0]},\n${S().settings.shop} randevunuz: ${longDate(a.date)} saat ${a.time} — ${a.service}.\nGörüşmek üzere ✂️`);
  },

  payStaff(name){
    const o=Math.max(0,Q.owed(name));
    UI.sheet(`<h2>${esc(name)} · Ödeme</h2><p class="muted small">Ödenmemiş payı: ${tl(o)}</p>
      <label class="field"><span>TUTAR (₺)</span><input id="ps_amt" type="number" inputmode="numeric" value="${o||''}"></label>
      <label class="field"><span>ŞEKİL</span>${UI.segment('ps_m',[['nakit','Nakit'],['kart','Havale / Kart']],'nakit')}</label>
      <button class="btn solid" style="margin-top:22px" data-n="${esc(name)}" onclick="App.savePayStaff(this.dataset.n)">Ödedim</button>`);
  },
  savePayStaff(name){
    const a=+$('ps_amt').value; if(!a) return UI.toast('Tutarı yaz');
    Act.tx('out',a,'Hakediş · '+name,'hakedis',UI.seg('ps_m')||'nakit',name); UI.close(); this.render(); UI.toast(`${name}'e ${tl(a)} ödendi`);
  },
  /* ----- Kasa ----- */
  range(){
    const T=today(), {km,ko}=this.state;
    if(km==='gun'){ const d=addDays(T,ko); return [d,d,dayLabel(d)]; }
    if(km==='hafta'){ const dow=(D(T).getDay()+6)%7, mon=addDays(T,-dow+ko*7); return [mon,addDays(mon,6),ko===0?'Bu Hafta':ko===-1?'Geçen Hafta':'Hafta']; }
    const d=D(T); d.setDate(1); d.setMonth(d.getMonth()+ko); const e=new Date(d); e.setMonth(e.getMonth()+1); e.setDate(0);
    return [ymd(d),ymd(e),cap(d.toLocaleDateString('tr-TR',{month:'long',year:'numeric'}))];
  },
  kasaMode(k){ Object.assign(this.state,{km:k,ko:0}); this.render(); },
  kasaShift(n){ this.state.ko=Math.min(0,this.state.ko+n); this.render(); },
  txForm(type){
    const cats={genel:'Genel',malzeme:'Malzeme',fatura:'Fatura',kira:'Kira',maas:'Maaş'};
    UI.sheet(`<h2>${type==='in'?'Para Girdi':'Para Çıktı'}</h2>
      <label class="field"><span>TUTAR (₺)</span><input id="t_amt" type="number" inputmode="numeric" placeholder="0"></label>
      <label class="field"><span>AÇIKLAMA</span><input id="t_desc" placeholder="${type==='in'?'Ürün satışı, bahşiş':'Elektrik faturası, malzeme'}"></label>
      ${type==='out'?`<label class="field"><span>TÜR</span><select id="t_cat">${Object.entries(cats).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>`:''}
      <label class="field"><span>ÖDEME ŞEKLİ</span>${UI.segment('t_m',[['nakit','Nakit'],['kart','Kart']],'nakit')}</label>
      <button class="btn solid" style="margin-top:22px" onclick="App.saveTx('${type}')">Kaydet</button>`);
  },
  saveTx(type){
    const amount=+$('t_amt').value; if(!amount) return UI.toast('Tutarı yaz');
    const cat=type==='out'?$('t_cat').value:'genel';
    Act.tx(type,amount,$('t_desc').value.trim()||(type==='in'?'Para girdi':cap(cat)),cat,UI.seg('t_m')||'nakit');
    UI.close(); this.render(); UI.toast('Kaydedildi');
  },
  delTx(id){ UI.ask('Bu kasa kaydı silinecek.',()=>{ S().tx=S().tx.filter(t=>t.id!==id); DB.save(); this.render(); }); },

  /* ----- Veresiye ----- */
  person(i){
    const b=this._B[i]; if(!b) return; const k=L(b.name); this._p=b.name;
    const h=[...S().appointments.filter(a=>a.pay==='veresiye'&&L(a.name)===k).map(a=>({d:a.date,t:a.service,v:a.price})),
             ...S().debts.filter(d=>L(d.name)===k).map(d=>({d:d.date,t:d.kind==='odeme'?'Ödeme':(d.desc||'Veresiye'),v:d.kind==='odeme'?-d.amount:d.amount}))].sort((x,y)=>y.d.localeCompare(x.d));
    UI.sheet(`<span class="eyebrow" style="margin-top:6px">TOPLAM BORÇ</span><h2>${esc(b.name)}</h2><div class="big amb" style="font-size:44px">${tl(b.bal)}</div>
      <div class="btnrow"><button class="btn solid" onclick="App.debtForm('odeme',App._p,${b.bal})">Ödeme Aldım</button><button class="btn" onclick="App.debtForm('borc',App._p)">Veresiye Ekle</button></div>
      <button class="btn wa" onclick="App.waDebt()">${icon('wa')} Nazikçe hatırlat</button>
      <div class="glabel">GEÇMİŞ</div>
      <div class="group">${h.map(x=>`<div class="row"><div class="f"><b>${esc(x.t)}</b><span>${short(x.d)}</span></div><div class="v ${x.v<0?'pos':'amb'}">${x.v<0?'−':'+'}${tl(Math.abs(x.v))}</div></div>`).join('')}</div>`);
  },
  waDebt(){ const n=this._p; WA.open(Q.phone(n), `Merhaba ${n.split(' ')[0]},\n${S().settings.shop} hesabınızda ${tl(Q.balanceOf(n))} bulunuyor. Uygun olduğunuzda uğrarsanız seviniriz. İyi günler.`); },
  debtForm(kind,name='',amt=''){
    UI.sheet(`<h2>${kind==='borc'?'Veresiye Yaz':'Ödeme Aldım'}</h2>
      <label class="field"><span>KİŞİ</span><input id="d_name" list="dl2" value="${esc(name)}" placeholder="Ad Soyad" autocomplete="off"></label>
      <datalist id="dl2">${Q.names().map(n=>`<option value="${esc(n)}">`).join('')}</datalist>
      <label class="field"><span>TUTAR (₺)</span><input id="d_amt" type="number" inputmode="numeric" value="${amt}" placeholder="0"></label>
      ${kind==='borc'?'<label class="field"><span>NOT</span><input id="d_desc" placeholder="Saç kesimi, ürün"></label>':`<label class="field"><span>ÖDEME ŞEKLİ</span>${UI.segment('d_m',[['nakit','Nakit'],['kart','Kart']],'nakit')}</label>`}
      <button class="btn solid" style="margin-top:22px" onclick="App.saveDebt('${kind}')">Kaydet</button>`);
  },
  saveDebt(kind){
    const name=Q.match($('d_name').value), amount=+$('d_amt').value;
    if(!name||!amount) return UI.toast('Kişi ve tutarı yaz');
    Act.debt(kind,name,amount,kind==='borc'?$('d_desc').value.trim():'',kind==='odeme'?UI.seg('d_m'):'nakit');
    UI.close(); this.state.tab='veresiye'; this.render(); UI.toast('Kaydedildi');
  },
  delDebt(id){ UI.ask('Bu veresiye kaydı silinecek.',()=>{ S().debts=S().debts.filter(d=>d.id!==id); DB.save(); this.render(); }); },

  /* ----- Ayarlar ----- */
  settings(){
    const s=S().settings, n=s.notify;
    UI.sheet(`<h2>Ayarlar</h2>
      <div class="glabel">ÇALIŞANLAR VE PIN'LER</div>
      <div class="group">${S().profiles.map((p,i)=>`<div class="row"><span class="av">${face(p)}</span><div class="f"><b>${esc(p.name)}</b><span>${p.role==='owner'?'Dükkân sahibi':'Berber · %'+(p.rate??50)}</span></div><button class="mini" onclick="App.profileForm(${i})">Düzenle</button></div>`).join('')}
        <div class="row" onclick="App.profileForm(-1)"><span class="av">+</span><div class="f"><b>Çalışan ekle</b></div></div></div>
      <div class="glabel">ÇALIŞMA SAATLERİ</div>
      <div class="group">
        <div class="row"><div class="f"><b>Açılış</b></div><input id="s_open" type="time" value="${s.open}"></div>
        <div class="row"><div class="f"><b>Kapanış</b></div><input id="s_close" type="time" value="${s.close}"></div>
      </div>
      <div class="glabel">HİZMETLER VE FİYATLAR</div>
      <div class="group" id="s_srv">${s.services.map(x=>`<div class="row"><input class="sn" value="${esc(x.n)}" style="text-align:left;max-width:none;flex:1"><input class="sp" type="number" inputmode="numeric" value="${x.p}" style="width:80px"><span class="muted">₺</span></div>`).join('')}
        <div class="row"><input class="sn" placeholder="+ Yeni hizmet" style="text-align:left;max-width:none;flex:1"><input class="sp" type="number" inputmode="numeric" placeholder="0" style="width:80px"><span class="muted">₺</span></div></div>
      <div class="glabel">BİLDİRİMLER</div>
      <div class="group">
        <div class="row"><div class="f"><b>Sabah özeti</b></div><input id="n_morning" type="time" value="${n.morning}"></div>
        <div class="row"><div class="f"><b>Hatırlatma</b></div><select id="n_before">${[30,60,90,120].map(m=>`<option value="${m}" ${+n.before===m?'selected':''}>${m} dk önce</option>`).join('')}</select></div>
      </div>
      <button class="btn solid" style="margin-top:22px" onclick="App.saveSettings()">Kaydet</button>
      <div class="glabel">VERİ</div>
      <button class="btn" onclick="App.backup()">Yedek İndir</button>
      ${SERVER?'':'<button class="btn danger" onclick="App.wipe()">Tüm Kayıtları Sil</button>'}
      <p class="credit">Görseller: Unsplash</p>`);
  },
  pickPhoto(inp){
    const f=inp.files?.[0]; if(!f) return;
    const img=new Image(); img.onload=()=>{ const c=document.createElement('canvas'), s=256; c.width=c.height=s;
      const m=Math.min(img.width,img.height), x=c.getContext('2d'); x.drawImage(img,(img.width-m)/2,(img.height-m)/2,m,m,0,0,s,s);
      this._photo=c.toDataURL('image/jpeg',.82); $('p_face').innerHTML=`<img src="${this._photo}" alt="">`; URL.revokeObjectURL(img.src); };
    img.src=URL.createObjectURL(f);
  },
  profileForm(i){
    this._photo=null;
    const p=i>=0?S().profiles[i]:{name:'',role:'staff'};
    UI.sheet(`<h2>${i>=0?esc(p.name):'Yeni Çalışan'}</h2>
      <div class="photopick"><span class="pk-av ${p.role||'staff'}" id="p_face">${face(p.name?p:{name:'+'})}</span>
        <label class="mini" style="display:inline-grid;place-items:center">Fotoğraf seç<input type="file" accept="image/*" hidden onchange="App.pickPhoto(this)"></label></div>
      <label class="field"><span>AD</span><input id="p_name" value="${esc(p.name)}" placeholder="Kerem"></label>
      ${p.role!=='owner'?`<label class="field"><span>YÜZDE (yaptığı işten alacağı pay, maaşlıysa 0)</span><input id="p_rate" type="number" inputmode="numeric" min="0" max="100" value="${p.rate??50}"></label>`:''}
      <label class="field"><span>${i>=0?'GEÇİCİ PIN VER (unuttuysa; boş bırakırsan değişmez)':'GEÇİCİ PIN (4 hane)'}</span><input id="p_pin" type="password" inputmode="numeric" maxlength="4" placeholder="••••"></label>
      <p class="muted small" style="margin:10px 4px 0">Çalışan bu geçici PIN'le ilk girdiğinde kendi PIN'ini belirleyecek. Senin verdiğin PIN o andan sonra çalışmaz.</p>
      <button class="btn solid" style="margin-top:18px" onclick="App.saveProfile(${i})">Kaydet</button>
      ${i>=0&&p.role!=='owner'?`<button class="btn danger" onclick="App.delProfile(${i})">Çalışanı Sil</button>`:''}`);
  },
  saveProfile(i){
    const name=cap($('p_name').value.trim()), pin=$('p_pin').value.trim(), rate=$('p_rate')?Math.max(0,Math.min(100,+$('p_rate').value||0)):undefined;
    if(!name) return UI.toast('Adı yaz');
    if(pin && !/^\d{4}$/.test(pin)) return UI.toast('PIN 4 rakam olmalı');
    if(S().profiles.some((x,k)=>k!==i && L(x.name)===L(name))) return UI.toast('Bu isimde çalışan var');
    if(SERVER) return this.saveProfileServer(i,name,pin,rate);
    if(i<0){ if(!pin) return UI.toast('Geçici PIN belirle'); S().profiles.push({id:uid(),name,role:'staff',pin,mustChange:true,rate:rate??50,...(this._photo?{photo:this._photo}:{})}); }
    else { const p=S().profiles[i], old=p.name; p.name=name; if(rate!==undefined) p.rate=rate; if(this._photo) p.photo=this._photo; if(pin){ p.pin=pin; p.mustChange=(p.id!==this.state.profileId); }
      if(old!==name){ S().appointments.forEach(a=>{ if(a.staff===old) a.staff=name; }); S().tx.forEach(t=>{ if(t.who===old) t.who=name; }); } }
    DB.syncStaff(); DB.save(); UI.toast('Kaydedildi'); this.settings();
  },
  async saveProfileServer(i,name,pin,rate){
    const p=i>=0?S().profiles[i]:null, old=p?.name;
    if(i<0 && !pin) return UI.toast('Geçici PIN belirle','err');
    try{
      const id=await Remote.rpc('save_profile',{p_id:p?.id||null,p_name:name,p_pin:pin||null,p_role:p?.role||'staff',p_rate:rate??null});
      if(this._photo) await Remote.rpc('set_profile_photo',{p_id:id,p_photo:this._photo});
      await Remote.refresh();
      if(old && old!==name){ S().appointments.forEach(a=>{ if(a.staff===old) a.staff=name; }); DB.save(); }
      UI.toast('Kaydedildi'); this.settings();
    }catch(e){ UI.toast(e.message,'err'); }
  },
  delProfile(i){
    if(SERVER){ const p=S().profiles[i]; UI._yes=async()=>{ try{ await Remote.rpc('delete_profile',{p_id:p.id}); await Remote.refresh(); this.settings(); UI.toast('Silindi'); }catch(e){ UI.toast(e.message,'err'); } };
      return UI.sheet(`<h2>Emin misin?</h2><p class="muted" style="margin:6px 0 10px">${esc(p.name)} silinecek. Randevuları kalır.</p><button class="btn danger" onclick="UI._yes()">Evet, sil</button><button class="btn" onclick="App.settings()">Vazgeç</button>`); } const p=S().profiles[i]; UI.ask(`${p.name} silinecek. Randevuları kalır.`,()=>{ S().profiles.splice(i,1); DB.syncStaff(); DB.save(); this.settings(); }); },
  saveSettings(){
    const s=S().settings;
    s.open=$('s_open').value||'09:00'; s.close=$('s_close').value||'21:00';
    s.services=[...document.querySelectorAll('#s_srv .row')].map(r=>({n:r.querySelector('.sn').value.trim(),p:+r.querySelector('.sp').value||0})).filter(x=>x.n);
    s.notify={...s.notify, morning:$('n_morning').value||'08:30', before:+$('n_before').value};
    if(SERVER){ Remote.rpc('save_shop_settings',{p_settings:{open:s.open,close:s.close,services:s.services},p_notify_phone:Remote.intl(s.notify.phone),p_morning:s.notify.morning,p_before:s.notify.before})
      .then(()=>{ UI.close(); this.render(); UI.toast('Ayarlar kaydedildi'); }).catch(e=>UI.toast(e.message,'err')); return; }
    DB.save(); UI.close(); this.render(); UI.toast('Ayarlar kaydedildi');
  },
  backup(){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([DB.export()],{type:'application/json'})); a.download=`berber-yedek-${today()}.json`; a.click(); },
  wipe(){ UI.ask('Bütün randevu, kasa ve veresiye kayıtları silinecek.',()=>{ DB.wipe(); this.render(); UI.toast('Kayıtlar silindi'); }); },

  /* ----- Açılış: giriş → dükkân → profil ----- */
  screen(html){ document.body.classList.add('locked'); document.body.classList.remove('staffmode'); $('view').innerHTML=html; window.scrollTo({top:0}); },
  async boot(){
    if(!SERVER) return this.render();
    this.screen(Views.splash());
    if(!window.supabase) return this.screen(Views.message('Bağlantı kurulamadı','İnternet bağlantınızı kontrol edip tekrar deneyin.'));
    Remote.init();
    if(Push.supported()) Push.reg().catch(()=>{});
    try{ if(!(await Remote.session())) return this.screen(Views.login()); await this.afterLogin(); }
    catch(e){ console.error(e); this.screen(Views.message('Bağlantı kurulamadı', e.message||'Sunucuya ulaşılamadı.')); }
  },
  async afterLogin(){
    try{ await Remote.rpc('leave_profile'); }catch(e){}              // her açılışta PIN sorulsun
    const st=await Remote.status();
    if(st.admin && !st.shop) return this.showAdmin();
    if(!st.shop) return this.screen(Views.message('Hesap tanımlı değil','Bu hesap henüz bir dükkâna bağlanmamış. Yöneticinizle iletişime geçin.'));
    if(!st.shop.active) return this.screen(Views.expired(st.shop));
    Remote.apply(st); this.state.profileId=null; this.render();
  },
  async doLogin(){
    const u=$('lg_u').value.trim(), pw=$('lg_p').value, b=$('lg_btn');
    if(!u||!pw){ $('lg_err').textContent='Kullanıcı adı ve şifreyi yaz'; return; }
    b.disabled=true; b.textContent='Giriş yapılıyor…'; $('lg_err').textContent='';
    try{ await Remote.login(u,pw); await this.afterLogin(); }
    catch(e){ b.disabled=false; b.textContent='Giriş Yap'; $('lg_err').textContent=/invalid/i.test(e.message)?'Kullanıcı adı ya da şifre yanlış':(e.message||'Giriş yapılamadı'); }
  },
  /* ----- Yönetim paneli işlemleri ----- */
  async showAdmin(){ UI.close(); try{ this._shops=await Remote.rpc('admin_shops'); this.screen(Views.admin(this._shops)); }catch(e){ UI.toast(e.message,'err'); } },
  adminNew(){
    UI.sheet(`<h2>Yeni Dükkân</h2>
      <div class="fgroup">
        <div class="frow"><span class="fl">Dükkân adı</span><input id="an_name" placeholder="Örnek Berber"></div>
        <div class="frow"><span class="fl">Kullanıcı adı</span><input id="an_user" autocapitalize="none" placeholder="ornekberber"></div>
        <div class="frow"><span class="fl">Sahip adı</span><input id="an_owner" placeholder="Murat"></div>
        <div class="frow"><span class="fl">Geçici PIN</span><input id="an_pin" inputmode="numeric" maxlength="4" placeholder="4 rakam"></div>
        <div class="frow"><span class="fl">Deneme (gün)</span><input id="an_days" type="number" inputmode="numeric" value="14"></div>
        <div class="frow"><span class="fl">Telefon</span><input id="an_tel" type="tel" placeholder="05xx xxx xx xx"></div>
      </div>
      <p class="muted small" style="margin:10px 4px 0">Kullanıcı adında küçük harf, rakam, nokta ve tire kullan. Türkçe karakter olmaz.</p>
      <button class="btn solid" style="margin-top:18px" onclick="App.adminCreate()">Dükkânı Aç</button>`);
  },
  async adminCreate(){
    const u=$('an_user').value.trim().toLowerCase();
    try{
      await Remote.rpc('admin_create_shop',{p_name:$('an_name').value.trim(),p_username:u,p_owner:cap($('an_owner').value.trim()||'Usta'),p_pin:$('an_pin').value.trim(),p_days:+$('an_days').value||14,p_notify:Remote.intl($('an_tel').value)});
      this._shops=await Remote.rpc('admin_shops'); this.screen(Views.admin(this._shops));
      UI.sheet(`<h2>Dükkân açıldı ✓</h2><p class="muted" style="margin:6px 0 12px">Son adım: giriş hesabını Supabase'de oluştur.</p>
        <div class="group"><div class="row"><div class="f"><b>Supabase › Authentication › Users › Add user</b><span>“Auto Confirm User” işaretli olsun</span></div></div>
          <div class="row"><div class="f"><span>E-posta</span><b class="sel">${esc(u)}@${CONFIG.domain}</b></div></div>
          <div class="row"><div class="f"><span>Şifre</span><b>Sen belirle, berbere ver</b></div></div></div>
        <p class="muted small" style="margin:10px 4px 0">Berber uygulamaya <b>${esc(u)}</b> kullanıcı adı ve bu şifreyle girer, sonra sahip profiline geçici PIN'le girip kendi PIN'ini belirler.</p>
        <button class="btn solid" style="margin-top:16px" onclick="UI.close()">Tamam</button>`);
    }catch(e){ UI.toast(e.message,'err'); }
  },
  async adminExt(i,days){
    const s=this._shops[i];
    const go=async()=>{ try{ const d=await Remote.rpc('admin_extend',{p_shop:s.id,p_days:days}); this._shops=await Remote.rpc('admin_shops'); this.screen(Views.admin(this._shops)); UI.toast(days?`${s.name}: ${short(d)} tarihine uzatıldı`:`${s.name} kapatıldı`); }catch(e){ UI.toast(e.message,'err'); } };
    if(days>0) return go();
    UI._yes=go; UI.sheet(`<h2>Abonelik kapatılsın mı?</h2><p class="muted" style="margin:6px 0 10px">${esc(s.name)} hemen "abonelik sona erdi" ekranına düşer. Veriler silinmez; uzatınca geri gelir.</p><button class="btn danger" onclick="UI.close();UI._yes()">Kapat</button><button class="btn" onclick="UI.close()">Vazgeç</button>`);
  },
  adminEdit(i){
    const s=this._shops[i];
    UI.sheet(`<h2>${esc(s.name)}</h2>
      <div class="fgroup"><div class="frow"><span class="fl">Dükkân adı</span><input id="ae_name" value="${esc(s.name)}"></div>
        <div class="frow"><span class="fl">Telefon</span><input id="ae_tel" type="tel" value="${esc(Remote.toPhone(s.notify_phone))}"></div>
        <div class="frow"><span class="fl">Not</span><input id="ae_note" value="${esc(s.note||'')}" placeholder="Ödeme bilgisi vb."></div></div>
      <button class="btn solid" style="margin-top:18px" onclick="App.adminSave(${i})">Kaydet</button>`);
  },
  async adminSave(i){ const s=this._shops[i];
    try{ await Remote.rpc('admin_update_shop',{p_shop:s.id,p_name:$('ae_name').value.trim(),p_notify:Remote.intl($('ae_tel').value),p_note:$('ae_note').value.trim()||null});
      UI.close(); this._shops=await Remote.rpc('admin_shops'); this.screen(Views.admin(this._shops)); UI.toast('Kaydedildi'); }catch(e){ UI.toast(e.message,'err'); } },
  adminPin(i){ const s=this._shops[i]; if(!s.owner) return UI.toast('Sahip profili yok','err');
    UI.sheet(`<h2>${esc(s.owner.name)} · PIN Sıfırla</h2><p class="muted small" style="margin:6px 0 0">Geçici PIN ver. İlk girişte kendi PIN'ini belirleyecek.</p>
      <div class="fgroup"><div class="frow"><span class="fl">Geçici PIN</span><input id="ap_pin" inputmode="numeric" maxlength="4" placeholder="4 rakam"></div></div>
      <button class="btn solid" style="margin-top:18px" onclick="App.adminPinSave(${i})">Sıfırla</button>`); },
  async adminPinSave(i){ const s=this._shops[i];
    try{ await Remote.rpc('admin_reset_pin',{p_profile:s.owner.id,p_pin:$('ap_pin').value.trim()}); UI.close(); UI.toast('PIN sıfırlandı'); }catch(e){ UI.toast(e.message,'err'); } },

  /* ----- Sesli komut ----- */
  voice(){
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    const ex=this.isOwner()?['Yarın saat üçte Ahmet saç sakal','Mehmet 300 lira verdi',"Hasan'a 200 lira veresiye yaz",'Bugün ne kadar kazandım','Kim ne kadar borçlu','Elektrik faturası 1240 lira']
                           :['Yarın saat üçte Ahmet saç sakal','Bugün kaç randevum var','Kerem randevusunu iptal et'];
    const o=document.createElement('div'); o.className='voice'; o.id='voice';
    o.innerHTML=`<button class="close" onclick="App.closeVoice()" aria-label="Kapat">${icon('x')}</button>
      <div class="vcenter">
        <button class="vmic" id="vmic" onclick="App.listen()"><svg viewBox="0 0 24 24" class="i"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>
        <div class="vtext" id="vtext">Ne yazayım?</div>
        <div class="vstatus" id="vstatus">${SR?'Mikrofona dokun ve konuş':'Bu tarayıcıda ses tanıma yok — klavyedeki 🎤 ile yazdırabilirsin'}</div>
        <div id="vreply"></div>
      </div>
      <div class="vex">${ex.map(e=>`<button data-c="${esc(e)}" onclick="$('vin').value=this.dataset.c;$('vin').focus()">${esc(e)}</button>`).join('')}</div>
      <div class="vin"><input id="vin" placeholder="ya da buraya yazın…" onkeydown="if(event.key==='Enter')App.runCmd()"><button onclick="App.runCmd()" aria-label="Gönder">${icon('send')}</button></div>`;
    document.body.appendChild(o);
  },
  closeVoice(){ try{ this._rec?.stop(); }catch(e){} $('voice')?.remove(); this.render(); },
  listen(){
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition; if(!SR) return UI.toast('Ses tanıma yok, yazarak dene');
    const r=this._rec=new SR(); r.lang='tr-TR'; r.interimResults=true; r.continuous=false;
    r.onstart=()=>{ $('vmic').classList.add('rec'); $('vstatus').textContent='Dinliyorum…'; };
    r.onresult=e=>{ const t=[...e.results].map(x=>x[0].transcript).join(''); $('vtext').textContent=t; if(e.results[e.results.length-1].isFinal) this.runCmd(t); };
    r.onerror=e=>{ $('vstatus').textContent=e.error==='not-allowed'?'Mikrofon izni yok. Ayarlardan izin ver ya da yaz.':'Duyamadım, tekrar dene.'; };
    r.onend=()=>{ $('vmic')?.classList.remove('rec'); };
    r.start();
  },
  say(msg,ok){
    $('vreply').innerHTML=`<div class="vreply ${ok?'':'err'}">${esc(msg)}</div>`;
    try{ const u=new SpeechSynthesisUtterance(msg.replace(/₺/g,'lira')); u.lang='tr-TR'; speechSynthesis.cancel(); speechSynthesis.speak(u); }catch(e){}
  },
  async runCmd(text){
    text=(text ?? $('vin')?.value ?? '').trim(); if(!text) return;
    if(text===this._last && Date.now()-this._lastAt<1500) return; this._last=text; this._lastAt=Date.now();
    $('vtext').textContent=`“${text}”`; $('vin').value=''; $('vreply').innerHTML='';
    $('vstatus').textContent='';
    const p=Exec.normalize(NLU.plan(text));
    if(!this.isOwner()){
      if(p.intent==='gunluk_ozet'){ const e=Q.earn(this.me().name,today(),today()); this.state.tab='kazanc'; Object.assign(this.state,{km:'gun',ko:0}); $('vstatus').textContent=''; return this.say(`Bugün ${e.jobs} iş yaptın, ${tl(e.ciro)} ciro. Senin payın ${tl(e.share)}. Dükkândan toplam alacağın ${tl(Q.owed(this.me().name))}.`,true); }
      if(['borc_listesi','veresiye_yaz','odeme_alindi','para_girdi','para_cikti'].includes(p.intent)){ $('vstatus').textContent=''; return this.say('Bu işlem sadece dükkân sahibine açık.',false); }
      if(p.intent==='randevu_ekle') p.staff=this.me().name;
      if((p.intent==='randevu_iptal'||p.intent==='randevu_ertele') && Exec.findAppt(p)?.staff!==this.me().name){ return this.say('Sadece kendi randevularını değiştirebilirsin.',false); }
    }
    const miss=Exec.missing(p);
    if(miss) return this.say(miss,false);
    if(Exec.QUERIES.includes(p.intent)) return this.say(Exec.answer(p),true);
    this._plan=p;
    $('vreply').innerHTML=Exec.card(p);
    try{ const u=new SpeechSynthesisUtterance(Exec.speech(p)); u.lang='tr-TR'; speechSynthesis.cancel(); speechSynthesis.speak(u); }catch(e){}
  },
  confirmPlan(){ if(!this._plan) return; const m=Exec.apply(this._plan); this._plan=null; this.say(m,true); UI.toast('Kaydedildi'); },
  cancelPlan(){ this._plan=null; $('vreply').innerHTML=''; $('vstatus').textContent='İptal edildi. Tekrar söyleyebilirsin.'; },
  editPlan(){
    const p=this._plan; if(!p) return; this._plan=null; this.closeVoice();
    if(p.intent==='randevu_ekle') return this.apptForm({date:p.date,time:p.time||'',name:p.name,service:p.service,price:p.price,staff:p.staff,pay:'bekliyor'});
    if(p.intent==='veresiye_yaz'||p.intent==='odeme_alindi') return this.debtForm(p.intent==='veresiye_yaz'?'borc':'odeme',p.name,p.amount);
    this.txForm(p.intent==='para_girdi'?'in':'out'); $('t_amt').value=p.amount; $('t_desc').value=p.description||'';
  },
};
