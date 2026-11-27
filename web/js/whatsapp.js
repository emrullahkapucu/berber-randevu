'use strict';
/* ============================================================
   5. WHATSAPP
   ============================================================ */
const WA = {
  url(phone,msg){ let d=(phone||'').replace(/\D/g,''); if(d.startsWith('0')) d='9'+d; else if(d.length===10) d='90'+d; return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`; },
  open(phone,msg){ const a=document.createElement('a'); a.href=WA.url(phone,msg); a.target='_blank'; a.rel='noopener'; document.body.appendChild(a); a.click(); a.remove(); },
  daySummary(d){
    const list=Q.day(d), st=S().settings;
    if(!list.length) return `✂️ ${st.shop}\n${longDate(d)}\nRandevu yok.`;
    return `✂️ ${st.shop} · ${longDate(d)}\n${list.length} randevu\n\n`+list.map(a=>`${a.time}  ${a.name} — ${a.service} (${a.staff})`).join('\n')+`\n\nToplam: ${tl(list.reduce((s,a)=>s+a.price,0))}`;
  },
  reminder: a => `⏰ 1 saat sonra randevu\n${a.time}  ${a.name}\n${a.service} · ${a.staff}${Q.phone(a.name)?'\n📞 '+fmtPhone(Q.phone(a.name)):''}`,
};
