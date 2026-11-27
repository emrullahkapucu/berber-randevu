'use strict';
/* ============================================================
   6c. iPHONE BİLDİRİMLERİ (Web Push)
   ============================================================ */
const Push = {
  supported: () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
  standalone: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  key(b64){ const s=atob(b64.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((b64.length+3)%4)); return Uint8Array.from(s,c=>c.charCodeAt(0)); },
  async reg(){ return (await navigator.serviceWorker.getRegistration()) || navigator.serviceWorker.register('sw.js'); },
  async sub(){ if(!Push.supported()) return null; const r=await navigator.serviceWorker.getRegistration(); return r ? r.pushManager.getSubscription() : null; },
  /* Bu telefonda açık mı? */
  async state(){
    if(!SERVER) return 'demo';
    if(!Push.supported()) return Push.standalone()?'unsupported':'browser';
    const s=await Push.sub(); if(!s) return 'off';
    try{ const st=await Remote.rpc('push_status',{p_endpoint:s.endpoint}); return st.on?'on':'off'; }catch(e){ return 'off'; }
  },
  async enable(){
    const key=await Remote.rpc('vapid_public_key'); if(!key) throw new Error('Bildirim sistemi hazırlanıyor, birkaç dakika sonra tekrar dene.');
    const perm=await Notification.requestPermission(); if(perm!=='granted') throw new Error('Bildirim izni verilmedi. iPhone Ayarlar > Bildirimler bölümünden açabilirsin.');
    const r=await Push.reg(); await navigator.serviceWorker.ready;
    let s=await r.pushManager.getSubscription();
    if(s){ const old=s.options&&s.options.applicationServerKey; if(old && btoa(String.fromCharCode(...new Uint8Array(old))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')!==key){ await s.unsubscribe(); s=null; } }
    if(!s) s=await r.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:Push.key(key)});
    const j=s.toJSON(); await Remote.rpc('save_push',{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth});
  },
  async disable(){ const s=await Push.sub(); if(s){ try{ await Remote.rpc('delete_push',{p_endpoint:s.endpoint}); }catch(e){} await s.unsubscribe(); } },
};
