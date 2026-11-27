// =====================================================================
//  Berber Randevu — "bildirim" Edge Function
//  Zamanlayıcı (pg_cron) her 5 dakikada bir çağırır. Gönderilecek bildirimleri
//  veritabanından alır ve iPhone'lara Web Push ile iletir.
//  Supabase panelinde: Edge Functions > Deploy a new function > Via Editor
//  Ad: bildirim · "Verify JWT" KAPALI (istek, veritabanındaki gizli anahtarla doğrulanır)
// =====================================================================

// ---------- Web Push: RFC 8291 (aes128gcm) şifreleme + RFC 8292 VAPID imzası ----------

const enc = new TextEncoder();
const b64u = {
  enc(buf) { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec(str) { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); },
};
const concat = (...arrs) => { const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of arrs) { out.set(a, o); o += a.length; } return out; };
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

// Yeni VAPID anahtar çifti (public: 65 bayt sıkıştırılmamış nokta, private: 32 bayt)
async function generateVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const pub = concat(new Uint8Array([4]), b64u.dec(jwk.x), b64u.dec(jwk.y));
  return { publicKey: b64u.enc(pub), privateKey: jwk.d };
}

// VAPID JWT (ES256) ve Authorization başlığı
async function vapidHeader(endpoint, subject, publicKey, privateKey) {
  const pub = b64u.dec(publicKey);
  const key = await crypto.subtle.importKey('jwk',
    { kty: 'EC', crv: 'P-256', d: privateKey, x: b64u.enc(pub.slice(1, 33)), y: b64u.enc(pub.slice(33, 65)), ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u.enc(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u.enc(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u.enc(sig)}, k=${publicKey}`;
}

// Mesajı alıcının anahtarlarıyla şifrele (aes128gcm, tek kayıt)
async function encryptPayload(p256dh, auth, payload, opts = {}) {
  const uaPublic = b64u.dec(p256dh), authSecret = b64u.dec(auth);
  const eph = opts.eph || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));

  const prkKey = await hmac(authSecret, shared);
  const ikm = (await hmac(prkKey, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])))).slice(0, 32);
  const salt = opts.salt || crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);

  const plain = concat(enc.encode(payload), new Uint8Array([2]));   // 0x02 = son kayıt
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain));

  const rs = new Uint8Array([0, 0, 16, 0]);                          // kayıt boyutu 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

// Tek bildirim gönder; HTTP durum kodunu döndürür
async function sendPush(sub, payload, vapid) {
  const body = await encryptPayload(sub.p256dh, sub.auth, payload);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Authorization': await vapidHeader(sub.endpoint, vapid.subject, vapid.publicKey, vapid.privateKey),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'TTL': '3600',
      'Urgency': 'high',
    },
    body,
  });
  return res.status;
}

// ---------- Fonksiyon ----------
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const API_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY')!;

async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: API_KEY, Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify(args),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

Deno.serve(async (req) => {
  const secret = req.headers.get('x-cron-secret') || '';
  if (!secret) return new Response('Yetkisiz', { status: 401 });
  try {
    let job = await rpc('push_run', { p_secret: secret });

    // İlk çalışma: bildirim anahtarlarını üret ve veritabanına kaydet
    if (!job.public) {
      const k = await generateVapidKeys();
      await rpc('push_set_keys', { p_secret: secret, p_public: k.publicKey, p_private: k.privateKey });
      job = { ...job, public: k.publicKey, private: k.privateKey };
    }

    const vapid = { publicKey: job.public, privateKey: job.private, subject: job.subject || 'mailto:destek@berber-randevu.app' };
    let sent = 0, removed = 0, failed = 0;
    for (const it of job.items || []) {
      const payload = JSON.stringify({ title: it.title, body: it.body, tag: it.tag });
      try {
        const status = await sendPush(it, payload, vapid);
        if (status === 404 || status === 410) { await rpc('push_remove', { p_secret: secret, p_endpoint: it.endpoint }); removed++; }
        else if (status >= 200 && status < 300) sent++;
        else { failed++; console.error('push', status, it.endpoint); }
      } catch (e) { failed++; console.error('push hata', e); }
    }
    return Response.json({ sent, removed, failed });
  } catch (e) {
    console.error(e);
    return new Response(String(e), { status: 500 });
  }
});
