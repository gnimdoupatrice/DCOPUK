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
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "push_mes_appareils_maj" on public.dcop_push_abonnements;
create policy "push_mes_appareils_maj" on public.dcop_push_abonnements
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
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
