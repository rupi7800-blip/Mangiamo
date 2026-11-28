-- Nome scelto da ciascun utente. Le email non vengono mai mostrate agli altri della famiglia.
create table public.profili (
  utente_id uuid primary key references auth.users(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 40),
  aggiornato_il timestamptz not null default now()
);
alter table public.profili enable row level security;

-- Ognuno legge e scrive solo il proprio nome; gli altri lo vedono solo con elenco_membri().
create policy profili_lettura on public.profili for select to authenticated
  using (utente_id = (select auth.uid()));
create policy profili_inserimento on public.profili for insert to authenticated
  with check (utente_id = (select auth.uid()));
create policy profili_modifica on public.profili for update to authenticated
  using (utente_id = (select auth.uid())) with check (utente_id = (select auth.uid()));

create function public.elenco_membri(p_famiglia uuid)
returns table (utente_id uuid, nome text, ruolo text, sono_io boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.e_della_famiglia(p_famiglia) then
    raise exception 'Non fai parte di questa famiglia';
  end if;
  return query
    select m.utente_id, p.nome, m.ruolo, m.utente_id = (select auth.uid())
    from public.membri_famiglia m
    left join public.profili p on p.utente_id = m.utente_id
    where m.famiglia_id = p_famiglia
    order by m.aggiunto_il;
end $$;

revoke all on public.profili from anon;
revoke execute on function public.elenco_membri(uuid) from public, anon;
grant execute on function public.elenco_membri(uuid) to authenticated;
