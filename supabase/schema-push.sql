-- Tâche 3.4 — Notifications Push (à exécuter UNE fois dans l'éditeur SQL, après schema-equipe.sql)

create table if not exists public.dcop_push_abonnements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  appareil text not null default 'Appareil',
  cree_le timestamptz not null default now(),
  dernier_envoi_le timestamptz
);
create index if not exists dcop_push_abonnements_user_idx on public.dcop_push_abonnements(user_id);

grant select, insert, update, delete on public.dcop_push_abonnements to authenticated;
grant all on public.dcop_push_abonnements to service_role;
alter table public.dcop_push_abonnements enable row level security;

drop policy if exists "push_mes_appareils_lecture" on public.dcop_push_abonnements;
create policy "push_mes_appareils_lecture" on public.dcop_push_abonnements
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "push_mes_appareils_ajout" on public.dcop_push_abonnements;
create policy "push_mes_appareils_ajout" on public.dcop_push_abonnements
  for insert to authenticated with check (user_id = auth.uid() and public.dcop_peut_ecrire());
drop policy if exists "push_mes_appareils_maj" on public.dcop_push_abonnements;
create policy "push_mes_appareils_maj" on public.dcop_push_abonnements
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.dcop_peut_ecrire());
drop policy if exists "push_mes_appareils_retrait" on public.dcop_push_abonnements;
create policy "push_mes_appareils_retrait" on public.dcop_push_abonnements
  for delete to authenticated using (user_id = auth.uid());

-- Quittances : un appareil ne reçoit qu'une fois la notification d'un même événement d'alerte.
create table if not exists public.convention_push_envois (
  convention_id uuid not null references public.conventions(id) on delete cascade,
  moment_evenement timestamptz not null,
  abonnement_id uuid not null references public.dcop_push_abonnements(id) on delete cascade,
  envoye_le timestamptz not null default now(),
  primary key (convention_id, moment_evenement, abonnement_id)
);
grant all on public.convention_push_envois to service_role;
alter table public.convention_push_envois enable row level security;
-- Aucune politique : seul le serveur (clé de service) lit et écrit les quittances.

-- Révocation immédiate : un compte suspendu perd tous ses appareils enregistrés.
create or replace function public.dcop_revoquer_push() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.actif and not new.actif then
    delete from public.dcop_push_abonnements where user_id = new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists dcop_revoquer_push_trg on public.dcop_roles;
create trigger dcop_revoquer_push_trg after update of actif on public.dcop_roles
  for each row execute function public.dcop_revoquer_push();

-- Mise à niveau idempotente : les anciennes quittances sont des succès.
alter table public.dcop_push_abonnements add column if not exists dernier_test_le timestamptz;
alter table public.convention_push_envois add column if not exists statut text not null default 'envoye';
alter table public.convention_push_envois add column if not exists tentatives integer not null default 1;
alter table public.convention_push_envois add column if not exists definitif boolean not null default false;
alter table public.convention_push_envois add column if not exists prochaine_tentative timestamptz;
alter table public.convention_push_envois add column if not exists motif_erreur text;
alter table public.convention_push_envois add column if not exists reservation_id uuid;

-- Réservation atomique : même avec deux appels cron simultanés, un événement
-- n'est réservé qu'une fois. Une réservation abandonnée expire après 5 minutes.
create or replace function public.dcop_reserver_push(p_appareil uuid, p_ticket uuid, p_evenements jsonb)
returns table(convention_id uuid, moment_evenement timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(p_evenements) <> 'array' or jsonb_array_length(p_evenements) > 100 then
    raise exception 'Lot de notifications invalide';
  end if;
  return query
  insert into public.convention_push_envois as r
    (convention_id, moment_evenement, abonnement_id, statut, tentatives, prochaine_tentative, reservation_id)
  select (e->>'id')::uuid, (e->>'moment')::timestamptz, p_appareil, 'en_cours', 1, now() + interval '5 minutes', p_ticket
  from jsonb_array_elements(p_evenements) as e
  on conflict on constraint convention_push_envois_pkey do update
    set statut = 'en_cours', tentatives = r.tentatives + 1,
      prochaine_tentative = now() + interval '5 minutes', reservation_id = p_ticket
    where r.statut <> 'envoye' and not r.definitif and r.tentatives < 3
      and (r.prochaine_tentative is null or r.prochaine_tentative <= now())
  returning r.convention_id, r.moment_evenement;
end $$;
revoke all on function public.dcop_reserver_push(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.dcop_reserver_push(uuid, uuid, jsonb) to service_role;

-- Test limité à un envoi par appareil et par minute, contrôlé en base.
create or replace function public.dcop_reserver_test_push(p_appareil uuid, p_user uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.dcop_push_abonnements set dernier_test_le = now()
    where id = p_appareil and user_id = p_user
      and (dernier_test_le is null or dernier_test_le <= now() - interval '1 minute');
  return found;
end $$;
revoke all on function public.dcop_reserver_test_push(uuid, uuid) from public, anon, authenticated;
grant execute on function public.dcop_reserver_test_push(uuid, uuid) to service_role;

-- Les fonctions de trigger ne doivent pas être appelables comme RPC publiques.
revoke all on function public.dcop_revoquer_push() from public, anon, authenticated;
grant execute on function public.dcop_revoquer_push() to service_role;
notify pgrst, 'reload schema';
