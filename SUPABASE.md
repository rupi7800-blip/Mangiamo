# Archivio condiviso (Supabase)

Senza queste impostazioni l'app lavora solo sul dispositivo. Con Supabase configurato, ogni persona ha un
accesso (email e password) e una famiglia condivide profili, piani e lista della spesa su tutti i dispositivi.

## Costi
Il piano gratuito di Supabase basta. Le chiavi dell'intelligenza artificiale NON sono nel database: ognuno
inserisce la propria nell'app e resta nel suo browser, quindi la famiglia non paga l'IA di nessun altro.
Nota: nel piano gratuito un progetto inattivo per circa una settimana viene messo in pausa e va riattivato.

## Passi
1. Crea un progetto Supabase (piano gratuito) e scegli la regione più vicina (eu-central-1).
2. Applica in ordine `supabase/migrations/0001_famiglie.sql` e `0002_nomi_utenti.sql` (SQL Editor, oppure `supabase db push`).
3. In Authentication, Providers, Email: lascia attivo l'accesso con email e password.
   Il servizio di posta incluso nel piano gratuito invia pochi messaggi all'ora: per la conferma
   dell'email conviene collegare un tuo servizio di posta, oppure disattivare "Confirm email"
   se in famiglia vi fidate dell'indirizzo inserito.
4. In Authentication, URL Configuration, imposta l'indirizzo dell'app come "Site URL".
5. Copia in `.env.local` l'indirizzo del progetto e la chiave pubblica (anon/publishable):
   `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## Come funziona la condivisione
- Chi crea la famiglia ne è l'amministratore e riceve un codice di invito di 12 caratteri.
- Chi ha il codice entra dall'app con "Entra in una famiglia" (massimo 12 persone).
- L'amministratore può cambiare il codice se è finito a qualcuno che non deve averlo.
- Tutti i membri leggono e modificano le persone (anche i figli, che non hanno bisogno di un accesso).
- Le regole di sicurezza sono nel database (Row Level Security): chi non è nella famiglia non vede nulla.
- Se due persone modificano la stessa scheda nello stesso momento, vale l'ultimo salvataggio.

## Nomi
- Ogni utente sceglie il proprio nome al primo accesso e lo può cambiare. Gli altri della famiglia vedono quel nome, mai l'email.
- Le persone del piano (anche i figli) hanno il nome che scrivi tu; chi ha creato la famiglia può cambiarne il nome.

## Cifratura end-to-end (migrazione 0003)
Applica anche `supabase/migrations/0003_cifratura.sql`. Aggiunge la verifica della passphrase alla famiglia, le funzioni `imposta_verifica` e `azzera_cifratura`, il codice di invito di 20 caratteri e il limite di 12 persone senza corse.
Nome, dati ed esito delle persone si cifrano nel browser: nel database ci sono solo testi `enc1:...`. Le righe salvate prima della migrazione si leggono ancora e vengono rimesse cifrate al primo accesso con la passphrase. Dettagli in `SICUREZZA.md`.
