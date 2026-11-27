# Berber Randevu

Berber dükkânları için randevu, kasa ve veresiye yönetimi. iPhone'da ana ekrana eklenerek uygulama gibi kullanılan bir web uygulaması (PWA). Birden fazla dükkânın aynı altyapıyı ayrı verilerle kullanabildiği, abonelik kontrollü bir yapıya sahiptir.

Uygulamanın mimarisi, veritabanı yapısı ve güvenlik tasarımı için: [Proje Raporu](docs/PROJE-RAPORU.md)

## Özellikler

- **Randevu:** Günlük liste ve saat çizelgesi (takvim) görünümü, çalışan bazlı boş saatler, sola kaydırarak hızlı ödeme
- **Sesli komut:** "Yarın sabah dokuzda Ahmet saç sakal", "Mehmet 300 lira verdi" gibi Türkçe komutlar; kayıttan önce onay kartı
- **Kasa:** Günlük / haftalık / aylık giren-çıkan, nakit-kart oranı, son 7 gün grafiği
- **Veresiye:** Kişi bazlı borç takibi, ödeme alma, WhatsApp ile hatırlatma
- **Yüzde usulü çalışanlar:** Çalışanın yaptığı işten payı, ödenen ve kalan hakediş
- **Profiller ve PIN:** Dükkân hesabıyla giriş, ardından profil seçimi; her kişi kendi PIN'ini belirler. Çalışan sadece kendi randevularını ve kazancını görür, kasa ve veresiye sadece dükkân sahibine açıktır
- **Müşteri kartı:** Ziyaret geçmişi, toplam harcama, borç
- **Yönetim paneli:** Dükkân açma, abonelik uzatma / kapatma, sahip PIN'i sıfırlama
- **Bildirimler:** iPhone'a her sabah 08:30'da günün özeti ve her randevudan 1 saat önce hatırlatma (Web Push, ücretsiz)
- **Canlı senkron:** Aynı dükkândaki telefonlar arasında anlık güncelleme

## Teknoloji

- **Arayüz:** HTML / CSS / JavaScript (çerçevesiz, derleme adımı yok), PWA
- **Sunucu:** Supabase (PostgreSQL, Auth, Realtime, Edge Functions, pg_cron)
- **Güvenlik:** Tüm yetki kontrolleri veritabanında Row Level Security ve `security definer` fonksiyonlarla yapılır. PIN'ler bcrypt ile saklanır, 5 yanlış denemede 5 dakika kilitlenir
- **Barındırma:** Cloudflare Pages

## Klasör yapısı

```
web/index.html       Sayfa iskeleti
web/css/style.css    Tasarım (renkler, ölçüler, animasyonlar)
web/js/              Uygulama kodu, görevlerine göre ayrılmış dosyalar
web/sw.js            Bildirimleri gösteren service worker
supabase/schema.sql  Veritabanı şeması (ilk kurulum)
supabase/migrations/ Sonraki şema güncellemeleri
supabase/functions/  Bildirim gönderen Edge Function
docs/                Proje raporu
```

## Kurulum

1. Supabase'de yeni proje oluştur. SQL Editor'de sırasıyla `supabase/schema.sql` ve `supabase/migrations/` altındaki dosyaları çalıştır.
2. Authentication ayarlarında yeni kullanıcı kaydını ve e-posta onayını kapat.
3. Yönetici hesabını Authentication > Users bölümünden oluştur ve `admins` tablosuna ekle:
   ```sql
   insert into public.admins (user_id) select id from auth.users where email = 'yonetici@ornek.com';
   ```
4. `web/index.html` içindeki `CONFIG` alanına proje adresini ve publishable anahtarı yaz. `supabase/migrations/003_bildirimler.sql` içindeki `PROJE-ADRESIN` kısmını da kendi proje adresinle değiştir.
5. `web/` klasörünü Cloudflare Pages'e yükle.
6. Bildirimler için Supabase > Edge Functions'ta `bildirim` adıyla `supabase/functions/bildirim/index.ts` dosyasını yayınla (Verify JWT kapalı). VAPID anahtarları ilk çalışmada otomatik üretilir.
7. Uygulamaya yönetici hesabıyla girip yönetim panelinden dükkân aç, ardından dükkânın giriş hesabını (`kullaniciadi@berber-randevu.app`) Supabase'de oluştur.

Yerelde denemek için `web/index.html` dosyasını doğrudan tarayıcıda açmak yeterli; bu durumda örnek verili deneme modu çalışır.

## Görseller

Arayüzdeki fotoğraflar [Unsplash](https://unsplash.com) lisansı kapsamında kullanılmaktadır.
