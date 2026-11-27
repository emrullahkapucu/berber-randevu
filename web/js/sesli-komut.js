'use strict';
/* ============================================================
   6. SESLİ KOMUT (konuşulan cümleyi anlayıp kayda çevirir)
   ============================================================ */
const NLU = (() => {
  const ONES={bir:1,iki:2,'üç':3,'dört':4,'dörd':4,'beş':5,'altı':6,yedi:7,sekiz:8,dokuz:9};
  const TENS={on:10,yirmi:20,otuz:30,'kırk':40,elli:50,'altmış':60,'yetmiş':70,seksen:80,doksan:90};
  const SUF=['','e','a','ye','ya','de','da','te','ta','den','dan','ten','tan'];
  const BAD=new Set(['ona','ondan']);
  const STOP=new Set(('yarın yarin bugün öbür ertesi gün günü akşam akşamı sabah öğlen öğleden sonra haftaya hafta saat randevu randevusu randevuya oluştur oluşturun ekle yaz yazın kaydet koy al aldım için adına isme ismine kişi kişiye ve ile lira tl veresiye borç borcu borcuna hesabına deftere verdi ödedi ödeme yaptı getirdi bey beye abi abiye buçuk buçukta buçuğa bir de da ki bana olsun lütfen pazartesi salı çarşamba perşembe cuma cumartesi pazar saç sakal kesim kesimi tıraş tıraşı traş çocuk cilt bakım bakımı + nakit kart kartla').split(' '));

  function numWord(tok){
    if(BAD.has(tok)) return null;
    for(const s of SUF){
      if(s && !tok.endsWith(s)) continue;
      const st=s?tok.slice(0,-s.length):tok;
      if(Object.hasOwn(ONES,st)) return {v:ONES[st],k:'o',s};
      if(Object.hasOwn(TENS,st)) return {v:TENS[st],k:'t',s};
      if(st==='yüz') return {v:100,k:'h',s};
      if(st==='bin') return {v:1000,k:'k',s};
    }
    return null;
  }
  function norm(raw){
    const t=L(raw).replace(/[’`´]/g,"'").replace(/(\d)\.(\d{3})(?!\d)/g,'$1$2').replace(/[,!?;]/g,' ').replace(/\.(\s|$)/g,' ').replace(/\s+/g,' ').trim();
    const out=[]; let acc=null;
    const flush=()=>{ if(acc){ out.push(String(acc.total+acc.cur)+acc.s); acc=null; } };
    for(const tok of t.split(' ')){
      const n=numWord(tok);
      if(!n){ flush(); out.push(tok); continue; }
      acc??={total:0,cur:0,s:''};
      if(n.k==='o'||n.k==='t') acc.cur+=n.v; else if(n.k==='h') acc.cur=(acc.cur||1)*100; else { acc.total+=(acc.cur||1)*1000; acc.cur=0; }
      acc.s=n.s; if(n.s) flush();
    }
    flush(); return out.join(' ');
  }
  function time(t){
    let h=null, mi=0, x;
    const part=(t.match(/öğleden sonra|sabah|öğlen|öğle|akşam|gece/)||[])[0]||'';
    const NUM='(\\d{1,2})(?!\\d)(?!\\s*(?:lira|tl|₺))';
    if((x=t.match(/(\d{1,2})[:.](\d{2})/))){ h=+x[1]; mi=+x[2]; }
    else if((x=t.match(/saat\s*(\d{1,2})('?\S*)?(\s+buçu\S*)?/))){ h=+x[1]; if(x[3]||/buçu/.test(x[2]||'')) mi=30; }
    else if((x=t.match(/(?:^|\s)(\d{1,2})('?(?:te|ta|de|da|ye|ya|e|a)|\s+buçu\S*)(?=\s|$)/))){ h=+x[1]; if(/buçu/.test(x[2])) mi=30; }
    else if((x=t.match(new RegExp('(?:^|\\s)'+NUM+'(?=\\s|$)(\\s+buçu\\S*)?')))){ h=+x[1]; if(x[2]) mi=30; }   // "sabah 9", "yarın 5"
    if(h===null||h>23||mi>59) return null;
    if(part==='sabah'){ /* sabah 9 = 09:00 */ }
    else if(/akşam|gece|öğleden sonra/.test(part)){ if(h<12) h+=12; }
    else if(h>=1&&h<=8) h+=12;           // berber 08'den önce açmaz: "üçte" = 15:00
    return pad(h)+':'+pad(mi);
  }
  function day(t){
    const T=today();
    if(/öbür gün|ertesi gün/.test(t)) return addDays(T,2);
    if(/yarın|yarin/.test(t)) return addDays(T,1);
    if(/bugün|bu akşam/.test(t)) return T;
    for(const [i,d] of [[1,'pazartesi'],[6,'cumartesi'],[0,'pazar'],[2,'salı'],[3,'çarşamba'],[4,'perşembe'],[5,'cuma']])
      if(t.includes(d)){ let diff=(i-D(T).getDay()+7)%7||7; return addDays(T,diff); }
    if(t.includes('haftaya')) return addDays(T,7);
    return null;
  }
  function service(t){
    const sv=S().settings.services, has=(s,k)=>L(s.n).includes(k);
    if(t.includes('saç')&&t.includes('sakal')) return sv.find(s=>has(s,'saç')&&has(s,'sakal'));
    if(t.includes('çocuk')) return sv.find(s=>has(s,'çocuk'));
    if(t.includes('cilt')) return sv.find(s=>has(s,'cilt'));
    if(t.includes('sakal')) return sv.find(s=>has(s,'sakal')&&!has(s,'saç'));
    if(/saç|kesim|tıraş|traş/.test(t)) return sv.find(s=>has(s,'saç')&&!has(s,'sakal'))||sv.find(s=>has(s,'kesim'));
    return sv.find(s=>t.includes(L(s.n)))||null;
  }
  function name(t){
    const names=Q.names(), full=names.filter(n=>t.includes(L(n))).sort((a,b)=>b.length-a.length)[0];
    if(full) return full;
    const staff=S().settings.staff.map(L);
    const w=t.split(' ').filter(x=>x&&!/\d/.test(x)&&!STOP.has(x)&&!staff.includes(x)).map(x=>x.split("'")[0]).filter(x=>x.length>1&&!STOP.has(x));
    if(!w.length) return '';
    if(w.length>=2){ const two=w.slice(0,2).join(' '); return names.find(n=>L(n)===two) || cap(two); }
    const same=names.filter(n=>{ const f=L(n.split(' ')[0]); return w[0]===f||(w[0].startsWith(f)&&w[0].length-f.length<=2); });
    if(same.length===1) return same[0];
    return cap(w[0]);
  }
  function money(t){ const m=t.match(/(\d+)\s*(lira|tl|₺)/); if(m) return +m[1]; const ns=(t.match(/\d+/g)||[]).map(Number).filter(n=>n>=10); return ns.length?Math.max(...ns):0; }

  /* Cümleyi bir "plan"a çevirir. Kayıt YAPMAZ; kaydı kullanıcı onaylayınca Exec yapar. */
  function plan(raw){
    const t=norm(raw), has=re=>re.test(t), amt=money(t);
    if(has(/ne kadar kazan|bugün ne kadar|kasada ne kadar|ne kadar (para )?girdi/)) return {intent:'gunluk_ozet'};
    if(has(/kim.*borç|borçlu kim|kimde ne var|kim ne kadar/)) return {intent:'borc_listesi'};
    if(has(/kaç randevu|randevularım|randevular(ı)? (ne|neler|kim)|kimler var/)) return {intent:'randevu_listesi',date:day(t)||today()};
    if(has(/iptal|randevusunu sil|gelmeyecek/)) return {intent:'randevu_iptal',name:name(t),date:day(t)};
    if(has(/veresiye|borç yaz|hesabına yaz|deftere yaz/)) return {intent:'veresiye_yaz',name:name(t),amount:amt};
    if(has(/verdi(?!m)|ödedi(?!m)|ödeme yaptı|borcunu getirdi/)) return {intent:'odeme_alindi',name:name(t),amount:amt,method:t.includes('kart')?'kart':'nakit'};
    const tm=time(t);
    if(has(/randevu/)||(tm&&(day(t)||service(t)))){
      const sv=service(t);
      return {intent:'randevu_ekle',name:name(t),date:day(t)||today(),time:tm,service:sv?.n,price:sv?.p,staff:S().settings.staff.find(s=>t.split(' ').includes(L(s)))};
    }
    if(amt){
      const isIn=has(/girdi|kazandım|tahsil|aldım/)&&!has(/fatura|malzeme|kira/);
      let desc=t.replace(/\d+\s*(lira|tl|₺)?/g,'').replace(/(^|\s)(ödedim|verdim|girdi|çıktı|aldım|harcadım|kazandım)(?=\s|$)/g,' ').replace(/\s+/g,' ').trim();
      desc=desc?desc[0].toLocaleUpperCase('tr')+desc.slice(1):'';
      const cat=isIn?'genel':/fatura/.test(t)?'fatura':/kira/.test(t)?'kira':/malzeme|şampuan|jilet|ürün|havlu/.test(t)?'malzeme':'genel';
      return {intent:isIn?'para_girdi':'para_cikti',amount:amt,description:desc,category:cat,method:t.includes('kart')?'kart':'nakit'};
    }
    return {intent:'anlasilmadi'};
  }
  return { plan, norm, time, day, name };
})();

/* ============================================================
   6b. PLANI DOĞRULA → ONAY KARTI → UYGULA
   ============================================================ */
const Exec = {
  QUERIES:['gunluk_ozet','borc_listesi','randevu_listesi'],
  normalize(p){
    p={...p}; const st=S().settings;
    if(p.name) p.name=Q.match(p.name);
    if(p.intent==='randevu_ekle'){
      const sv=st.services.find(s=>L(s.n)===L(p.service||'')) || st.services[0] || {n:'Saç kesimi',p:0};
      p.service=sv.n; if(!(+p.price>0)) p.price=sv.p;
      p.staff=st.staff.find(s=>L(s)===L(p.staff||''))||st.staff[0]||'';
      p.date=/^\d{4}-\d{2}-\d{2}$/.test(p.date||'')?p.date:today();
      if(p.time && !/^\d{2}:\d{2}$/.test(p.time)) p.time=null;
    }
    if(p.amount) p.amount=Math.round(+p.amount)||0;
    if(p.method!=='kart') p.method='nakit';
    return p;
  },
  findAppt(p){
    const k=L(p.name||''), T=today(); if(!k) return null;
    return S().appointments.filter(a=>(L(a.name)===k||L(a.name).startsWith(k.split(' ')[0]+' ')) && (p.date?a.date===p.date:a.date>=T))
      .sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))[0]||null;
  },
  missing(p){
    switch(p.intent){
      case 'randevu_ekle': if(!p.name) return 'Müşterinin adını anlayamadım. Tekrar söyler misin?'; if(!p.time) return 'Saati anlayamadım. Mesela "yarın saat 3" diyebilirsin.'; break;
      case 'randevu_ertele': if(!Exec.findAppt(p)) return 'Ertelenecek randevuyu bulamadım.'; if(!p.time) return 'Yeni saati anlayamadım.'; break;
      case 'randevu_iptal': if(!Exec.findAppt(p)) return 'İptal edilecek randevuyu bulamadım.'; break;
      case 'veresiye_yaz': case 'odeme_alindi': if(!p.name) return 'Kişiyi anlayamadım.'; if(!p.amount) return 'Tutarı anlayamadım.'; break;
      case 'para_girdi': case 'para_cikti': if(!p.amount) return 'Tutarı anlayamadım.'; break;
      case 'gunluk_ozet': case 'borc_listesi': case 'randevu_listesi': break;
      default: return p.question || 'Anlayamadım. Biraz farklı söyler misin? Mesela "Yarın saat üçte Ahmet saç sakal".';
    }
    return p.question || '';
  },
  answer(p){
    const st=App.state;
    if(p.intent==='gunluk_ozet'){ const x=Q.totals(today(),today()); st.tab='kasa'; Object.assign(st,{km:'gun',ko:0}); return `Bugün ${tl(x.giren)} girdi, ${tl(x.cikan)} çıktı. Cebe kalan ${tl(x.giren-x.cikan)}.`+(x.ver?` Ayrıca ${tl(x.ver)} veresiye yazıldı.`:''); }
    if(p.intent==='borc_listesi'){ const B=Q.balances(); st.tab='veresiye'; return B.length?`Toplam ${tl(B.reduce((s,b)=>s+b.bal,0))} alacak var. En çok: ${B.slice(0,5).map(b=>`${b.name} ${tl(b.bal)}`).join(', ')}.`:'Kimsenin borcu yok.'; }
    const d=/^\d{4}-\d{2}-\d{2}$/.test(p.date||'')?p.date:today(), l=Q.day(d); st.tab='home'; st.day=d;
    return l.length?`${dayLabel(d)} ${l.length} randevu var: `+l.map(a=>`${a.time} ${a.name}`).join(', ')+'.':`${dayLabel(d)} randevu yok.`;
  },
  card(p){
    const R=(k,v)=>`<div class="row"><div class="f"><span>${k}</span></div><b>${esc(v)}</b></div>`;
    const a=Exec.findAppt(p);
    const M={
      randevu_ekle:['Randevu yazılsın mı?',[R('Müşteri',p.name),R('Gün',dayLabel(p.date)),R('Saat',p.time),R('Hizmet',p.service),R('Ücret',tl(p.price)),R('Berber',p.staff)]],
      randevu_ertele:['Randevu taşınsın mı?',a?[R('Müşteri',a.name),R('Eski',`${dayLabel(a.date)} ${a.time}`),R('Yeni',`${dayLabel(p.date&&/^\d{4}/.test(p.date)?p.date:a.date)} ${p.time}`)]:[]],
      randevu_iptal:['Randevu iptal edilsin mi?',a?[R('Müşteri',a.name),R('Zaman',`${dayLabel(a.date)} ${a.time}`),R('Hizmet',a.service)]:[]],
      veresiye_yaz:['Veresiye yazılsın mı?',[R('Kişi',p.name),R('Tutar',tl(p.amount)),R('Toplam borcu olacak',tl(Q.balanceOf(p.name)+p.amount))]],
      odeme_alindi:['Ödeme kaydedilsin mi?',[R('Kişi',p.name),R('Tutar',tl(p.amount)),R('Şekil',cap(p.method)),R('Kalan borç',tl(Math.max(0,Q.balanceOf(p.name)-p.amount)))]],
      para_girdi:['Kasaya girdi yazılsın mı?',[R('Tutar',tl(p.amount)),R('Açıklama',p.description||'Para girdi'),R('Şekil',cap(p.method))]],
      para_cikti:['Gider yazılsın mı?',[R('Tutar',tl(p.amount)),R('Açıklama',p.description||'Masraf'),R('Şekil',cap(p.method))]],
    }[p.intent];
    const clash=p.intent==='randevu_ekle' && S().appointments.find(x=>x.date===p.date&&x.time===p.time);
    return `<div class="confirm"><b class="ct">${M[0]}</b><div class="group">${M[1].join('')}</div>
      ${clash?`<div class="warnline">Aynı saatte ${esc(clash.name)} randevusu da var.</div>`:''}
      <button class="btn solid" onclick="App.confirmPlan()">Onayla</button>
      <div class="btnrow">${['randevu_ekle','veresiye_yaz','odeme_alindi','para_girdi','para_cikti'].includes(p.intent)?'<button class="btn" onclick="App.editPlan()">Düzenle</button>':''}<button class="btn" onclick="App.cancelPlan()">Vazgeç</button></div></div>`;
  },
  speech(p){
    return { randevu_ekle:`${dayLabel(p.date)} saat ${p.time}, ${p.name}, ${p.service}. Onaylıyor musun?`,
      veresiye_yaz:`${p.name} hesabına ${p.amount} lira veresiye. Onaylıyor musun?`, odeme_alindi:`${p.name} ${p.amount} lira ödedi. Onaylıyor musun?`,
      para_girdi:`${p.amount} lira girdi. Onaylıyor musun?`, para_cikti:`${p.amount} lira gider. Onaylıyor musun?`,
      randevu_iptal:'Randevu iptal edilsin mi?', randevu_ertele:`Randevu saat ${p.time}'e taşınsın mı?` }[p.intent]||'';
  },
  apply(p){
    const st=App.state;
    switch(p.intent){
      case 'randevu_ekle':
        S().appointments.push({id:uid(),date:p.date,time:p.time,name:p.name,phone:Q.phone(p.name),service:p.service,price:p.price,staff:p.staff,pay:'bekliyor'});
        DB.save(); st.tab='home'; st.day=p.date; return `${dayLabel(p.date)} ${p.time} · ${p.name} randevusu kaydedildi.`;
      case 'randevu_ertele': { const a=Exec.findAppt(p); if(p.date&&/^\d{4}/.test(p.date)) a.date=p.date; a.time=p.time; a.reminded=false; DB.save(); st.tab='home'; st.day=a.date; return `${a.name} randevusu ${dayLabel(a.date)} ${a.time}'e taşındı.`; }
      case 'randevu_iptal': { const a=Exec.findAppt(p); S().appointments=S().appointments.filter(x=>x.id!==a.id); DB.save(); st.tab='home'; st.day=a.date; return `${a.name} randevusu iptal edildi.`; }
      case 'veresiye_yaz': Act.debt('borc',p.name,p.amount,p.description||''); st.tab='veresiye'; return `${p.name} hesabına ${tl(p.amount)} yazıldı. Toplam borcu ${tl(Q.balanceOf(p.name))}.`;
      case 'odeme_alindi':
        if(Q.balanceOf(p.name)>0){ Act.debt('odeme',p.name,p.amount,'',p.method); st.tab='veresiye'; return `${p.name} ${tl(p.amount)} ödedi. Kalan borcu ${tl(Q.balanceOf(p.name))}.`; }
        Act.tx('in',p.amount,p.name+' ödeme','genel',p.method); st.tab='kasa'; return `${p.name} için ${tl(p.amount)} kasaya yazıldı.`;
      case 'para_girdi': case 'para_cikti':
        Act.tx(p.intent==='para_girdi'?'in':'out',p.amount,p.description||(p.intent==='para_girdi'?'Para girdi':'Masraf'),p.category||'genel',p.method);
        st.tab='kasa'; Object.assign(st,{km:'gun',ko:0}); return `${tl(p.amount)} ${p.intent==='para_girdi'?'kasaya girdi':'gider'} olarak yazıldı.`;
    }
    return '';
  },
};
