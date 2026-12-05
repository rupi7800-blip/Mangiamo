# Sicurezza di Mangiamo

Cosa è protetto, dove stanno i segreti e cosa fare se qualcosa va storto.

## Le chiavi non stanno mai nel repository
- La chiave IA (Anthropic) la scrive ogni persona nell'app: resta nel suo browser, **cifrata**, e viaggia solo verso `/api/*` nell'intestazione `x-chiave-ia`. Non va nel database, non nei log, non nelle risposte, non nel codice.
- La chiave di riserva sul server (`ANTHROPIC_API_KEY`) è facoltativa e **spenta di default**: si usa solo con `USA_CHIAVE_SERVER=true`, con limiti stretti. Va solo nelle variabili d'ambiente del servizio che ospita l'app (mai in un file del repository).
- Supabase: nel browser c'è solo la chiave pubblica (`NEXT_PUBLIC_SUPABASE_ANON_KEY`), pensata per essere visibile; la protezione sono le regole del database (RLS in `supabase/migrations`). La chiave `service_role` non si usa e non va mai messa nell'app.
- `.env*` e i file di chiavi sono esclusi da git. Il test `src/lib/segreti.test.ts` fa fallire la build se un file contiene chiavi, token, chiavi private o indirizzi con password.
- **Se una chiave è stata pubblicata per errore**: toglila dal file, cambiala subito dal pannello del servizio (console Anthropic, Supabase) e considera la vecchia compromessa: la cronologia di git la conserva.

## Cifratura
- **Sul dispositivo**: la chiave IA e i dati delle persone (età, peso, patologie, piani) sono salvati nel browser cifrati (AES-256-GCM) con una chiave casuale non esportabile, custodita in IndexedDB. Chi legge la memoria del browser (copie di sicurezza, altri utenti del computer) trova solo testo cifrato. Se il browser non può cifrare la chiave IA non viene salvata; i dati restano in chiaro e l'app avvisa.
- **Online (famiglia condivisa)**: nome, dati ed esito dei piani si cifrano **nel browser** con una chiave derivata dalla *passphrase della famiglia* (PBKDF2, 600.000 iterazioni). Sul database restano solo testi cifrati: nemmeno chi gestisce il progetto Supabase può leggerli. Ogni dato è legato alla sua riga: non si può scambiare con un'altra persona o famiglia.
- La passphrase non viene mai inviata. Si sceglie alla creazione della famiglia e la si dà alle altre persone insieme al codice di invito. **Se la perdi i dati non si recuperano**: chi ha creato la famiglia può ripartire da zero (cancella le persone e i piani) con «Ho dimenticato la passphrase».
- «Blocca» e «Esci» fanno dimenticare la chiave della famiglia a quel dispositivo: serve di nuovo la passphrase.
- Non sono cifrati (servono al database per funzionare): il nome della famiglia, il codice di invito, i nomi con cui le persone con accesso si presentano, le email (stanno nell'accesso di Supabase e non sono mostrate agli altri).

## Le API dell'app (`/api/piano`, `/api/sostituisci`, `/api/estrai`)
- Rispondono solo a richieste della stessa origine (un altro sito non può usarle dal browser di un utente), solo JSON, con corpo massimo di 400 KB.
- Limite di richieste per indirizzo: 30 al minuto; senza chiave dell'utente (cioè con la chiave di riserva) 5 ogni 10 minuti. Il limite è in memoria di ogni istanza: se l'app gira su molte istanze serverless metti un limite anche davanti (CDN o gateway).
- Gli errori non rivelano dettagli interni e le risposte non si conservano in cache.
- Intestazioni su ogni pagina: CSP (script, collegamenti e frame solo dove previsto), `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, HSTS, `Permissions-Policy`, `X-Content-Type-Options`.

## Cosa resta da sapere
- I dati personali che compongono il piano (profilo, patologie, esigenze) vanno ad Anthropic per creare i piani: è inevitabile, usano l'IA. Non sono indicazioni mediche.
- L'anteprima su GitHub Pages / Claude salva chiave e dati cifrati nel browser; la sincronizzazione nello spazio privato dell'artefatto non è cifrata con la passphrase.
- Un XSS (script malevolo nella pagina) potrebbe usare la chiave del browser mentre l'app è aperta: per questo la CSP è stretta e non si usa mai HTML grezzo nei componenti.
- Tutti i membri di una famiglia possono modificare le persone della famiglia (è voluto).
