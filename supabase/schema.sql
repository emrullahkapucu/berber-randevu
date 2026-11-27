-- =====================================================================
--  Berber Randevu — Veritabanı şeması (Supabase / PostgreSQL)
--  Çok dükkânlı (multi-tenant): her dükkânın verisi ayrı, abonelik kontrollü.
--  Supabase panelinde: SQL Editor > New query > bu dosyayı yapıştır > Run
-- =====================================================================

-- ---------- DÜKKÂNLAR (her abone bir dükkân) ----------
create table public.shops (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  paid_until    date not null default (current_date + 14),   -- abonelik bitiş tarihi (ilk 14 gün deneme)
  notify_phone  text,                                         -- WhatsApp bildirim numarası
  morning_time  time not null default '08:30',
  remind_before int  not null default 60,                     -- dakika
  settings      jsonb not null default '{}'::jsonb,           -- hizmetler, berberler, çalışma saatleri
  note          text,                                         -- yönetici notu (ödeme bilgisi vb.)
  created_at    timestamptz not null default now()
);

-- ---------- DÜKKÂN GİRİŞ HESABI ----------
-- Her dükkânın tek bir giriş hesabı vardır (kullanıcı adı + şifre).
-- Giriş e-postası arka planda "kullaniciadi@berber-randevu.app" olarak tutulur.
-- İleride SMS'e geçince login_phone dolar; yapı değişmez.
create table public.shop_logins (
  username    text primary key check (username ~ '^[a-z0-9._-]{3,30}$'),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  login_phone text unique,
  user_id     uuid unique references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- ---------- PROFİLLER (dükkânda çalışan kişiler, her birinin PIN'i var) ----------
create table public.profiles (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null references public.shops(id) on delete cascade,
  name         text not null,
  role         text not null default 'staff' check (role in ('owner','staff')),
  pin_hash     text not null,                    -- PIN asla düz yazı saklanmaz
  must_change  boolean not null default true,
  share_rate   int  not null default 50 check (share_rate between 0 and 100),  -- yüzde usulü: yaptığı işten alacağı pay (maaşlıysa 0)    -- geçici PIN: ilk girişte kişi kendi PIN'ini belirler
  failed       int  not null default 0,          -- yanlış PIN denemesi
  locked_until timestamptz,                      -- 5 yanlışta 5 dk kilit
  sort         int  not null default 0,
  created_at   timestamptz not null default now(),
  unique (shop_id, name)
);

-- Her cihazdaki oturumun hangi profilde olduğu (aynı hesap birden çok telefonda açık olabilir)
create table public.active_profiles (
  session_id uuid primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  entered_at timestamptz not null default now()
);

-- ---------- PLATFORM YÖNETİCİLERİ ----------
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- ---------- İŞ VERİLERİ ----------
create table public.customers (
  shop_id  uuid not null references public.shops(id) on delete cascade,
  name_key text not null,                       -- küçük harfli isim (eşleştirme için)
  name     text not null,
  phone    text,
  primary key (shop_id, name_key)
);

create table public.appointments (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  date        date not null,
  time        time not null,
  name        text not null,
  phone       text,
  service     text not null,
  price       numeric(10,2) not null default 0,
  staff       text,                                   -- görünen berber adı
  staff_id    uuid references public.profiles(id) on delete set null,
  pay         text not null default 'bekliyor' check (pay in ('bekliyor','nakit','kart','veresiye')),
  reminded_at timestamptz,                      -- 1 saat önce bildirimi gönderildi mi
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index on public.appointments (shop_id, date, time);

create table public.transactions (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  date        date not null default current_date,
  time        time not null default localtime,
  type        text not null check (type in ('in','out')),
  amount      numeric(10,2) not null check (amount > 0),
  method      text not null default 'nakit' check (method in ('nakit','kart')),
  description text,
  category    text not null default 'genel',          -- 'hakedis' = çalışana ödenen pay
  profile_id  uuid references public.profiles(id) on delete set null,  -- hakediş kime ödendi
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index on public.transactions (shop_id, date);

create table public.debts (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  date        date not null default current_date,
  time        time not null default localtime,
  name        text not null,
  amount      numeric(10,2) not null check (amount > 0),
  kind        text not null check (kind in ('borc','odeme')),
  description text,
  method      text default 'nakit',
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index on public.debts (shop_id, date);

-- ---------- YARDIMCI FONKSİYONLAR ----------
create extension if not exists pgcrypto with schema extensions;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

-- Bu oturumun oturum kimliği (Supabase her girişte ayrı session_id verir)
create or replace function public.my_session() returns uuid
language sql stable as $$ select nullif(auth.jwt()->>'session_id','')::uuid $$;

-- Giriş yapan hesabın dükkânı (abonelik bitmişse NULL → hiçbir veriye erişemez)
create or replace function public.my_shop() returns uuid
language sql stable security definer set search_path = public as $$
  select l.shop_id from shop_logins l join shops s on s.id = l.shop_id
  where l.user_id = auth.uid() and s.paid_until >= (now() at time zone 'Europe/Istanbul')::date;
$$;

-- Bu cihazda şu an açık olan profil
create or replace function public.my_profile() returns uuid
language sql stable security definer set search_path = public as $$
  select a.profile_id from active_profiles a join profiles p on p.id = a.profile_id
  where a.session_id = my_session() and a.user_id = auth.uid() and p.shop_id = my_shop();
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = my_profile() and role = 'owner');
$$;

-- Uygulama açılışta bunu çağırır: dükkân, abonelik ve profil listesi (PIN'ler hariç)
create or replace function public.my_status() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'admin',    exists (select 1 from admins where user_id = auth.uid()),
    'shop',     case when s.id is null then null else json_build_object(
                  'id', s.id, 'name', s.name, 'paid_until', s.paid_until,
                  'active', s.paid_until >= (now() at time zone 'Europe/Istanbul')::date,
                  'notify_phone', s.notify_phone, 'morning_time', s.morning_time,
                  'remind_before', s.remind_before, 'settings', s.settings) end,
    'profiles', (select coalesce(json_agg(json_build_object('id',p.id,'name',p.name,'role',p.role) order by p.role, p.sort, p.created_at),'[]'::json)
                   from profiles p where p.shop_id = s.id),
    'current',  (select json_build_object('id',p.id,'name',p.name,'role',p.role) from profiles p where p.id = my_profile()))
  from (select 1) x
  left join shop_logins l on l.user_id = auth.uid()
  left join shops s on s.id = l.shop_id;
$$;

-- Profile gir: PIN doğruysa bu cihazın oturumu o profile bağlanır.
-- Dükkân sahibinin PIN'i her profili açar; çalışanınki sadece kendisini.
create or replace function public.enter_profile(p_profile uuid, p_pin text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare pr profiles; ok boolean;
begin
  select * into pr from profiles where id = p_profile and shop_id = my_shop();
  if pr.id is null then raise exception 'Profil bulunamadı ya da abonelik bitmiş'; end if;
  if pr.locked_until > now() then
    return json_build_object('ok',false,'locked_until',pr.locked_until,'error','Çok fazla yanlış deneme. Biraz sonra tekrar dene.');
  end if;
  -- Kendi PIN'iyle mi, sahibin PIN'iyle mi girdi? (sahip girerse PIN değiştirme istenmez)
  ok := pr.pin_hash = crypt(p_pin, pr.pin_hash);
  if ok and pr.must_change then
    update profiles set failed = 0, locked_until = null where id = pr.id;
    insert into active_profiles(session_id, user_id, profile_id) values (my_session(), auth.uid(), pr.id)
      on conflict (session_id) do update set profile_id = excluded.profile_id, entered_at = now();
    return json_build_object('ok',true,'must_change',true,'profile',json_build_object('id',pr.id,'name',pr.name,'role',pr.role));
  end if;
  ok := ok or exists (select 1 from profiles o where o.shop_id = pr.shop_id and o.role = 'owner' and o.pin_hash = crypt(p_pin, o.pin_hash));
  if not ok then
    update profiles set
           locked_until = case when failed + 1 >= 5 then now() + interval '5 minutes' end,
           failed       = case when failed + 1 >= 5 then 0 else failed + 1 end
     where id = pr.id;
    return json_build_object('ok',false,'error','PIN yanlış');
  end if;
  update profiles set failed = 0, locked_until = null where id = pr.id;
  insert into active_profiles(session_id, user_id, profile_id) values (my_session(), auth.uid(), pr.id)
    on conflict (session_id) do update set profile_id = excluded.profile_id, entered_at = now();
  return json_build_object('ok',true,'profile',json_build_object('id',pr.id,'name',pr.name,'role',pr.role));
end $$;

-- Kişi kendi PIN'ini belirler (ilk giriş ya da isteyince). Başka profillerin PIN'iyle aynı ve basit PIN'ler reddedilir.
create or replace function public.set_own_pin(p_new text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare me uuid := my_profile(); sh uuid := my_shop();
begin
  if me is null then raise exception 'Önce profile gir'; end if;
  if p_new !~ '^\d{4}$' then return json_build_object('ok',false,'error','PIN 4 rakam olmalı'); end if;
  if p_new ~ '^(\d)\1{3}$' or p_new in ('1234','4321','0123','9876','2580') then
    return json_build_object('ok',false,'error','Bu PIN tahmin edilmesi çok kolay, başka bir PIN seç'); end if;
  if exists (select 1 from profiles where shop_id = sh and id <> me and pin_hash = crypt(p_new, pin_hash)) then
    return json_build_object('ok',false,'error','Bu PIN kullanılamaz, başka bir PIN seç'); end if;
  update profiles set pin_hash = crypt(p_new, gen_salt('bf')), must_change = false where id = me;
  return json_build_object('ok',true);
end $$;

-- Yüzde usulü: profilin kazancı (tarih aralığı) + tüm zamanlar ödenmemiş payı.
-- Çalışan sadece kendisininkini, sahip herkesinkini görebilir. Kasa tablosuna erişim gerekmez.
create or replace function public.earnings(p_profile uuid, p_from date, p_to date) returns json
language plpgsql stable security definer set search_path = public as $$
declare pr profiles; r json;
begin
  select * into pr from profiles where id = coalesce(p_profile, my_profile()) and shop_id = my_shop();
  if pr.id is null or (pr.id <> my_profile() and not is_owner()) then raise exception 'Yetkisiz'; end if;
  select json_build_object(
    'jobs',  count(*) filter (where a.date between p_from and p_to),
    'ciro',  coalesce(sum(a.price) filter (where a.date between p_from and p_to),0),
    'rate',  case when pr.role='owner' then 100 else pr.share_rate end,
    'share', round(coalesce(sum(a.price) filter (where a.date between p_from and p_to),0) * (case when pr.role='owner' then 100 else pr.share_rate end) / 100.0),
    'paid',  (select coalesce(sum(amount),0) from transactions where profile_id = pr.id and category='hakedis' and date between p_from and p_to),
    'owed',  round(coalesce(sum(a.price),0) * (case when pr.role='owner' then 100 else pr.share_rate end) / 100.0)
             - (select coalesce(sum(amount),0) from transactions where profile_id = pr.id and category='hakedis'))
  into r
  from appointments a where a.staff_id = pr.id and a.pay <> 'bekliyor';
  return r;
end $$;

create or replace function public.leave_profile() returns void
language sql security definer set search_path = public as $$
  delete from active_profiles where session_id = my_session() and user_id = auth.uid();
$$;

-- Dükkân sahibi: çalışan ekle / PIN değiştir / sil
create or replace function public.save_profile(p_id uuid, p_name text, p_pin text, p_role text default 'staff', p_rate int default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare rid uuid;
begin
  if not is_owner() then raise exception 'Bu işlem için dükkân sahibi girişi gerekir'; end if;
  if p_pin is not null and p_pin !~ '^\d{4}$' then raise exception 'PIN 4 haneli olmalı'; end if;
  if p_id is null then
    if p_pin is null then raise exception 'Yeni profil için PIN gerekli'; end if;
    insert into profiles(shop_id,name,role,pin_hash,must_change,share_rate) values (my_shop(), p_name, coalesce(p_role,'staff'), crypt(p_pin, gen_salt('bf')), true, coalesce(p_rate,50))
      returning id into rid;
  else
    update profiles set name = coalesce(p_name,name), share_rate = coalesce(p_rate, share_rate),
                        pin_hash = case when p_pin is null then pin_hash else crypt(p_pin, gen_salt('bf')) end,
                        must_change = case when p_pin is null then must_change else (id <> my_profile()) end  -- başkasına verilen PIN geçicidir
     where id = p_id and shop_id = my_shop() returning id into rid;
  end if;
  return rid;
end $$;

create or replace function public.delete_profile(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'Bu işlem için dükkân sahibi girişi gerekir'; end if;
  delete from profiles where id = p_id and shop_id = my_shop() and role <> 'owner';
end $$;

-- Dükkân sahibi: hizmetler, çalışma saatleri, bildirim ayarları (dükkân adı hariç; ad yalnızca yönetim panelinden değişir)
create or replace function public.save_shop_settings(p_settings jsonb, p_notify_phone text, p_morning time, p_before int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'Bu işlem için dükkân sahibi girişi gerekir'; end if;
  update shops set settings = coalesce(p_settings, settings), notify_phone = p_notify_phone,
                   morning_time = coalesce(p_morning, morning_time), remind_before = coalesce(p_before, remind_before)
   where id = my_shop();
end $$;

-- Giriş hesabını dükkâna bağla (kullanıcı adı ya da ileride telefon ile)
create or replace function public.link_login() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update shop_logins set user_id = new.id
   where user_id is null
     and ( (new.email is not null and username || '@berber-randevu.app' = lower(new.email))
        or (new.phone is not null and login_phone = new.phone) );
  return new;
end $$;
create trigger on_auth_user_link
  after insert or update of phone, email on auth.users
  for each row execute function public.link_login();

-- ---------- GÜVENLİK KURALLARI (Row Level Security) ----------
alter table public.shops           enable row level security;
alter table public.shop_logins     enable row level security;
alter table public.profiles        enable row level security;
alter table public.active_profiles enable row level security;
alter table public.admins          enable row level security;
alter table public.customers       enable row level security;
alter table public.appointments    enable row level security;
alter table public.transactions    enable row level security;
alter table public.debts           enable row level security;

-- Dükkân bilgisi: okunabilir; değiştirme yalnızca yönetici (admin). Sahip ayarları save_shop_settings ile değiştirir.
create policy shop_read  on public.shops for select using (id = my_shop() or is_admin());
create policy shop_admin on public.shops for all    using (is_admin()) with check (is_admin());

create policy login_admin   on public.shop_logins for all using (is_admin()) with check (is_admin());
create policy profile_admin on public.profiles    for all using (is_admin()) with check (is_admin());
-- profiles ve active_profiles'a uygulama doğrudan erişmez; sadece yukarıdaki fonksiyonlarla.
create policy admin_self on public.admins for select using (user_id = auth.uid());

-- Randevular: sahip hepsini; çalışan SADECE kendi randevularını görür/ekler/değiştirir
create policy data_appointments on public.appointments for all
  using      (shop_id = my_shop() and (is_owner() or staff_id = my_profile()))
  with check (shop_id = my_shop() and (is_owner() or staff_id = my_profile()));

-- Kasa ve veresiye: SADECE dükkân sahibi profili
create policy data_transactions on public.transactions for all using (shop_id = my_shop() and is_owner()) with check (shop_id = my_shop() and is_owner());
create policy data_debts        on public.debts        for all using (shop_id = my_shop() and is_owner()) with check (shop_id = my_shop() and is_owner());

-- Müşteri rehberi: profile girmiş herkes
create policy data_customers on public.customers for all using (shop_id = my_shop() and my_profile() is not null) with check (shop_id = my_shop() and my_profile() is not null);

-- ---------- ERİŞİM İZİNLERİ ----------
-- Giriş yapmış kullanıcıların tablolara temel erişimi; satır bazında kim neyi görür sorusunu RLS belirler.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.appointments, public.transactions, public.debts, public.customers to authenticated;
grant select on public.shops to authenticated;
grant execute on all functions in schema public to authenticated;

-- Usta ile çalışanların telefonları anında güncellensin (canlı senkron)
alter publication supabase_realtime add table public.appointments, public.transactions, public.debts;
