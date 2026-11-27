-- =====================================================================
--  Berber Randevu — Güncelleme 003: iPhone bildirimleri (Web Push)
--  Her sabah günün özeti + randevudan önce hatırlatma, doğrudan telefona.
--  Zamanlama pg_cron, gönderim "bildirim" Edge Function'ı ile.
--  Anahtarlar ilk çalışmada otomatik üretilir ve yalnızca veritabanında durur.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Hatırlatması gönderilen randevu işaretlenir (iki kez gitmesin)
alter table public.appointments add column if not exists notified_at timestamptz;

-- Sabah özeti günde bir kez gitsin diye kayıt
create table if not exists public.notify_log (
  shop_id uuid not null references public.shops(id) on delete cascade,
  kind    text not null,
  day     date not null,
  sent_at timestamptz not null default now(),
  primary key (shop_id, kind, day)
);
alter table public.notify_log enable row level security;

-- Sistem ayarları (gizli): zamanlayıcı anahtarı, fonksiyon adresi, bildirim anahtarları
create table if not exists public.app_config (
  key   text primary key,
  value text not null
);
alter table public.app_config enable row level security;
insert into public.app_config(key, value) values
  ('cron_secret',  replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
  ('function_url', 'https://PROJE-ADRESIN.supabase.co/functions/v1/bildirim'),
  ('vapid_subject','mailto:destek@berber-randevu.app')
on conflict (key) do nothing;

-- Bildirim izni veren telefonlar (her telefon, izni verdiği profile bağlı)
create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;

-- ---------- Uygulamanın çağırdığı fonksiyonlar ----------
create or replace function public.vapid_public_key() returns text
language sql stable security definer set search_path = public as $$
  select value from app_config where key = 'vapid_public';
$$;

create or replace function public.save_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_profile() is null then raise exception 'Önce profile gir'; end if;
  insert into push_subscriptions(endpoint, shop_id, profile_id, p256dh, auth)
  values (p_endpoint, my_shop(), my_profile(), p_p256dh, p_auth)
  on conflict (endpoint) do update set shop_id = excluded.shop_id, profile_id = excluded.profile_id,
                                       p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;

create or replace function public.delete_push(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and shop_id = my_shop();
$$;

create or replace function public.push_status(p_endpoint text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('on', exists (select 1 from push_subscriptions where endpoint = p_endpoint and shop_id = my_shop()),
                           'ready', exists (select 1 from app_config where key = 'vapid_public'));
$$;

-- ---------- Gönderim fonksiyonunun çağırdığı fonksiyonlar (gizli anahtarla korunur) ----------
create or replace function public.push_ok(p_secret text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_config where key = 'cron_secret' and value = p_secret);
$$;

create or replace function public.push_set_keys(p_secret text, p_public text, p_private text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not push_ok(p_secret) then raise exception 'Yetkisiz'; end if;
  insert into app_config(key, value) values ('vapid_public', p_public), ('vapid_private', p_private)
  on conflict (key) do nothing;
end $$;

create or replace function public.push_remove(p_secret text, p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not push_ok(p_secret) then raise exception 'Yetkisiz'; end if;
  delete from push_subscriptions where endpoint = p_endpoint;
end $$;

-- Şu an gönderilmesi gereken bildirimler: sabah özeti + yaklaşan randevular
create or replace function public.push_run(p_secret text, p_now timestamptz default now()) returns json
language plpgsql security definer set search_path = public as $$
declare
  nowl timestamp := p_now at time zone 'Europe/Istanbul';
  d    date := nowl::date;
  t    time := nowl::time;
  s record; a record; sub record; f record;
  items jsonb := '[]'::jsonb;
  cnt int; dk int;
begin
  if not push_ok(p_secret) then raise exception 'Yetkisiz'; end if;

  for s in select id, name, morning_time, remind_before from shops where paid_until >= d loop

    -- Sabah özeti: ayarlanan saatten sonraki 30 dk içinde, günde bir kez
    if nowl >= d + s.morning_time and nowl < d + s.morning_time + interval '30 minutes'
       and exists (select 1 from push_subscriptions where shop_id = s.id) then
      insert into notify_log(shop_id, kind, day) values (s.id, 'morning', d) on conflict do nothing;
      if found then
        for sub in select ps.*, p.role, p.id as pid from push_subscriptions ps left join profiles p on p.id = ps.profile_id where ps.shop_id = s.id loop
          if sub.role = 'owner' then
            select count(*) into cnt from appointments where shop_id = s.id and date = d;
            select time, name into f from appointments where shop_id = s.id and date = d order by time limit 1;
            items := items || jsonb_build_object('endpoint', sub.endpoint, 'p256dh', sub.p256dh, 'auth', sub.auth, 'tag', 'sabah-' || d,
              'title', case when cnt = 0 then 'Bugün randevu yok' else 'Bugün ' || cnt || ' randevu' end,
              'body',  case when cnt = 0 then 'Takvim boş. İyi çalışmalar.' else 'İlk: ' || to_char(f.time,'HH24:MI') || ' ' || f.name end);
          else
            select count(*) into cnt from appointments where shop_id = s.id and date = d and staff_id = sub.pid;
            if cnt > 0 then
              select time, name into f from appointments where shop_id = s.id and date = d and staff_id = sub.pid order by time limit 1;
              items := items || jsonb_build_object('endpoint', sub.endpoint, 'p256dh', sub.p256dh, 'auth', sub.auth, 'tag', 'sabah-' || d,
                'title', 'Bugün ' || cnt || ' randevun var',
                'body',  'İlk: ' || to_char(f.time,'HH24:MI') || ' ' || f.name);
            end if;
          end if;
        end loop;
      end if;
    end if;

    -- Yaklaşan randevular: dükkân sahibine ve randevunun berberine
    for a in
      select * from appointments
      where shop_id = s.id and date = d and notified_at is null
        and (date + time) > nowl and (date + time) <= nowl + make_interval(mins => s.remind_before)
      order by time
    loop
      update appointments set notified_at = now() where id = a.id;
      dk := round(extract(epoch from ((a.date + a.time) - nowl)) / 60);
      for sub in
        select distinct ps.endpoint, ps.p256dh, ps.auth from push_subscriptions ps join profiles p on p.id = ps.profile_id
        where ps.shop_id = s.id and (p.role = 'owner' or p.id = a.staff_id)
      loop
        items := items || jsonb_build_object('endpoint', sub.endpoint, 'p256dh', sub.p256dh, 'auth', sub.auth, 'tag', 'randevu-' || a.id,
          'title', dk || ' dk sonra randevu',
          'body',  to_char(a.time,'HH24:MI') || ' ' || a.name || ' · ' || a.service || coalesce(' · ' || a.staff, ''));
      end loop;
    end loop;
  end loop;

  return json_build_object(
    'public',  (select value from app_config where key = 'vapid_public'),
    'private', (select value from app_config where key = 'vapid_private'),
    'subject', (select value from app_config where key = 'vapid_subject'),
    'items',   items);
end $$;

-- İzinler
grant execute on function public.vapid_public_key(), public.save_push(text,text,text), public.delete_push(text), public.push_status(text) to authenticated;
grant execute on function public.push_set_keys(text,text,text), public.push_remove(text,text), public.push_run(text,timestamptz) to anon, authenticated, service_role;
revoke execute on function public.push_ok(text) from public, anon, authenticated;

-- Zamanlayıcı: her 5 dakikada bir gönderim fonksiyonunu çağırır
select cron.schedule('berber-bildirim', '*/5 * * * *', $cron$
  select net.http_post(
    url     := (select value from public.app_config where key = 'function_url'),
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-secret', (select value from public.app_config where key = 'cron_secret')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 20000)
$cron$);
