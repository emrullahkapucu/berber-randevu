'use strict';
/* ============================================================
   8. EKRANLAR
   ============================================================ */
const Views = {
  shell(inner){ return `<div class="picker auth" style="--ph:url('${photo('picker')}')"><div class="pk-brand">${LOGO}</div>${inner}</div>`; },
  splash(){ return `<div class="splash">${LOGO}</div>`; },
  login(err){ return Views.shell(`
    <h1>Hoş geldiniz</h1><p class="auth-sub">Dükkânınızın kullanıcı adı ve şifresiyle giriş yapın.</p>
    <form class="authform" onsubmit="event.preventDefault();App.doLogin()">
      <div class="fgroup"><div class="frow"><span class="fl">Kullanıcı adı</span><input id="lg_u" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="ornekberber"></div>
        <div class="frow"><span class="fl">Şifre</span><input id="lg_p" type="password" autocomplete="current-password" placeholder="••••••••"></div></div>
      <div class="pinerr" id="lg_err">${esc(err||'')}</div>
      <button class="btn solid" id="lg_btn" type="submit">Giriş Yap</button>
    </form>
    <p class="pk-note">Şifrenizi unuttuysanız yöneticinizle iletişime geçin.</p>`); },
  expired(shop){ return Views.shell(`
    <h1>Abonelik sona erdi</h1><p class="auth-sub">${esc(shop.name)} hesabının süresi ${short(shop.paid_until)} tarihinde doldu. Verileriniz güvende; aboneliğiniz yenilenince her şey kaldığı yerden devam eder.</p>
    <button class="btn" onclick="location.reload()">Tekrar Dene</button>
    <button class="pk-note" onclick="App.signOutAsk()">Hesaptan çık</button>`); },
  message(title,text){ return Views.shell(`<h1>${esc(title)}</h1><p class="auth-sub">${esc(text)}</p>
    <button class="btn" onclick="location.reload()">Tekrar Dene</button><button class="pk-note" onclick="App.signOutAsk()">Hesaptan çık</button>`); },

  /* ----- Yönetim paneli (platform yöneticisi) ----- */
  admin(list){
    const act=list.filter(s=>s.active).length;
    return `<div class="admin">
      <div class="ad-top"><span class="ad-mark">${MARK}</span><div><span class="eyebrow">YÖNETİM</span><h1>Dükkânlar</h1></div></div>
      <div class="grid2"><div class="card kpi"><small>AKTİF</small><b class="pos">${act}</b><span>abonelik</span></div><div class="card kpi"><small>TOPLAM</small><b>${list.length}</b><span>dükkân</span></div></div>
      <button class="btn solid" onclick="App.adminNew()">+ Yeni Dükkân</button>
      <div class="sechead"><h3>Tüm dükkânlar</h3><span>Yeni eklenen üstte</span></div>
      ${list.map((s,i)=>{ const left=Math.round((D(s.paid_until)-D(today()))/864e5); return `
        <div class="card shopc">
          <div class="shopc-h"><div class="f"><b>${esc(s.name)}</b><span>@${esc(s.username||'—')} · ${s.staff} kişi · son 30 gün ${s.appts30} randevu</span></div>
            <span class="pillx ${s.active?(left<=7?'warn':'ok'):'off'}">${s.active?(left<=7?left+' gün kaldı':'Aktif'):'Kapalı'}</span></div>
          <div class="shopc-d"><span>Bitiş: <b>${D(s.paid_until).toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'})}</b></span>${s.linked?'':'<span class="amb">Giriş hesabı henüz açılmadı</span>'}${s.note?`<span>${esc(s.note)}</span>`:''}</div>
          <div class="shopc-a">
            <button class="mini" onclick="App.adminExt(${i},30)">+1 Ay</button><button class="mini" onclick="App.adminExt(${i},365)">+1 Yıl</button>
            <button class="mini" onclick="App.adminEdit(${i})">Düzenle</button><button class="mini" onclick="App.adminPin(${i})">PIN Sıfırla</button>
            ${s.active?`<button class="mini danger" onclick="App.adminExt(${i},0)">Kapat</button>`:''}
          </div></div>`; }).join('') || '<div class="empty"><b>Henüz dükkân yok</b><span>İlk dükkânı ekle.</span></div>'}
      <div class="btnrow" style="margin-top:18px">${Remote.st?.shop?'<button class="btn" onclick="location.reload()">Uygulamaya Dön</button>':''}<button class="btn" onclick="App.signOutAsk()">Çıkış Yap</button></div>
    </div>`;
  },
  picker(){
    const P=S().profiles;
    return `<div class="picker" style="--ph:url('${photo('picker')}')">
      <div class="pk-brand">${LOGO}<b>${esc(S().settings.shop)}</b></div>
      <h1>Kim kullanıyor?</h1>
      <div class="pk-grid">${P.map((p,i)=>`
        <button class="pk" onclick="App.askPin(${i})"><span class="pk-av ${p.role}">${face(p)}</span><b>${esc(p.name)}</b><small>${p.role==='owner'?'Dükkân sahibi':'Berber'}</small></button>`).join('')}</div>
      ${SERVER?`<button class="pk-note" onclick="App.signOutAsk()">Dükkân hesabından çık</button>`:`<p class="pk-note">Önizleme PIN'leri: ${P.map(p=>`${esc(p.name)} ${esc(p.pin)}`).join(' · ')}</p>`}
    </div>`;
  },
  home(){
    const st=App.state, owner=App.isOwner(), staffList=S().settings.staff, sel=!owner?App.me().name:(staffList.includes(st.staff)?st.staff:'all');
    const all=Q.day(st.day), list=sel==='all'?all:all.filter(a=>a.staff===sel), T=today(), now=nowTime(), nx=Q.next();
    const tot=Q.totals(T,T), alacak=Q.balances().reduce((s,b)=>s+b.bal,0);
    const slides=[
      nx ? {eb: nx.date===T?'SIRADAKİ RANDEVU':'YARININ İLK RANDEVUSU', h:nx.time, p:`${esc(nx.name)} · ${esc(nx.service)}`, cta:'Randevuyu Aç', on:`App.editAppt('${nx.id}')`}
         : {eb:'BUGÜN', h:'Takvim Boş', p:'Yeni randevu yazmak için dokun', cta:'Randevu Ekle', on:'App.newAppt()'},
      ...(!owner?[]:[{ph:'kasa', eb:'BUGÜN CEBE KALAN', h:tl(tot.giren-tot.cikan), p:`${tl(tot.giren)} girdi · ${tl(tot.cikan)} çıktı`, cta:'Kasayı Gör', on:"App.go('kasa')"},
      {ph:'alacak', eb:'TOPLAM ALACAK', h:tl(alacak), p:`${Q.balances().length} kişide veresiye`, cta:'Veresiyeye Git', on:"App.go('veresiye')"}]),
      {ph:'ses', eb:'SESLE YÖNET', h:'Söyle, Yazsın', p:'“Yarın üçte Ahmet saç sakal”', cta:'Mikrofonu Aç', on:'App.voice()'},
    ];
    const dates=Array.from({length:15},(_,i)=>addDays(T,i-2));
    const chairs=sel==='all'?Math.max(1,staffList.length):1;   // tek berber seçiliyse onun boş saatleri
    const free=Q.slots().filter(s=>(st.day!==T||s>=now) && list.filter(a=>a.time===s).length<chairs);
    const n=S().settings.notify;
    return `
    <section class="hero">
      <div class="hero-bg" id="herobg">${slides.map((s,i)=>`<div class="hb ${i?'':'on'}" style="background-image:url('${photo(s.ph||'hero')}')"></div>`).join('')}</div>
      <div class="hero-shade"></div>
      <div class="slides" id="slides">${slides.map(s=>`
        <div class="slide"><span class="eyebrow">${s.eb}</span><h2>${s.h}</h2><p>${s.p}</p>
        <button class="btn" onclick="${s.on}">${s.cta}</button></div>`).join('')}</div>
      <div class="dots" id="dots">${slides.map((_,i)=>`<i class="${i?'':'on'}"></i>`).join('')}</div>
    </section>
    <section class="pad">
      <div class="dates" id="dates">${dates.map(d=>{ const dt=D(d); return `
        <button class="date ${d===st.day?'on':''}" onclick="App.setDay('${d}')">
          <small>${dt.toLocaleDateString('tr-TR',{weekday:'short'}).replace('.','')}</small><b>${dt.getDate()}</b>
          ${Q.day(d).length?'<span class="dot"></span>':''}</button>`; }).join('')}</div>
      ${owner&&staffList.length>1?`<div class="staffbar">${[['all','Hepsi',all.length],...staffList.map(s=>[s,s,all.filter(a=>a.staff===s).length])].map(([v,l,c])=>`<button class="${sel===v?'on':''}" data-s="${esc(v)}" onclick="App.setStaff(this.dataset.s)"><span class="av">${v==='all'?'✦':face(profileOf(l)||{name:l})}</span>${esc(l)}<em>${c}</em></button>`).join('')}</div>`:''}
      <div class="sechead"><div><h3>${sel==='all'?dayLabel(st.day):esc(sel)+' · '+dayLabel(st.day)}</h3><span>${list.length} randevu · ${tl(list.reduce((s,a)=>s+a.price,0))}</span></div>
        <div class="viewtog">${UI.segment('vseg',[['list',icon('listi')],['cal',icon('cal')]],st.view||'list',"UI.pick(this);setTimeout(()=>App.setView(this.dataset.v),160)")}</div></div>
      ${(st.view||'list')==='cal' ? Views.timeline(list, sel==='all'&&owner?staffList:[sel==='all'?staffList[0]:sel], st.day===T?now:null)
      : list.map((a,i)=>`
        <div class="sw" data-id="${a.id}" style="animation-delay:${i*35}ms">
          <div class="sw-act">
            <button class="sa cash" onclick="App.quickPay('${a.id}','nakit')">${icon('cash')}<span>Nakit</span></button>
            <button class="sa card" onclick="App.quickPay('${a.id}','kart')">${icon('card')}<span>Kart</span></button>
            <button class="sa del" onclick="App.delAppt('${a.id}')">${icon('trash')}<span>Sil</span></button>
          </div>
          <div class="appt ${st.day===T&&a.time<now?'past':''}">
            <div class="thumb" style="background-image:url('${photo(srvPhoto(a.service),160)}')"></div>
            <div class="tm">${a.time}</div>
            <div class="who"><b>${esc(a.name)}</b><span>${esc(a.service)} · ${esc(a.staff)}</span></div>
            <div class="amt"><b>${tl(a.price)}</b><span class="st ${a.pay}">${a.pay==='bekliyor'?'Bekliyor':cap(a.pay)}</span></div>
          </div>
        </div>`).join('') || `<div class="empty"><div class="emptyic">${icon('cal')}</div><b>Bu gün boş</b><span>Boş saatlerden birine dokunarak randevu yaz.</span></div>`}
      ${(st.view||'list')==='list'&&list.length?'<p class="hint">Sola kaydır: hızlı ödeme · Dokun: detay</p>':''}
      <div class="sechead"><h3>Boş saatler</h3><span>Dokun, randevu yaz</span></div>
      <div class="chips">${free.map(s=>`<button class="chip" onclick="App.newAppt('${s}')">${s}</button>`).join('') || '<span class="muted small">Boş saat kalmadı</span>'}</div>
      <div class="card notify" id="pushcard" ${SERVER?'':'hidden'}>
        <div class="ico">${icon('bell')}</div>
        <div style="flex:1">
          <b>Bildirimler</b>
          <div class="muted small" style="margin-top:4px">${owner?`Her sabah ${S().settings.notify.morning}'da günün özeti, her randevudan ${S().settings.notify.before} dk önce hatırlatma bu telefona gelir.`:`Her sabah günün randevu sayın, randevularından ${S().settings.notify.before} dk önce hatırlatma bu telefona gelir.`}</div>
          <button class="btn" id="pushbtn" onclick="App.pushToggle()">Bildirimleri Aç</button>
        </div>
      </div>
    </section>`;
  },

  timeline(list, cols, now){
    const st=S().settings, [oh]=st.open.split(':').map(Number), [chh,cmm]=st.close.split(':').map(Number), endH=chh+(cmm?1:0), HP=96;
    const hours=Array.from({length:endH-oh+1},(_,i)=>oh+i), top=t=>{ const [hh,mm]=t.split(':').map(Number); return (hh-oh+mm/60)*HP; };
    return `<div class="tl" style="--cols:${cols.length};height:${(endH-oh)*HP+20}px">
      ${cols.length>1?`<div class="tl-heads">${cols.map(c=>`<div><span class="av">${face(profileOf(c)||{name:c})}</span>${esc(c)}</div>`).join('')}</div>`:''}
      <div class="tl-grid">${hours.map(hh=>`<div class="tl-h" style="top:${(hh-oh)*HP}px"><span>${pad(hh)}:00</span></div>`).join('')}
        ${now&&top(now)>=0&&top(now)<=(endH-oh)*HP?`<div class="tl-now" style="top:${top(now)}px"></div>`:''}
        ${list.map(a=>{ const c=Math.max(0,cols.indexOf(a.staff)); return `<button class="tl-ev ${a.pay}" style="top:${top(a.time)+2}px;height:${HP/2-4}px;left:calc(56px + (100% - 56px)/var(--cols)*${c});width:calc((100% - 56px)/var(--cols) - 6px);--ph:url('${photo(srvPhoto(a.service),300)}')" onclick="App.editAppt('${a.id}')"><b>${a.time} ${esc(a.name)}</b><span>${esc(a.service)}</span></button>`; }).join('')}
        ${Q.slots().filter(s=>!list.some(a=>a.time===s)).map(s=>`<button class="tl-free" style="top:${top(s)+2}px;height:${HP/2-4}px" onclick="App.newAppt('${s}')">+ ${s}</button>`).join('')}
      </div></div>`;
  },
  kasa(){
    const st=App.state, [from,to,label]=App.range(), x=Q.totals(from,to);
    const ico=m=>m.kind==='in'?icon(m.method==='kart'?'card':'cash'):m.kind==='out'?icon('out'):icon('book');
    return `
    <div class="banner" style="--ph:url('${photo('kasa')}')"><span class="eyebrow">KASA</span><h1>${label}</h1></div>
    <section class="pad">
      ${UI.segment('kseg',[['gun','Gün'],['hafta','Hafta'],['ay','Ay']],st.km,"UI.pick(this);setTimeout(()=>App.kasaMode(this.dataset.v),180)")}
      <div class="navline"><button onclick="App.kasaShift(-1)">${icon('left')}</button><b>${from===to?longDate(from):short(from)+' – '+short(to)}</b><button onclick="App.kasaShift(1)" ${st.ko>=0?'disabled':''}>${icon('right')}</button></div>
      <div class="card spot"><span class="eyebrow">CEBE KALAN</span><div class="big">${tl(x.giren-x.cikan)}</div><span class="muted small">${tl(x.giren)} girdi · ${tl(x.cikan)} çıktı</span>
        ${x.giren?`<div class="split"><i style="width:${Math.round(x.nakit/x.giren*100)}%"></i></div><div class="splitl"><span><em class="d1"></em>Nakit ${Math.round(x.nakit/x.giren*100)}%</span><span><em class="d2"></em>Kart ${Math.round(x.kart/x.giren*100)}%</span></div>`:''}</div>
      ${Views.week7(to)}
      <div class="grid2">
        <div class="card kpi"><small>GİREN</small><b class="pos">${tl(x.giren)}</b><span>Nakit ${tl(x.nakit)} · Kart ${tl(x.kart)}</span></div>
        <div class="card kpi"><small>ÇIKAN</small><b class="neg">${tl(x.cikan)}</b><span>Masraf ve ödemeler</span></div>
      </div>
      <div class="card kpi" style="display:flex;align-items:center;justify-content:space-between"><div><small>VERESİYE YAZILAN</small><div class="muted small" style="margin-top:4px">Ödeyince kasaya girer</div></div><b class="amb" style="margin:0">${tl(x.ver)}</b></div>
      ${(()=>{ const staff=S().profiles.filter(p=>p.role==='staff'&&(p.rate??50)>0); if(!staff.length) return '';
        return `<div class="sechead"><h3>Çalışan payları</h3><span>${from===to?dayLabel(from):'Bu dönem'}</span></div>
        <div class="list">${staff.map(p=>{ const e=Q.earn(p.name,from,to), o=Q.owed(p.name); return `
          <div class="row"><span class="av">${face(p)}</span>
            <div class="f"><b>${esc(p.name)} · %${e.rate}</b><span>${e.jobs} iş · ciro ${tl(e.ciro)} · payı ${tl(e.share)}</span></div>
            <div style="text-align:right"><div class="v ${o>0?'amb':''}">${tl(o)}</div><button class="mini" style="margin-top:4px" data-n="${esc(p.name)}" onclick="App.payStaff(this.dataset.n)">Öde</button></div></div>`; }).join('')}</div>
        <p class="muted small" style="margin:8px 4px 0">Sağdaki rakam: bugüne kadar ödenmemiş toplam payı.</p>`; })()}
      <div class="btnrow" style="margin-top:14px"><button class="btn solid" onclick="App.txForm('in')">Para Girdi</button><button class="btn" onclick="App.txForm('out')">Para Çıktı</button></div>
      <div class="sechead"><h3>Hareketler</h3><span>${x.M.length} kayıt</span></div>
      ${(()=>{ if(!x.M.length) return `<div class="empty"><div class="emptyic">${icon('cash')}</div><b>Kayıt yok</b><span>Bu dönemde para hareketi olmamış.</span></div>`;
        const g={}; x.M.forEach(m=>(g[m.date]??=[]).push(m));
        return Object.entries(g).map(([d,ms])=>`<div class="dayhead"><b>${dayLabel(d)}</b><span>${tl(ms.filter(m=>m.kind==='in').reduce((s,m)=>s+m.amount,0))} girdi</span></div>
          <div class="list">${ms.map(m=>`<div class="row" onclick="${m.on}"><div class="ico ${m.kind}">${ico(m)}</div>
            <div class="f"><b>${esc(m.title)}</b><span>${esc(m.sub.replace(short(d)+' · ',''))}</span></div>
            <div class="v ${m.kind==='in'?'pos':m.kind==='out'?'neg':'amb'}">${m.kind==='in'?'+':m.kind==='out'?'−':''}${tl(m.amount)}</div></div>`).join('')}</div>`).join(''); })()}
    </section>`;
  },

  /* Son 7 günün girdisi — çubuk grafik */
  week7(end){
    const days=Array.from({length:7},(_,i)=>addDays(end,i-6)), vals=days.map(d=>Q.totals(d,d).giren), max=Math.max(1,...vals), T=today();
    const avg=Math.round(vals.reduce((a,b)=>a+b,0)/7);
    return `<div class="card chart"><div class="ch-head"><div><small>SON 7 GÜN</small><b>${tl(vals.reduce((a,b)=>a+b,0))}</b></div><span>Günlük ort. ${tl(avg)}</span></div>
      <div class="bars">${days.map((d,i)=>`<div class="bar ${d===T?'today':''}" title="${tl(vals[i])}"><i style="--h:${Math.max(3,Math.round(vals[i]/max*100))}%;animation-delay:${i*50}ms"></i><span>${D(d).toLocaleDateString('tr-TR',{weekday:'short'}).replace('.','')}</span></div>`).join('')}</div></div>`;
  },
  kazanc(){
    const me=App.me(), [from,to,label]=App.range(), e=Q.earn(me.name,from,to), o=Q.owed(me.name), st=App.state;
    const jobs=S().appointments.filter(a=>a.staff===me.name&&a.pay!=='bekliyor'&&a.date>=from&&a.date<=to).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
    return `
    <div class="banner" style="--ph:url('${photo('kazanc')}')"><span class="eyebrow">KAZANCIM · %${e.rate}</span><h1>${label}</h1></div>
    <section class="pad">
      ${UI.segment('kseg',[['gun','Gün'],['hafta','Hafta'],['ay','Ay']],st.km,"UI.pick(this);setTimeout(()=>App.kasaMode(this.dataset.v),180)")}
      <div class="navline"><button onclick="App.kasaShift(-1)">${icon('left')}</button><b>${from===to?longDate(from):short(from)+' – '+short(to)}</b><button onclick="App.kasaShift(1)" ${st.ko>=0?'disabled':''}>${icon('right')}</button></div>
      <div class="card spot"><span class="eyebrow">SENİN PAYIN</span><div class="big pos">${tl(e.share)}</div><span class="muted small">${e.jobs} iş · ${tl(e.ciro)} ciro × %${e.rate}</span></div>
      <div class="grid2">
        <div class="card kpi"><small>ALDIĞIN</small><b>${tl(e.paid)}</b><span>Bu dönem ödenen</span></div>
        <div class="card kpi"><small>ALACAĞIN</small><b class="${o>0?'amb':''}">${tl(o)}</b><span>Dükkândan, toplam</span></div>
      </div>
      <div class="sechead"><h3>Yaptığın işler</h3><span>${jobs.length} iş</span></div>
      <div class="list">${jobs.map(a=>`<div class="row"><div class="f"><b>${esc(a.name)}</b><span>${from!==to?short(a.date)+' · ':''}${a.time} · ${esc(a.service)}</span></div><div style="text-align:right"><div class="v">${tl(a.price)}</div><span class="muted small">payın ${tl(Math.round(a.price*e.rate/100))}</span></div></div>`).join('') || '<div class="empty" style="border:0">Bu dönemde ödemesi alınmış iş yok</div>'}</div>
    </section>`;
  },
  veresiye(){
    const B=App._B=Q.balances(), tot=B.reduce((s,b)=>s+b.bal,0);
    const ago=d=>{ const n=Math.round((D(today())-D(d))/864e5); return n<=0?'Bugün yazıldı':n===1?'Dün yazıldı':`${n} gün önce`; };
    return `
    <div class="banner" style="--ph:url('${photo('veresiye')}')"><span class="eyebrow">VERESİYE</span><h1>Alacaklar</h1></div>
    <section class="pad">
      <div class="card spot"><span class="eyebrow">TOPLAM ALACAK</span><div class="big amb">${tl(tot)}</div><span class="muted small">${B.length} kişide</span></div>
      <div class="btnrow"><button class="btn solid" onclick="App.debtForm('borc')">Veresiye Yaz</button><button class="btn" onclick="App.debtForm('odeme')">Ödeme Aldım</button></div>
      <div class="sechead"><h3>Kimde ne var?</h3><span>En çok borçlu üstte</span></div>
      <div class="list">${B.map((b,i)=>`
        <div class="row" onclick="App.person(${i})"><div class="av">${initials(b.name)}</div>
          <div class="f"><b>${esc(b.name)}</b><span>${ago(b.last)}</span></div><div class="v amb">${tl(b.bal)}</div></div>`).join('') || '<div class="empty" style="border:0">Kimsenin borcu yok</div>'}</div>
    </section>`;
  },
};
