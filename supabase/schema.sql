-- Brain Not Found : structure de la base de données (Supabase)
-- Relevée sur le projet le 29 décembre 2026.
--
-- À QUOI SERT CE FICHIER : reconstruire la structure sur un projet Supabase NEUF.
-- Inutile de l'exécuter sur le projet actuel.
-- Il ne contient ni données (articles, membres, commentaires...) ni secrets.
--
-- En plus de ce fichier, sur un projet neuf :
--  1. Activer les connexions anonymes (Authentication).
--  2. Déployer la fonction supabase/functions/join-community.
--  3. Définir le secret COMMUNITY_MEMBER_CODE (jamais dans le dépôt).
--  4. Créer le premier administrateur (voir le README).

begin;

create extension if not exists pgcrypto with schema extensions;

-- ============ TABLES ============

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  nickname    text not null,
  role        text not null default 'member' check (role in ('member','admin')),
  created_at  timestamptz not null default now(),
  verified    boolean not null default false,
  verified_at timestamptz
);

create table if not exists public.articles (
  id         uuid primary key default gen_random_uuid(),
  number     integer not null,
  title      text not null,
  body       text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  article_id  uuid not null references public.articles(id) on delete cascade,
  parent_id   uuid references public.comments(id) on delete cascade,
  author_id   uuid not null references public.profiles(id) on delete cascade,
  author_name text not null,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);

create table if not exists public.polls (
  id           uuid primary key default gen_random_uuid(),
  question     text not null check (char_length(question) between 1 and 180),
  options      jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 8),
  active       boolean not null default true,
  created_by   uuid not null references public.profiles(id),
  created_at   timestamptz not null default now(),
  results_mode text not null default 'after_vote' check (results_mode in ('after_vote','after_close','always')),
  description  text not null default '' check (char_length(description) <= 1000),
  ends_at      timestamptz,
  draft        boolean not null default false
);

