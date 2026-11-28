-- Mangiamo: famiglie condivise. Ogni persona ha un accesso (Supabase Auth) e appartiene a una famiglia.
-- Un'unica famiglia condivide profili, piani e spesa. Le chiavi IA NON sono qui: restano nel browser di ciascuno.

create table public.famiglie (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 60),
  codice_invito text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  creata_il timestamptz not null default now()
);

create table public.membri_famiglia (
  famiglia_id uuid not null references public.famiglie(id) on delete cascade,
  utente_id uuid not null references auth.users(id) on delete cascade,
  ruolo text not null default 'membro' check (ruolo in ('admin', 'membro')),
  aggiunto_il timestamptz not null default now(),
  primary key (famiglia_id, utente_id)
);
create index membri_famiglia_utente_idx on public.membri_famiglia (utente_id);

-- Le "persone" sono i profili alimentari (anche di chi non ha un accesso, come i figli).
create table public.persone (
  id uuid primary key,
  famiglia_id uuid not null references public.famiglie(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 60),
  dati jsonb not null default '{}'::jsonb check (pg_column_size(dati) < 20000),
  esito jsonb check (esito is null or pg_column_size(esito) < 500000),
  aggiornata_il timestamptz not null default now(),
  aggiornata_da uuid references auth.users(id) on delete set null default auth.uid()
);
create index persone_famiglia_idx on public.persone (famiglia_id);

-- Funzioni di appoggio per le regole di sicurezza (evitano la ricorsione).
create function public.e_della_famiglia(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membri_famiglia
    where famiglia_id = fid and utente_id = (select auth.uid())
  );
$$;

create function public.e_admin_famiglia(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membri_famiglia
    where famiglia_id = fid and utente_id = (select auth.uid()) and ruolo = 'admin'
  );
$$;

alter table public.famiglie enable row level security;
alter table public.membri_famiglia enable row level security;
alter table public.persone enable row level security;

-- Famiglie: le vedono i membri; le modificano o eliminano solo gli admin. Si creano con crea_famiglia().
create policy famiglie_lettura on public.famiglie for select to authenticated
  using (public.e_della_famiglia(id));
create policy famiglie_modifica on public.famiglie for update to authenticated
  using (public.e_admin_famiglia(id)) with check (public.e_admin_famiglia(id));
create policy famiglie_elimina on public.famiglie for delete to authenticated
  using (public.e_admin_famiglia(id));

-- Membri: li vedono i membri; si esce da soli, o un admin rimuove. Si entra con unisciti_a_famiglia().
create policy membri_lettura on public.membri_famiglia for select to authenticated
  using (public.e_della_famiglia(famiglia_id));
create policy membri_uscita on public.membri_famiglia for delete to authenticated
  using (utente_id = (select auth.uid()) or public.e_admin_famiglia(famiglia_id));

-- Persone: tutti i membri della famiglia leggono e scrivono.
create policy persone_lettura on public.persone for select to authenticated
  using (public.e_della_famiglia(famiglia_id));
create policy persone_inserimento on public.persone for insert to authenticated
  with check (public.e_della_famiglia(famiglia_id));
create policy persone_modifica on public.persone for update to authenticated
  using (public.e_della_famiglia(famiglia_id)) with check (public.e_della_famiglia(famiglia_id));
create policy persone_elimina on public.persone for delete to authenticated
  using (public.e_della_famiglia(famiglia_id));

-- Operazioni che toccano più tabelle o dipendono dal codice di invito.
create function public.crea_famiglia(p_nome text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  if p_nome is null or char_length(btrim(p_nome)) not between 1 and 60 then
    raise exception 'Nome della famiglia non valido';
  end if;
  insert into public.famiglie (nome) values (btrim(p_nome)) returning id into fid;
  insert into public.membri_famiglia (famiglia_id, utente_id, ruolo) values (fid, auth.uid(), 'admin');
  return fid;
end $$;

create function public.unisciti_a_famiglia(p_codice text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  select id into fid from public.famiglie where codice_invito = upper(btrim(p_codice));
  if fid is null then raise exception 'Codice di invito non valido'; end if;
  if (select count(*) from public.membri_famiglia where famiglia_id = fid) >= 12 then
    raise exception 'La famiglia ha raggiunto il numero massimo di persone';
  end if;
  insert into public.membri_famiglia (famiglia_id, utente_id) values (fid, auth.uid())
    on conflict do nothing;
  return fid;
end $$;

create function public.rigenera_codice(p_famiglia uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare nuovo text;
begin
  if not public.e_admin_famiglia(p_famiglia) then raise exception 'Solo chi ha creato la famiglia può farlo'; end if;
  nuovo := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  update public.famiglie set codice_invito = nuovo where id = p_famiglia;
  return nuovo;
end $$;

-- Permessi: niente accesso anonimo; le funzioni solo a chi ha fatto l'accesso.
revoke all on public.famiglie, public.membri_famiglia, public.persone from anon;
revoke execute on function public.e_della_famiglia(uuid), public.e_admin_famiglia(uuid),
  public.crea_famiglia(text), public.unisciti_a_famiglia(text), public.rigenera_codice(uuid) from public, anon;
grant execute on function public.e_della_famiglia(uuid), public.e_admin_famiglia(uuid),
  public.crea_famiglia(text), public.unisciti_a_famiglia(text), public.rigenera_codice(uuid) to authenticated;
