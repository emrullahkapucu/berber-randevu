'use strict';
/* ============================================================
   4. HESAPLAR (ekranlar veriyi buradan okur)
   ============================================================ */
const Q = {
  phone: n => S().customers[L((n||'').trim())] || '',
  setPhone(n,p){ if(n && p) S().customers[L(n.trim())] = p.trim(); },
  names(){ const m=new Map(); [...S().appointments,...S().debts].forEach(x=>{ if(x.name && !m.has(L(x.name))) m.set(L(x.name),x.name); }); return [...m.values()]; },
  match(n){ n=(n||'').trim(); return Q.names().find(x=>L(x)===L(n)) || cap(n); },
  day: d => S().appointments.filter(a=>a.date===d).sort(byTime),
  next(){
    const T=today(), now=nowTime(), mine=a=>App.isOwner()||a.staff===App.me()?.name, day=d=>Q.day(d).filter(mine);
    return day(T).find(a=>a.time>=now && a.pay==='bekliyor') || day(T).find(a=>a.time>=now) || day(addDays(T,1))[0] || null;
  },
  slots(){
    const r=[], st=S().settings; let [h,m]=st.open.split(':').map(Number); const [ch,cm]=st.close.split(':').map(Number);
    while(h*60+m < ch*60+cm){ r.push(pad(h)+':'+pad(m)); m+=30; if(m>=60){h++;m-=60;} }
    return r;
  },
  /* Kasa kayıtlardan hesaplanır, ayrıca tutulmaz → rakamlar asla şaşmaz */
  moves(from,to){
    const r=[], inR=d=>d>=from&&d<=to, pre=d=>from!==to?short(d)+' · ':'';
    S().appointments.forEach(a=>{ if(!inR(a.date)) return;
      if(a.pay==='nakit'||a.pay==='kart') r.push({date:a.date,time:a.time,kind:'in',method:a.pay,amount:a.price,title:a.name,sub:`${pre(a.date)}${a.time} · ${a.service} · ${cap(a.pay)}`,on:`App.editAppt('${a.id}')`});
      else if(a.pay==='veresiye') r.push({date:a.date,time:a.time,kind:'ver',amount:a.price,title:a.name,sub:`${pre(a.date)}${a.time} · ${a.service} · Veresiye`,on:`App.editAppt('${a.id}')`});
    });
    S().tx.forEach(t=>{ if(inR(t.date)) r.push({date:t.date,time:t.time,kind:t.type,method:t.method,amount:t.amount,title:t.desc,sub:`${pre(t.date)}${t.time} · ${cap(t.method)}`,on:`App.delTx('${t.id}')`}); });
    S().debts.forEach(d=>{ if(!inR(d.date)) return;
      r.push(d.kind==='odeme'
        ? {date:d.date,time:d.time,kind:'in',method:d.method||'nakit',amount:d.amount,title:d.name,sub:`${pre(d.date)}${d.time} · Borç ödemesi`,on:`App.delDebt('${d.id}')`}
        : {date:d.date,time:d.time,kind:'ver',amount:d.amount,title:d.name,sub:`${pre(d.date)}${d.time} · Veresiye${d.desc?' · '+d.desc:''}`,on:`App.delDebt('${d.id}')`});
    });
    return r.sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
  },
  totals(from,to){
    const M=Q.moves(from,to), nakit=sum(M.filter(m=>m.kind==='in'&&m.method==='nakit')), kart=sum(M.filter(m=>m.kind==='in'&&m.method==='kart'));
    return {M, nakit, kart, giren:nakit+kart, cikan:sum(M.filter(m=>m.kind==='out')), ver:sum(M.filter(m=>m.kind==='ver'))};
  },
  balances(){
    const m={}, add=(name,v,date)=>{ const k=L(name); m[k]??={name,bal:0,last:''}; m[k].bal+=v; if(v>0&&date>m[k].last) m[k].last=date; };
    S().appointments.forEach(a=>{ if(a.pay==='veresiye') add(a.name,a.price,a.date); });
    S().debts.forEach(d=>add(d.name,d.kind==='odeme'?-d.amount:d.amount,d.date));
    return Object.values(m).filter(x=>x.bal>0.5).sort((a,b)=>b.bal-a.bal);
  },
  /* Yüzde usulü: çalışanın kazancı = yaptığı işlerin (nakit, kart, veresiye) toplamı × oranı */
  rate(name){ const p=S().profiles.find(x=>x.name===name); return p?.role==='owner'?100:(p?.rate??50); },
  earn(name,from,to){
    const inR=d=>(!from||d>=from)&&(!to||d<=to);
    const jobs=S().appointments.filter(a=>a.staff===name&&a.pay!=='bekliyor'&&inR(a.date));
    const ciro=jobs.reduce((s,a)=>s+(+a.price||0),0), rate=Q.rate(name), share=Math.round(ciro*rate/100);
    const paid=S().tx.filter(t=>t.cat==='hakedis'&&t.who===name&&inR(t.date)).reduce((s,t)=>s+t.amount,0);
    return {jobs:jobs.length, ciro, rate, share, paid};
  },
  owed(name){ const e=Q.earn(name); return e.share-e.paid; },   // tüm zamanlar: dükkânın çalışana borcu
  customer(name){
    const k=L(name), list=S().appointments.filter(a=>L(a.name)===k).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
    const done=list.filter(a=>a.pay!=='bekliyor');
    return {list, visits:list.length, spent:done.reduce((s,a)=>s+(+a.price||0),0), last:list.find(a=>a.date<=today())?.date, debt:Q.balanceOf(name)};
  },
  balanceOf: n => (Q.balances().find(b=>L(b.name)===L(n))||{bal:0}).bal,
};

/* Kayıt ekleme işlemleri */
const Act = {
  tx(type,amount,desc,cat='genel',method='nakit',who){ S().tx.push({id:uid(),date:today(),time:nowTime(),type,amount,desc,cat,method,...(who?{who}:{})}); DB.save(); },
  debt(kind,name,amount,desc='',method='nakit'){ S().debts.push({id:uid(),date:today(),time:nowTime(),name,amount,kind,desc,method}); DB.save(); },
};
