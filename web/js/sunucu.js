'use strict';
/* ============================================================
   3b. SUNUCU BAĞLANTISI (Supabase)
   Ekranlar telefondaki kopyayla çalışır; her kayıtta sadece değişen
   satırlar sunucuya gider. Başka telefondan gelen değişiklikler canlı yansır.
   ============================================================ */
const Remote = (() => {
  const toPhone = p => { const d=(p||'').replace(/\D/g,''); return d.length===12&&d.startsWith('90')?'0'+d.slice(2):p||''; };
  const intl = p => { let d=(p||'').replace(/\D/g,''); if(d.startsWith('0')) d='9'+d; else if(d.length===10) d='90'+d; return d||null; };
  const pid = n => n ? (S().profiles.find(p=>p.name===n)?.id||null) : null;
  const pname = id => S().profiles.find(p=>p.id===id)?.name||'';
  const M = {
    appointments:{ from:r=>({id:r.id,date:r.date,time:hm(r.time),name:r.name,phone:r.phone||'',service:r.service,price:+r.price,staff:r.staff||'',pay:r.pay,reminded:!!r.reminded_at,reminded_at:r.reminded_at||null}),
      to:a=>{ if(a.reminded&&!a.reminded_at) a.reminded_at=new Date().toISOString(); if(!a.reminded) a.reminded_at=null;
        return {id:a.id,shop_id:R.shopId,date:a.date,time:a.time,name:a.name,phone:a.phone||null,service:a.service,price:+a.price||0,staff:a.staff||null,staff_id:pid(a.staff),pay:a.pay,reminded_at:a.reminded_at}; } },
    transactions:{ from:r=>({id:r.id,date:r.date,time:hm(r.time),type:r.type,amount:+r.amount,method:r.method,desc:r.description||'',cat:r.category,who:pname(r.profile_id)||undefined}),
      to:t=>({id:t.id,shop_id:R.shopId,date:t.date,time:t.time,type:t.type,amount:+t.amount,method:t.method||'nakit',description:t.desc||null,category:t.cat||'genel',profile_id:pid(t.who)}) },
    debts:{ from:r=>({id:r.id,date:r.date,time:hm(r.time),name:r.name,amount:+r.amount,kind:r.kind,desc:r.description||'',method:r.method||'nakit'}),
      to:d=>({id:d.id,shop_id:R.shopId,date:d.date,time:d.time,name:d.name,amount:+d.amount,kind:d.kind,description:d.desc||null,method:d.method||'nakit'}) },
  };
  const lists = () => { const o=App.isOwner(); return {appointments:S().appointments, transactions:o?S().tx:[], debts:o?S().debts:[]}; };
  const R = {
    sb:null, shopId:null, st:null, ready:false, snap:{appointments:new Map(),transactions:new Map(),debts:new Map(),customers:new Map()},
    init(){ R.sb=supabase.createClient(CONFIG.url, CONFIG.key, {auth:{persistSession:true, autoRefreshToken:true, storageKey:'berber-auth'}}); },
    email:u => { u=u.trim().toLowerCase(); return u.includes('@')?u:`${u}@${CONFIG.domain}`; },
    async login(u,pw){ const {error}=await R.sb.auth.signInWithPassword({email:R.email(u), password:pw}); if(error) throw error; },
    async signOut(){ try{ await R.rpc('leave_profile'); }catch(e){} await R.sb.auth.signOut(); },
    async session(){ return (await R.sb.auth.getSession()).data.session; },
    async rpc(fn,args){ const {data,error}=await R.sb.rpc(fn,args||{}); if(error) throw error; return data; },
    async status(){ R.st=await R.rpc('my_status'); R.shopId=R.st.shop?.id||null; return R.st; },
    apply(st){
      const s=S(), sh=st.shop||{}, cfg=sh.settings||{};
      Object.assign(s.settings,{shop:sh.name||'', open:cfg.open||'09:00', close:cfg.close||'21:00',
        services:(cfg.services&&cfg.services.length)?cfg.services:DB.defaults().services,
        notify:{phone:toPhone(sh.notify_phone), morning:hm(sh.morning_time)||'08:30', before:sh.remind_before||60, on:true}});
      s.profiles=(st.profiles||[]).map(p=>({id:p.id,name:p.name,role:p.role,rate:p.rate??50,photo:p.photo||null}));
      DB.syncStaff(); R.ready=true;
    },
    async refresh(){ R.apply(await R.status()); },
    /* PostgREST en fazla 1000 satır döndürür; sayfa sayfa hepsini al */
    async all(build){ let out=[], from=0; for(;;){ const {data,error}=await build().range(from,from+999); if(error) throw error; out=out.concat(data); if(data.length<1000) return out; from+=1000; } },
    async load(){
      const s=S(), owner=App.isOwner();
      const [a,c,t,d,po]=await Promise.all([
        R.all(()=>R.sb.from('appointments').select('*').order('date').order('time')),
        R.all(()=>R.sb.from('customers').select('*')),
        owner?R.all(()=>R.sb.from('transactions').select('*')):[],
        owner?R.all(()=>R.sb.from('debts').select('*')):[],
        owner?[]:R.rpc('my_payouts')]);
      s.appointments=a.map(M.appointments.from);
      s.customers=Object.fromEntries(c.map(x=>[x.name_key,toPhone(x.phone)]));
      s.tx=owner?t.map(M.transactions.from):(po||[]).map(x=>({id:x.id,date:x.date,time:hm(x.time),type:'out',amount:+x.amount,method:x.method,desc:x.description||'',cat:'hakedis',who:App.me()?.name}));
      s.debts=d.map(M.debts.from);
      R.snapshot();
    },
    snapshot(){
      const L2=lists(); for(const tb in M) R.snap[tb]=new Map(L2[tb].map(x=>{ const r=M[tb].to(x); return [r.id,JSON.stringify(r)]; }));
      R.snap.customers=new Map(Object.entries(S().customers).map(([k,v])=>[k,v||'']));
    },
    /* Değişen satırları bul ve gönder */
    async sync(){
      if(!R.ready||!App.me()) return;
      if(R.busy){ R.again=true; return; } R.busy=true; R.syncing=true;
      try{
        do{ R.again=false; const L2=lists();
          for(const tb in M){
            const prev=R.snap[tb], cur=new Map(L2[tb].map(x=>{ const r=M[tb].to(x); return [r.id,JSON.stringify(r)]; }));
            const ups=[...cur].filter(([id,j])=>prev.get(id)!==j).map(([,j])=>JSON.parse(j)), dels=[...prev.keys()].filter(id=>!cur.has(id));
            if(ups.length){ const {error}=await R.sb.from(tb).upsert(ups); if(error) throw error; }
            if(dels.length){ const {error}=await R.sb.from(tb).delete().in('id',dels); if(error) throw error; }
            R.snap[tb]=cur;
          }
          const cprev=R.snap.customers, ccur=new Map(Object.entries(S().customers).map(([k,v])=>[k,v||'']));
          const cups=[...ccur].filter(([k,v])=>cprev.get(k)!==v).map(([k,v])=>({shop_id:R.shopId,name_key:k,name:Q.names().find(n=>L(n)===k)||cap(k),phone:intl(v)}));
          if(cups.length){ const {error}=await R.sb.from('customers').upsert(cups,{onConflict:'shop_id,name_key'}); if(error) throw error; }
          R.snap.customers=ccur;
        } while(R.again);
      }catch(e){ console.error(e); UI.toast('Kaydedilemedi: '+(e.message||'bağlantı yok'),'err'); try{ await R.load(); App.render(); }catch(_){} }
      finally{ R.busy=false; setTimeout(()=>R.syncing=false,1500); }
    },
    /* Canlı senkron: başka telefondaki değişiklik gelince yeniden yükle */
    live(){
      R.ch?.unsubscribe();
      const f='shop_id=eq.'+R.shopId, ch=R.sb.channel('shop-'+R.shopId);
      ['appointments','transactions','debts','customers'].forEach(t=>ch.on('postgres_changes',{event:'*',schema:'public',table:t,filter:f},()=>R.soon()));
      R.ch=ch.subscribe();
    },
    soon(){ clearTimeout(R.t); R.t=setTimeout(async()=>{ if(R.busy||R.syncing) return R.soon(); try{ await R.load(); if(!$('ov')&&!$('voice')) App.render(); }catch(e){} },700); },
    stop(){ R.ch?.unsubscribe(); R.ch=null; const s=S(); s.appointments=[]; s.tx=[]; s.debts=[]; s.customers={}; R.snapshot(); },
    intl, toPhone,
  };
  return R;
})();
