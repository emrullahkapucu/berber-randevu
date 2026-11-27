'use strict';
/* ============================================================
   7. ARAYÜZ PARÇALARI
   ============================================================ */
const UI = {
  sheet(html,cls=''){
    const old=$('ov'); if(old) old.remove();
    const o=document.createElement('div'); o.className='ov'; o.id='ov';
    o.addEventListener('click',e=>{ if(e.target===o) UI.close(); });
    o.innerHTML=`<div class="sheet ${cls}"><div class="grab"></div><button class="close" onclick="UI.close()" aria-label="Kapat">${icon('x')}</button>${html}</div>`;
    document.body.appendChild(o); UI.dragClose(o.firstElementChild);
  },
  /* Pencereyi aşağı sürükleyerek kapatma (iOS gibi) */
  dragClose(sh){
    let y0=null, dy=0;
    sh.addEventListener('touchstart',e=>{ if(sh.scrollTop>0) return; y0=e.touches[0].clientY; dy=0; sh.style.transition='none'; },{passive:true});
    sh.addEventListener('touchmove',e=>{ if(y0===null) return; dy=Math.max(0,e.touches[0].clientY-y0); if(dy>0){ sh.style.transform=`translateY(${dy}px)`; } },{passive:true});
    sh.addEventListener('touchend',()=>{ if(y0===null) return; sh.style.transition='transform .3s cubic-bezier(.16,1,.3,1)';
      if(dy>110){ sh.style.transform='translateY(100%)'; setTimeout(UI.close,250); } else sh.style.transform=''; y0=null; });
  },
  close(){ const o=$('ov'); if(!o) return; o.classList.add('out'); setTimeout(()=>o.remove(),220); },
  ask(msg,yes){ UI._yes=yes; UI.sheet(`<h2>Emin misin?</h2><p class="muted" style="margin:6px 0 10px">${esc(msg)}</p><button class="btn danger" onclick="UI.close();UI._yes()">Evet, sil</button><button class="btn" onclick="UI.close()">Vazgeç</button>`); },
  toast(m,kind='ok'){ const t=$('toast'); t.innerHTML=`<span class="ti ${kind}">${kind==='ok'?'✓':'!'}</span>${esc(m)}`; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show'); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove('show'),2400); },
  seg(id){ return document.querySelector(`#${id} .on`)?.dataset.v; },
  pick(b){ const bs=[...b.parentNode.querySelectorAll('button')]; bs.forEach(x=>x.classList.remove('on')); b.classList.add('on'); b.parentNode.style.setProperty('--i',bs.indexOf(b)); },
  segment(id,opts,val,on='UI.pick(this)'){ const i=Math.max(0,opts.findIndex(o=>o[0]===val)); return `<div class="seg" id="${id}" style="--n:${opts.length};--i:${i}">${opts.map(([v,l])=>`<button type="button" data-v="${v}" class="${v===val?'on':''}" onclick="${on}">${l}</button>`).join('')}</div>`; },
};
