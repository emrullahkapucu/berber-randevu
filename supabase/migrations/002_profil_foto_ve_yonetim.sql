-- =====================================================================
--  Berber Randevu — Güncelleme 002
--  Profil fotoğrafı, çalışanın kendi hakediş listesi, yönetim paneli fonksiyonları.
--  Supabase: SQL Editor > Create a new snippet > yapıştır > Run (bir kez)
-- =====================================================================

alter table public.profiles add column if not exists photo text;   -- küçük JPEG (data URL)

-- Açılış durumu: profillere oran ve fotoğraf eklendi
create or replace function public.my_status() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'admin',    exists (select 1 from admins where user_id = auth.uid()),
    'shop',     case when s.id is null then null else json_build_object(
                  'id', s.id, 'name', s.name, 'paid_until', s.paid_until,
                  'active', s.paid_until >= (now() at time zone 'Europe/Istanbul')::date,
                  'notify_phone', s.notify_phone, 'morning_time', s.morning_time,
                  'remind_before', s.remind_before, 'settings', s.settings) end,
    'profiles', (select coalesce(json_agg(json_build_object('id',p.id,'name',p.name,'role',p.role,'rate',p.share_rate,'photo',p.photo)
                   order by (p.role='owner') desc, p.sort, p.created_at),'[]'::json)
                   from profiles p where p.shop_id = s.id),
    'current',  (select json_build_object('id',p.id,'name',p.name,'role',p.role) from profiles p where p.id = my_profile()))
  from (select 1) x
  left join shop_logins l on l.user_id = auth.uid()
  left join shops s on s.id = l.shop_id;
$$;

-- Profil fotoğrafı: sahip herkesinkini, çalışan kendisininkini değiştirebilir
create or replace function public.set_profile_photo(p_id uuid, p_photo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (is_owner() or p_id = my_profile()) then raise exception 'Yetkisiz'; end if;
  if length(coalesce(p_photo,'')) > 200000 then raise exception 'Fotoğraf çok büyük'; end if;
  update profiles set photo = p_photo where id = p_id and shop_id = my_shop();
end $$;

-- Çalışan kasayı göremez; sadece kendisine yapılan ödemeleri (hakediş) görür
create or replace function public.my_payouts() returns table(id uuid, date date, "time" time, amount numeric, method text, description text)
language sql stable security definer set search_path = public as $$
  select t.id, t.date, t.time, t.amount, t.method, t.description from transactions t
  where t.profile_id = my_profile() and t.category = 'hakedis' and t.shop_id = my_shop()
  order by t.date desc, t.time desc;
$$;

-- ---------- YÖNETİM PANELİ (sadece platform yöneticisi) ----------
create or replace function public.admin_shops() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  return (select coalesce(json_agg(json_build_object(
      'id', s.id, 'name', s.name, 'paid_until', s.paid_until, 'notify_phone', s.notify_phone, 'note', s.note,
      'active', s.paid_until >= (now() at time zone 'Europe/Istanbul')::date,
      'username', (select string_agg(username, ', ') from shop_logins where shop_id = s.id),
      'linked',   (select bool_and(user_id is not null) from shop_logins where shop_id = s.id),
      'owner',    (select json_build_object('id',id,'name',name) from profiles where shop_id = s.id and role='owner' order by created_at limit 1),
      'staff',    (select count(*) from profiles where shop_id = s.id),
      'appts30',  (select count(*) from appointments where shop_id = s.id and date >= current_date - 30)
    ) order by s.created_at desc), '[]'::json) from shops s);
end $$;

create or replace function public.admin_create_shop(p_name text, p_username text, p_owner text, p_pin text, p_days int default 14, p_notify text default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare sid uuid;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  if p_username !~ '^[a-z0-9._-]{3,30}$' then raise exception 'Kullanıcı adı: küçük harf, rakam, nokta, tire (3-30)'; end if;
  if p_pin !~ '^\d{4}$' then raise exception 'PIN 4 rakam olmalı'; end if;
  insert into shops(name, paid_until, notify_phone, settings) values (p_name, current_date + coalesce(p_days,14), p_notify,
    '{"open":"09:00","close":"21:00","services":[{"n":"Saç kesimi","p":300},{"n":"Sakal","p":150},{"n":"Saç + Sakal","p":400},{"n":"Çocuk tıraşı","p":200},{"n":"Cilt bakımı","p":250}]}')
    returning id into sid;
  insert into shop_logins(username, shop_id) values (p_username, sid);
  insert into profiles(shop_id, name, role, pin_hash, must_change) values (sid, p_owner, 'owner', crypt(p_pin, gen_salt('bf')), true);
  -- Hesap Supabase'de önceden açıldıysa hemen bağla
  update shop_logins l set user_id = u.id from auth.users u where l.username = p_username and lower(u.email) = p_username || '@berber-randevu.app';
  return sid;
end $$;

create or replace function public.admin_update_shop(p_shop uuid, p_name text, p_notify text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  update shops set name = coalesce(nullif(p_name,''), name), notify_phone = p_notify, note = p_note where id = p_shop;
end $$;

-- Abonelik: gün ekle (bitmişse bugünden itibaren), ya da 0 ile hemen kapat
create or replace function public.admin_extend(p_shop uuid, p_days int) returns date
language plpgsql security definer set search_path = public as $$
declare d date; today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  update shops set paid_until = case when p_days <= 0 then today - 1
                                     else greatest(paid_until, today - 1) + p_days end
   where id = p_shop returning paid_until into d;
  return d;
end $$;

-- Sahibin PIN'ini sıfırla (geçici PIN; ilk girişte kendisi değiştirir)
create or replace function public.admin_reset_pin(p_profile uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception 'Yetkisiz'; end if;
  if p_pin !~ '^\d{4}$' then raise exception 'PIN 4 rakam olmalı'; end if;
  update profiles set pin_hash = crypt(p_pin, gen_salt('bf')), must_change = true, failed = 0, locked_until = null where id = p_profile;
end $$;

-- Sonradan eklenen fonksiyonlar için çalıştırma izni
grant execute on all functions in schema public to authenticated;
