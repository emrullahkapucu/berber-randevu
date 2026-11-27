'use strict';
/* ============================================================
   3. VERİ KATMANI
   Şimdilik telefonda saklanıyor. Sunucu (Supabase) bağlanınca
   sadece bu bölüm değişecek; ekranların kodu aynı kalacak.
   ============================================================ */
const DB = (() => {
  const KEY = 'berber.v3';
  const defaults = () => ({
    shop:'Örnek Berber', staff:['Murat','Kerem'], open:'09:00', close:'21:00',
    services:[{n:'Saç kesimi',p:300},{n:'Sakal',p:150},{n:'Saç + Sakal',p:400},{n:'Çocuk tıraşı',p:200},{n:'Cilt bakımı',p:250}],
    notify:{ phone:'05001112233', morning:'08:30', before:60, on:true },
  });
  const demo = () => {
    const T=today(), A=(date,time,name,service,price,staff,pay)=>({id:uid(),date,time,name,phone:'',service,price,staff,pay});
    const B=(date,name,amount)=>({id:uid(),date,time:'12:00',name,amount,kind:'borc',desc:'Eski hesap'});
    return { v:2, settings:defaults(), customers:{},
      appointments:[
        A(T,'11:00','Burak Koç','Saç kesimi',300,'Kerem','kart'), A(T,'11:30','Cem Tunç','Cilt bakımı',250,'Murat','nakit'),
        A(T,'12:30','Osman Polat','Saç kesimi',300,'Kerem','nakit'), A(T,'13:30','Ali Şahin','Çocuk tıraşı',200,'Murat','kart'),
        A(T,'16:30','Ahmet Yılmaz','Saç + Sakal',400,'Murat','veresiye'), A(T,'17:30','Serkan Kurt','Saç kesimi',300,'Murat','bekliyor'),
        A(T,'18:00','Hasan Kaya','Saç kesimi',300,'Murat','bekliyor'), A(T,'19:00','Mert Aydın','Sakal',150,'Kerem','bekliyor'),
        A(addDays(T,1),'10:00','Mehmet Demir','Saç + Sakal',400,'Murat','bekliyor'), A(addDays(T,1),'15:00','Yusuf Erdem','Saç kesimi',300,'Kerem','bekliyor'),
      ],
      tx:[{id:uid(),date:T,time:'10:00',type:'out',amount:450,method:'nakit',desc:'Malzeme',cat:'malzeme'}],
      debts:[B(addDays(T,-3),'Serkan Kurt',800),B(addDays(T,-3),'Kemal Aslan',1050),B(addDays(T,-6),'Mehmet Demir',800),B(addDays(T,-15),'Murat Arslan',300)],
    };
  };
  let s;
  if(SERVER) s = {v:3, settings:defaults(), customers:{}, appointments:[], tx:[], debts:[], profiles:[]};
  else { try { s = JSON.parse(localStorage.getItem(KEY)); } catch(e) {} if(!s) s = demo(); }
  s.settings = {...defaults(), ...s.settings, notify:{...defaults().notify, ...(s.settings||{}).notify}};
  // Profiller (önizleme): sunucuda PIN'ler şifrelenmiş tutulur ve sunucu doğrular
  if(!Array.isArray(s.profiles)||!s.profiles.length)
    s.profiles=(s.settings.staff||['Usta']).map((n,i)=>({id:uid(),name:n,role:i?'staff':'owner',pin:i?String(2222+(i-1)*1111).slice(0,4):'1111',mustChange:!!i}));
  const syncStaff=()=>{ s.settings.staff=s.profiles.map(p=>p.name); };
  syncStaff();
  return {
    get s(){ return s; },
    syncStaff(){ s.settings.staff=s.profiles.map(p=>p.name); },
    save(){ if(SERVER) return Remote.sync(); try{ localStorage.setItem(KEY, JSON.stringify(s)); }catch(e){} },
    defaults,
    wipe(){ s = {v:2, settings:s.settings, customers:{}, appointments:[], tx:[], debts:[]}; this.save(); },
    export(){ return JSON.stringify(s,null,2); },
  };
})();
const S = () => DB.s;
