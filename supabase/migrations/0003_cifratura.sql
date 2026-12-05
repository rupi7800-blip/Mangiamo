-- Mangiamo: cifratura end-to-end dei dati di salute e rafforzamento dell'invito.
-- Nome, dati ed esito dei piani di ogni persona si cifrano nel browser con una chiave derivata da una passphrase
-- che il servizio non conosce mai: nel database restano solo testi cifrati (formato "enc1:...").

-- Verifica della passphrase: un testo cifrato con la chiave della famiglia (inutile senza la passphrase).
-- Serve a capire se la passphrase inserita è quella giusta, senza mai vederla.
alter table public.famiglie add column verifica text check (verifica is null or char_length(verifica) < 500);

-- La busta cifrata (nome + dati) è più grande del dato in chiaro.
alter table public.persone drop constraint if exists persone_dati_check;
alter table public.persone add constraint persone_dati_check check (pg_column_size(dati) < 250000);

-- Da ora il database rifiuta ogni scrittura in chiaro: chi ha solo il codice di invito non può inserire o alterare un dato di salute
-- scrivendolo senza cifratura. («not valid»: le righe già presenti non vengono controllate, solo le nuove scritture.)
alter table public.persone add constraint persone_solo_cifrate check (
  nome = 'Persona' and jsonb_typeof(dati -> 'cifrato') = 'string' and (esito is null or jsonb_typeof(esito -> 'cifrato') = 'string')
) not valid;

-- I membri non possono riscrivere a mano la verifica della passphrase o il codice di invito (le funzioni lo fanno al posto loro):
-- dell'aggiornamento diretto resta solo il nome della famiglia.
revoke update on public.famiglie from authenticated;
grant update (nome) on public.famiglie to authenticated;

-- Chi per primo sceglie la passphrase salva la verifica; non si può sovrascrivere (solo azzerare_cifratura, che cancella i dati).
create function public.imposta_verifica(p_famiglia uuid, p_verifica text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.e_della_famiglia(p_famiglia) then raise exception 'Non fai parte di questa famiglia'; end if;
  if p_verifica is null or char_length(p_verifica) not between 20 and 499 then raise exception 'Verifica non valida'; end if;
  update public.famiglie set verifica = p_verifica where id = p_famiglia and verifica is null;
  return found;
end $$;

-- Passphrase dimenticata: solo chi ha creato la famiglia può ripartire da zero. I dati cifrati non si possono più leggere,
-- quindi vengono cancellati: è irreversibile.
create function public.azzera_cifratura(p_famiglia uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.e_admin_famiglia(p_famiglia) then raise exception 'Solo chi ha creato la famiglia può farlo'; end if;
  delete from public.persone where famiglia_id = p_famiglia;
  update public.famiglie set verifica = null where id = p_famiglia;
end $$;

-- Codice di invito più lungo (20 caratteri, circa 80 bit): non si indovina.
alter table public.famiglie alter column codice_invito set default upper(substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 20));

-- Limite di 12 persone senza corse: due ingressi nello stesso istante non possono superarlo.
create or replace function public.unisciti_a_famiglia(p_codice text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  select id into fid from public.famiglie where codice_invito = upper(btrim(p_codice));
  if fid is null then raise exception 'Codice di invito non valido'; end if;
  perform pg_advisory_xact_lock(hashtext(fid::text));
  if (select count(*) from public.membri_famiglia where famiglia_id = fid) >= 12 then
    raise exception 'La famiglia ha raggiunto il numero massimo di persone';
  end if;
  insert into public.membri_famiglia (famiglia_id, utente_id) values (fid, auth.uid())
    on conflict do nothing;
  return fid;
end $$;

create or replace function public.rigenera_codice(p_famiglia uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare nuovo text;
begin
  if not public.e_admin_famiglia(p_famiglia) then raise exception 'Solo chi ha creato la famiglia può farlo'; end if;
  nuovo := upper(substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 20));
  update public.famiglie set codice_invito = nuovo where id = p_famiglia;
  return nuovo;
end $$;

revoke execute on function public.imposta_verifica(uuid, text), public.azzera_cifratura(uuid) from public, anon;
grant execute on function public.imposta_verifica(uuid, text), public.azzera_cifratura(uuid) to authenticated;