create table if not exists public.poll_responses (
  id           uuid primary key default gen_random_uuid(),
  poll_id      uuid not null references public.polls(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  option_index integer not null check (option_index >= 0),
  created_at   timestamptz not null default now(),
  unique (poll_id, user_id)
);

create table if not exists public.admin_notes (
  id         uuid primary key default gen_random_uuid(),
  scope      text not null check (scope in ('shared','personal')),
  owner_id   uuid not null references public.profiles(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null default '' check (char_length(body) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.member_mutes (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.profiles(id) on delete cascade,
  reason     text not null check (char_length(reason) between 1 and 300),
  muted_on   date not null default current_date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.invitations (
  id         uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  nickname   text not null check (char_length(nickname) between 1 and 32),
  member_id  uuid references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz,
  revoked_at timestamptz
);

-- ============ INDEX ============

create unique index if not exists profiles_nickname_unique on public.profiles (lower(nickname));
create index if not exists comments_article_idx on public.comments (article_id, created_at);
create index if not exists poll_responses_poll_idx on public.poll_responses (poll_id);
create index if not exists admin_notes_scope_owner_idx on public.admin_notes (scope, owner_id);
create index if not exists member_mutes_member_idx on public.member_mutes (member_id, muted_on desc);

-- ============ FONCTIONS ============

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin'); $$;

create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles where id=auth.uid()); $$;

create or replace function public.admin_create_invitation(p_nickname text, p_member_id uuid default null, p_days integer default 7)
returns text language plpgsql security definer set search_path = public
as $$
declare
  v_nick  text;
  v_token text;
  v_days  integer := least(greatest(coalesce(p_days, 7), 1), 30);
begin
  if not public.is_admin() then
    raise exception 'Réservé aux administrateurs.';
  end if;

  if p_member_id is not null then
    select nickname into v_nick from public.profiles where id = p_member_id;
    if v_nick is null then
      raise exception 'Membre introuvable.';
    end if;
    -- un seul lien en attente par membre : on annule les anciens
    update public.invitations
       set revoked_at = now()
     where member_id = p_member_id and used_at is null and revoked_at is null;
  else
    v_nick := btrim(coalesce(p_nickname, ''));
    if char_length(v_nick) < 1 or char_length(v_nick) > 32 then
      raise exception 'Le pseudonyme doit faire entre 1 et 32 caractères.';
    end if;
    if exists (select 1 from public.profiles where lower(nickname) = lower(v_nick)) then
      raise exception 'Ce pseudonyme est déjà pris. Pour un membre existant, utilisez son lien de réinitialisation.';
    end if;
    -- un seul lien en attente par pseudonyme : on annule les anciens
    update public.invitations
       set revoked_at = now()
     where member_id is null and lower(nickname) = lower(v_nick)
       and used_at is null and revoked_at is null;
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.invitations (token_hash, nickname, member_id, created_by, expires_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
          v_nick, p_member_id, auth.uid(), now() + make_interval(days => v_days));

  return v_token;
end;
$$;

create or replace function public.admin_list_invitations()
returns table(id uuid, nickname text, member_id uuid, created_at timestamptz, expires_at timestamptz, status text, created_by_nickname text)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Réservé aux administrateurs.';
  end if;
  return query
    select i.id, i.nickname, i.member_id, i.created_at, i.expires_at,
           case
             when i.used_at is not null    then 'used'
             when i.revoked_at is not null then 'revoked'
             when i.expires_at <= now()    then 'expired'
             else 'pending'
           end as status,
           p.nickname as created_by_nickname
    from public.invitations i
    left join public.profiles p on p.id = i.created_by
    order by i.created_at desc
    limit 200;
end;
$$;

create or replace function public.admin_revoke_invitation(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Réservé aux administrateurs.';
  end if;
  update public.invitations
     set revoked_at = now()
   where id = p_id and used_at is null and revoked_at is null;
  if not found then
    raise exception 'Invitation introuvable ou déjà utilisée ou révoquée.';
  end if;
end;
$$;

create or replace function public.invitation_info(p_token text)
returns table(nickname text, is_reset boolean)
language sql stable security definer set search_path = public
as $$
  select i.nickname, (i.member_id is not null)
  from public.invitations i
  where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
    and i.used_at is null
    and i.revoked_at is null
    and i.expires_at > now()
  limit 1;
$$;

create or replace function public.admin_delete_member(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_role text;
begin
  if not public.is_admin() then
    raise exception 'Réservé aux administrateurs.';
  end if;
  if p_id = auth.uid() then
    raise exception 'Vous ne pouvez pas supprimer votre propre compte.';
  end if;

  select role into v_role from public.profiles where id = p_id;
  if v_role is null then
    raise exception 'Membre introuvable.';
  end if;
  if v_role = 'admin' then
    raise exception 'Rétrogradez cet administrateur avant de le supprimer.';
  end if;
  if exists (select 1 from public.polls where created_by = p_id) then
    raise exception 'Ce membre a créé des sondages : suppression impossible pour le moment.';
  end if;

  delete from auth.users where id = p_id;
end;
$$;

create or replace function public.admin_purge_empty_sessions()
returns integer language plpgsql security definer set search_path = public
as $$
declare
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'Réservé aux administrateurs.';
  end if;

  with gone as (
    delete from auth.users u
    where u.is_anonymous
      and u.created_at < now() - interval '1 day'
      and not exists (select 1 from public.profiles p where p.id = u.id)
    returning 1
  )
  select count(*) into v_count from gone;

  return v_count;
end;
$$;

create or replace function public.admin_vote_stats()
returns table(user_id uuid, votes integer)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Réservé aux administrateurs.';
  end if;
  return query
    select r.user_id, count(*)::int
    from public.poll_responses r
    group by r.user_id;
end;
$$;

create or replace function public.cast_vote(p_poll_id uuid, p_option integer)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_poll public.polls%rowtype;
begin
  if auth.uid() is null or not public.is_member() then
    raise exception 'Connectez-vous avec votre compte membre pour voter.';
  end if;

  select * into v_poll from public.polls where id = p_poll_id for share;
  if not found or v_poll.draft then
    raise exception 'Ce sondage n''existe plus.';
  end if;
  if not v_poll.active or (v_poll.ends_at is not null and v_poll.ends_at <= now()) then
    raise exception 'Ce sondage est clos : les votes ne sont plus acceptés.';
  end if;
  if p_option is null or p_option < 0 or p_option >= jsonb_array_length(v_poll.options) then
    raise exception 'Choix invalide.';
  end if;

  begin
    insert into public.poll_responses (poll_id, user_id, option_index)
    values (p_poll_id, auth.uid(), p_option);
  exception when unique_violation then
    raise exception 'Vous avez déjà voté à ce sondage.';
  end;
end;
$$;

create or replace function public.poll_overview()
returns table(poll_id uuid, total integer, counts integer[], my_option integer)
language sql stable security definer set search_path = public
as $$
  select
    p.id,
    (select count(*)::int from public.poll_responses r where r.poll_id = p.id),
    case
      when public.is_admin()
        or p.results_mode = 'always'
        or not p.active
        or (p.ends_at is not null and p.ends_at <= now())
        or (p.results_mode = 'after_vote' and exists (
              select 1 from public.poll_responses m
              where m.poll_id = p.id and m.user_id = auth.uid()))
      then (
        select array_agg(s.c order by s.i)
        from (
          select g.i, count(r.user_id)::int as c
          from generate_series(0, jsonb_array_length(p.options) - 1) as g(i)
          left join public.poll_responses r on r.poll_id = p.id and r.option_index = g.i
          group by g.i
        ) s
      )
      else null
    end,
    (select m.option_index from public.poll_responses m
      where m.poll_id = p.id and m.user_id = auth.uid() limit 1)
  from public.polls p
  where not p.draft or public.is_admin();
$$;

create or replace function public.public_profile(p_id uuid)
returns table(nickname text, verified boolean, joined_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select p.nickname, p.verified, p.created_at
  from public.profiles p
  where p.id = p_id
  limit 1;
$$;

create or replace function public.admin_notes_before_update()
returns trigger language plpgsql set search_path = public
as $$
begin
  if new.owner_id <> old.owner_id then
    raise exception 'Le propriétaire d''une note ne peut pas être modifié.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.polls_lock_options()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.options is distinct from old.options
     and exists (select 1 from public.poll_responses r where r.poll_id = old.id) then
    raise exception 'Les choix ne peuvent plus être modifiés : ce sondage a déjà reçu des votes. Dupliquez-le pour repartir sur de nouveaux choix.';
  end if;
  return new;
end;
$$;

create or replace function public.profiles_keep_one_admin()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'admin'
       and not exists (select 1 from public.profiles where role = 'admin' and id <> old.id) then
      raise exception 'Impossible de supprimer le dernier administrateur.';
    end if;
    return old;
  end if;

  if old.role = 'admin' and new.role <> 'admin'
     and not exists (select 1 from public.profiles where role = 'admin' and id <> old.id) then
    raise exception 'Impossible de rétrograder le dernier administrateur.';
  end if;
  return new;
end;
$$;

create or replace function public.rls_auto_enable()
returns event_trigger language plpgsql security definer set search_path = pg_catalog
as $$
declare
  cmd record;
  tbl name;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table','partitioned table')
  loop
    if cmd.schema_name = 'public' then
      begin
        select c.relname into tbl from pg_catalog.pg_class c where c.oid = cmd.objid;
        execute format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      exception
        when others then
          raise log 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      end;
    else
      raise log 'rls_auto_enable: skip %', cmd.object_identity;
    end if;
  end loop;
end;
$$;

-- ============ DECLENCHEURS ============

drop trigger if exists admin_notes_before_update on public.admin_notes;
create trigger admin_notes_before_update before update on public.admin_notes
  for each row execute function public.admin_notes_before_update();

drop trigger if exists polls_lock_options on public.polls;
create trigger polls_lock_options before update on public.polls
  for each row execute function public.polls_lock_options();

drop trigger if exists profiles_keep_one_admin on public.profiles;
create trigger profiles_keep_one_admin before delete or update on public.profiles
  for each row execute function public.profiles_keep_one_admin();

drop event trigger if exists ensure_rls;
create event trigger ensure_rls on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();

-- ============ SECURITE (RLS et politiques) ============

alter table public.profiles       enable row level security;
alter table public.articles       enable row level security;
alter table public.comments       enable row level security;
alter table public.polls          enable row level security;
alter table public.poll_responses enable row level security;
alter table public.admin_notes    enable row level security;
alter table public.member_mutes   enable row level security;
alter table public.invitations    enable row level security;

-- poll_responses et invitations n'ont volontairement AUCUNE politique :
-- on n'y accède que par les fonctions ci-dessus (ou la fonction serveur).

drop policy if exists "profiles read own" on public.profiles;
create policy "profiles read own" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles admin manage" on public.profiles;
create policy "profiles admin manage" on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "articles public read" on public.articles;
create policy "articles public read" on public.articles for select to anon, authenticated using (true);
drop policy if exists "articles admin insert" on public.articles;
create policy "articles admin insert" on public.articles for insert to authenticated with check (public.is_admin());
drop policy if exists "articles admin update" on public.articles;
create policy "articles admin update" on public.articles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "articles admin delete" on public.articles;
create policy "articles admin delete" on public.articles for delete to authenticated using (public.is_admin());

drop policy if exists "comments public read" on public.comments;
create policy "comments public read" on public.comments for select to anon, authenticated using (true);
drop policy if exists "members create comments" on public.comments;
create policy "members create comments" on public.comments for insert to authenticated
  with check (
    public.is_member() and author_id = auth.uid()
    and (parent_id is null or exists (
      select 1 from public.comments parent
      where parent.id = comments.parent_id and parent.article_id = comments.article_id))
  );
drop policy if exists "admins delete comments" on public.comments;
create policy "admins delete comments" on public.comments for delete to authenticated using (public.is_admin());

drop policy if exists "polls public read" on public.polls;
create policy "polls public read" on public.polls for select to anon, authenticated
  using (not draft or public.is_admin());
drop policy if exists "admins create polls" on public.polls;
create policy "admins create polls" on public.polls for insert to authenticated
  with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "admins update polls" on public.polls;
create policy "admins update polls" on public.polls for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins delete polls" on public.polls;
create policy "admins delete polls" on public.polls for delete to authenticated using (public.is_admin());

drop policy if exists "admin_notes select" on public.admin_notes;
create policy "admin_notes select" on public.admin_notes for select to authenticated
  using (public.is_admin() and (scope = 'shared' or owner_id = auth.uid()));
drop policy if exists "admin_notes insert" on public.admin_notes;
create policy "admin_notes insert" on public.admin_notes for insert to authenticated
  with check (public.is_admin() and owner_id = auth.uid());
drop policy if exists "admin_notes update" on public.admin_notes;
create policy "admin_notes update" on public.admin_notes for update to authenticated
  using (public.is_admin() and (scope = 'shared' or owner_id = auth.uid()))
  with check (public.is_admin() and (scope = 'shared' or owner_id = auth.uid()));
drop policy if exists "admin_notes delete" on public.admin_notes;
create policy "admin_notes delete" on public.admin_notes for delete to authenticated
  using (public.is_admin() and (scope = 'shared' or owner_id = auth.uid()));

drop policy if exists "member_mutes select" on public.member_mutes;
create policy "member_mutes select" on public.member_mutes for select to authenticated using (public.is_admin());
drop policy if exists "member_mutes insert" on public.member_mutes;
create policy "member_mutes insert" on public.member_mutes for insert to authenticated
  with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "member_mutes delete" on public.member_mutes;
create policy "member_mutes delete" on public.member_mutes for delete to authenticated using (public.is_admin());

-- ============ DROITS ============

revoke all on public.profiles, public.articles, public.comments, public.polls, public.poll_responses,
  public.admin_notes, public.member_mutes, public.invitations from anon, authenticated;
grant all on public.profiles, public.articles, public.comments, public.polls, public.poll_responses
  to anon, authenticated, service_role;
grant all on public.admin_notes to authenticated, service_role;
grant select, insert, delete on public.member_mutes to authenticated;
grant all on public.member_mutes, public.invitations to service_role;

-- Fonctions réservées aux comptes connectés (elles revérifient le rôle elles-mêmes)
revoke all on function
  public.admin_create_invitation(text, uuid, integer), public.admin_list_invitations(),
  public.admin_revoke_invitation(uuid), public.admin_delete_member(uuid),
  public.admin_purge_empty_sessions(), public.admin_vote_stats(), public.cast_vote(uuid, integer)
  from public, anon;
grant execute on function
  public.admin_create_invitation(text, uuid, integer), public.admin_list_invitations(),
  public.admin_revoke_invitation(uuid), public.admin_delete_member(uuid),
  public.admin_purge_empty_sessions(), public.admin_vote_stats(), public.cast_vote(uuid, integer)
  to authenticated, service_role;

-- Fonctions utilisables aussi par les visiteurs
revoke all on function public.invitation_info(text), public.poll_overview(), public.public_profile(uuid) from public;
grant execute on function public.invitation_info(text), public.poll_overview(), public.public_profile(uuid)
  to anon, authenticated, service_role;

grant execute on function public.is_admin(), public.is_member() to anon, authenticated, service_role;

commit;
