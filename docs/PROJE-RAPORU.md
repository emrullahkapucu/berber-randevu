# Berber Randevu — Proje Raporu

Bu rapor uygulamanın nasıl çalıştığını, neden bu şekilde tasarlandığını ve güvenliğin nasıl sağlandığını anlatır.

## 1. Problem ve çözüm

Bir berber dükkânında randevular deftere, veresiyeler ayrı bir deftere, günlük kasa ise akılda tutuluyordu. Çalışanlar yüzde usulüyle çalıştığı için (yaptıkları işin %50'si onların) kimin ne kadar hak ettiğini hesaplamak da ayrı bir işti.

Bu uygulama hepsini tek yerde topluyor:

- Randevu takvimi (çalışan bazlı)
- Kasa: giren-çıkan, nakit-kart
- Veresiye defteri
- Çalışanların hakediş hesabı
- Sabah özeti ve randevu hatırlatma bildirimleri
- Türkçe sesli komutla kayıt

Uygulama iPhone'da ana ekrana eklenip normal bir uygulama gibi kullanılıyor (PWA). App Store'a gerek yok.

## 2. Mimari

```mermaid
flowchart LR
    A[iPhone<br/>PWA: HTML + CSS + JS] -->|giriş, veri, RPC| B[(Supabase<br/>PostgreSQL + Auth)]
    B -->|Realtime: anlık güncelleme| A
    C[pg_cron<br/>her 5 dk] -->|gizli anahtarla istek| D[Edge Function<br/>bildirim]
    D -->|push_run: ne gönderilecek?| B
    D -->|Web Push, şifreli| E[Apple Push Servisi]
    E --> A
    F[Cloudflare Pages] -->|statik dosyalar| A
```

| Katman | Teknoloji | Görevi |
|---|---|---|
| Arayüz | HTML, CSS, JavaScript (çerçevesiz) | Ekranlar, sesli komut, demo modu |
| Veritabanı | Supabase PostgreSQL | Veriler + tüm yetki kontrolleri |
| Kimlik doğrulama | Supabase Auth | Dükkân hesabıyla giriş |
| Canlı senkron | Supabase Realtime | Bir telefonda eklenen randevu diğerlerinde anında görünür |
| Zamanlayıcı | pg_cron | Her 5 dakikada bildirim kontrolü |
| Bildirim gönderimi | Supabase Edge Function (Deno/TypeScript) | Web Push mesajlarını şifreleyip gönderir |
| Barındırma | Cloudflare Pages | Ücretsiz, hızlı statik yayın |

### Arayüz dosyaları

| Dosya | Görevi |
|---|---|
| `js/yardimcilar.js` | Tarih, para biçimi, ikonlar gibi ortak küçük fonksiyonlar; sunucu ayarı (`CONFIG`) |
| `js/veri.js` | Uygulamanın veri deposu; demo modunda tarayıcıya kaydeder |
| `js/sunucu.js` | Supabase bağlantısı: giriş, veri okuma/yazma, canlı senkron |
| `js/hesaplar.js` | Kasa toplamları, veresiye bakiyeleri gibi hesaplar |
| `js/whatsapp.js` | WhatsApp ile hatırlatma mesajı hazırlama |
| `js/sesli-komut.js` | Konuşulan cümleyi anlayıp kayda çeviren bölüm ve onay kartı |
| `js/bildirim.js` | Telefonu bildirimlere kaydetme (Web Push) |
| `js/arayuz.js` | Açılır pencere, bildirim balonu gibi ortak arayüz parçaları |
| `js/ekranlar.js` | Randevu, kasa, veresiye, kazanç ekranları |
| `js/uygulama.js` | Butonların çağırdığı işlemler, giriş ve profil akışı |
| `js/baslat.js` | Uygulamayı başlatır |
| `css/style.css` | Tüm tasarım: renkler, ölçüler, animasyonlar |
| `sw.js` | Uygulama kapalıyken bildirimi gösteren service worker |

## 3. Veritabanı

| Tablo | Ne tutuyor |
|---|---|
| `shops` | Dükkânlar, abonelik bitiş tarihi (`paid_until`), ayarlar |
| `shop_logins` | Her dükkânın tek giriş hesabı (kullanıcı adı → Supabase kullanıcısı) |
| `profiles` | Dükkândaki kişiler: rol (sahip/çalışan), şifrelenmiş PIN, yüzde oranı, kilit bilgisi |
| `active_profiles` | Hangi telefonda hangi profilin açık olduğu |
| `admins` | Platform yöneticileri (dükkân açan, abonelik uzatan kişi) |
| `appointments` | Randevular: tarih, saat, müşteri, hizmet, ücret, berber, ödeme şekli |
| `transactions` | Kasa hareketleri (giren/çıkan), çalışana ödenen hakediş |
| `debts` | Veresiye: borç yazma ve ödeme kayıtları |
| `customers` | Müşteri rehberi |
| `push_subscriptions` | Bildirim izni veren telefonlar |
| `app_config` | Gizli sistem ayarları (bildirim anahtarları, zamanlayıcı şifresi) |

Her iş tablosunda `shop_id` var. Böylece birden fazla dükkân aynı veritabanını kullanırken birbirinin verisini göremiyor (**multi-tenant** yapı).

## 4. Giriş ve yetki sistemi

Giriş iki aşamalı:

1. **Dükkân hesabı:** Dükkân kullanıcı adı ve şifresiyle giriş yapılır (Supabase Auth). Kullanıcı adı arka planda `kullaniciadi@berber-randevu.app` e-postasına çevrilir.
2. **Profil + PIN:** Açılan ekranda kişi kendi profilini seçer ve 4 haneli PIN'ini girer.

Bu yapıyı seçme nedenim: dükkândaki telefon ve tablet ortak kullanılıyor. Herkese ayrı e-posta hesabı açmak yerine dükkân tek hesapla giriyor, kişiler PIN ile ayrılıyor.

Yetkiyi belirleyen dört veritabanı fonksiyonu var:

| Fonksiyon | Döndürdüğü |
|---|---|
| `my_shop()` | Giriş yapan hesabın dükkânı. **Abonelik bittiyse boş döner**, yani hiçbir veriye erişilemez |
| `my_profile()` | Bu telefonda şu an açık olan profil |
| `is_owner()` | Açık profil dükkân sahibi mi? |
| `is_admin()` | Giriş yapan kişi platform yöneticisi mi? |

Kurallar:

- **Çalışan** sadece kendi randevularını ve kendi kazancını görür.
- **Kasa ve veresiye** sadece dükkân sahibine açıktır.
- **Dükkân adı** sadece yönetim panelinden değişir.
- **Abonelik** bitince dükkânın tüm verilerine erişim kendiliğinden kapanır.

## 5. Güvenlik

### 5.1 Yetki kontrolü veritabanında (Row Level Security)

Kim neyi görebilir sorusunun cevabı arayüzde değil, veritabanında veriliyor. Örneğin randevu tablosunun kuralı:

```sql
create policy data_appointments on public.appointments for all
  using      (shop_id = my_shop() and (is_owner() or staff_id = my_profile()))
  with check (shop_id = my_shop() and (is_owner() or staff_id = my_profile()));
```

- `using` → hangi satırları **okuyabilir**
- `with check` → hangi satırları **yazabilir**

Bu neden önemli: birisi tarayıcıdan JavaScript kodunu değiştirse ya da API'ye doğrudan istek atsa bile, veritabanı ona yetkisi olmayan satırı vermez. Arayüzdeki gizleme sadece görüntü içindir; asıl koruma veritabanındadır.

### 5.2 PIN güvenliği

- PIN'ler **asla düz metin saklanmaz.** `pgcrypto` eklentisinin `crypt()` fonksiyonuyla **bcrypt** algoritmasıyla şifrelenir (`gen_salt('bf')`).
- **5 yanlış denemede profil 5 dakika kilitlenir** (`failed` ve `locked_until` sütunları). Böylece 4 haneli PIN deneme-yanılmayla kırılamaz.
- Yönetici ya da sahip tarafından verilen PIN **geçicidir** (`must_change`); kişi ilk girişte kendi PIN'ini belirler.
- **Kolay tahmin edilen PIN'ler reddedilir:** 1111, 1234, 2580 gibi. Dükkândaki başka birinin PIN'iyle aynı PIN de seçilemez.

### 5.3 Hassas işlemler fonksiyonlarla

`profiles` tablosuna uygulama doğrudan erişemiyor. PIN kontrolü, profil ekleme, PIN değiştirme gibi işlemler `security definer` fonksiyonlarla yapılıyor:

- Fonksiyon kendi içinde yetkiyi kontrol ediyor (örneğin `if not is_owner() then raise exception ...`).
- Her fonksiyonda `set search_path = public` sabitlenmiş. Bu, başka bir şemaya aynı isimli sahte fonksiyon koyarak saldırı yapılmasını engelliyor.
- Profil listesi döndürülürken **PIN hash'leri asla dışarı verilmiyor.**

### 5.4 Bildirim sisteminin korunması

- Bildirim fonksiyonunu sadece zamanlayıcı çağırabilir: istekte veritabanında saklanan rastgele bir gizli anahtar (`x-cron-secret`) olmalı.
- Bildirim anahtarları (VAPID) ilk çalışmada otomatik üretilir ve sadece veritabanında, kurallarla kapatılmış `app_config` tablosunda durur.
- Bildirim içerikleri alıcının anahtarıyla **uçtan uca şifrelenir** (RFC 8291). Apple'ın sunucusu bile mesajı okuyamaz.

### 5.5 Bilinen sınırlar ve geliştirme fırsatları

- **4 haneli PIN** kısa bir şifre. Kilit mekanizması deneme-yanılmayı yavaşlatıyor ama dükkân hesabının şifresi asıl koruma katmanı.
- **Sahibin PIN'i her profili açar** (bilinçli tercih: sahip çalışanın ekranına bakabilsin). Bu yüzden sahip PIN'inin güçlü seçilmesi önemli.
- Arayüzdeki Supabase anahtarı (`publishable key`) herkese açık olacak şekilde tasarlanmıştır. Güvenlik bu anahtara değil, RLS kurallarına dayanır.
- İleride: giriş için SMS doğrulaması, yönetici işlemleri için kayıt (audit log).

## 6. Sesli komut

Yapay zekâ servisi kullanmadan, telefonun kendi ses tanıma özelliğiyle (Web Speech API) ve kural tabanlı bir çözümleyiciyle çalışıyor. Böylece ücretsiz ve internet gecikmesi yok.

Akış:

1. **Ses → metin:** Telefon konuşmayı yazıya çevirir.
2. **Normalleştirme (`norm`):** "dokuz", "üç yüz" gibi sayı kelimeleri rakama çevrilir.
3. **Niyet bulma (`plan`):** Cümle kalıplara göre sınıflandırılır: randevu ekle, iptal, veresiye yaz, ödeme alındı, para girdi/çıktı, günlük özet...
4. **Ayrıştırma:** Gün ("yarın"), saat ("öğleden sonra üçte" → 15:00), müşteri adı, hizmet ve tutar çıkarılır.
5. **Eksik kontrolü:** Saat ya da isim anlaşılmadıysa kullanıcıya soru sorulur.
6. **Onay kartı:** Kayıttan önce ne anlaşıldığı gösterilir, kullanıcı onaylayınca kaydedilir.

Örnek: *"Yarın sabah dokuzda Ahmet saç sakal"* → yarın 09:00, Ahmet, Saç + Sakal, ücret hizmet listesinden.

## 7. Bildirimler

1. `pg_cron` her 5 dakikada `bildirim` fonksiyonunu çağırır.
2. Fonksiyon veritabanındaki `push_run()`'a "şu an ne gönderilmeli?" diye sorar:
   - **Sabah özeti:** Ayarlanan saatte (varsayılan 08:30), günde bir kez. Sahip tüm randevuları, çalışan sadece kendisininkileri görür. Aynı gün iki kez gitmemesi için `notify_log` tablosuna kaydedilir.
   - **Randevu hatırlatma:** Randevudan 60 dakika önce, sahibe ve o randevunun berberine. Gönderilen randevu işaretlenir, tekrar gitmez.
3. Mesajlar şifrelenip VAPID imzasıyla gönderilir.
4. Telefon artık bildirim almıyorsa (404/410 yanıtı) kaydı otomatik silinir.

WhatsApp yerine Web Push seçmemin nedeni: tamamen ücretsiz ve harici bir servise bağımlı değil.

## 8. Diğer özellikler

- **Canlı senkron:** Supabase Realtime ile dükkândaki tüm telefonlar aynı veriyi anında görür.
- **Demo modu:** `web/index.html` dosyası doğrudan tarayıcıda açılırsa örnek verilerle çalışır, veriler tarayıcıda (localStorage) tutulur. Sunucu kurmadan denemek için.
- **Yönetim paneli:** Platform yöneticisi dükkân açar, aboneliği uzatır/kapatır, sahibin PIN'ini sıfırlar.

## 9. Teknik kararlar

| Karar | Neden |
|---|---|
| PWA (web uygulaması) | App Store hesabı ve onay süreci gerekmiyor, iPhone'a ana ekrandan kuruluyor |
| Çerçevesiz JavaScript | Kurulum ve derleme adımı yok, dosyalar doğrudan yayınlanıyor |
| Supabase | Veritabanı, giriş, canlı senkron ve sunucu fonksiyonları tek yerde; ücretsiz katman yeterli |
| Yetkiler veritabanında | Arayüz atlatılsa bile veri korunuyor |
| Kural tabanlı sesli komut | API maliyeti yok, gecikme yok |
| Web Push | Ücretsiz bildirim |
| Cloudflare Pages | Ücretsiz ve hızlı statik barındırma |
| Abonelik kontrolü veritabanında | Süresi biten dükkân ek kod gerekmeden kapanıyor |
