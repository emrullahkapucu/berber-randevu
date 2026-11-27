-- Gece yarısına yakın randevuların hatırlatması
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
