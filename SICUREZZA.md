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
- **Online (famiglia condivisa)**: nome, dati ed esito dei piani si cifrano **nel browser** con una chiave derivata dalla *passphrase della famiglia* (PBKDF2, 600.000 iterazioni; almeno 12 caratteri, meglio 4-5 parole). Sul database restano solo testi cifrati: nemmeno chi gestisce il progetto Supabase può leggerli. Ogni dato è legato alla sua riga: non si può scambiare con un'altra persona o famiglia.
- Il database **rifiuta** ogni riga non cifrata (vincolo `persone_solo_cifrate`) e l'app non mostra né «sistema» una riga trovata in chiaro: chi ha solo il codice di invito non può falsificare un dato di salute. Una riga illeggibile (altra passphrase, dato alterato) viene saltata e segnalata, senza bloccare la famiglia e senza essere cancellata.
- Se la passphrase viene azzerata da un altro dispositivo, la chiave salvata qui non vale più e l'app la chiede di nuovo.
- La passphrase non viene mai inviata. Si sceglie alla creazione della famiglia e la si dà alle altre persone insieme al codice di invito. **Se la perdi i dati non si recuperano**: chi ha creato la famiglia può ripartire da zero (cancella le persone e i piani) con «Ho dimenticato la passphrase».
- «Blocca» e «Esci» fanno dimenticare la chiave della famiglia a quel dispositivo: serve di nuovo la passphrase.
- Non sono cifrati (servono al database per funzionare): il nome della famiglia, il codice di invito, i nomi con cui le persone con accesso si presentano, le email (stanno nell'accesso di Supabase e non sono mostrate agli altri).

## Le API dell'app (`/api/piano`, `/api/sostituisci`, `/api/estrai`)
- Rispondono solo a richieste della stessa origine (un altro sito non può usarle dal browser di un utente), solo JSON, con corpo massimo di 400 KB.
- Limite di richieste per indirizzo (quello messo dal proxy dell'hosting, non quello scritto da chi chiama): 30 al minuto; senza chiave dell'utente (cioè con la chiave di riserva) 5 ogni 10 minuti per indirizzo e 60 all'ora in tutto, e con la chiave di riserva non si scelgono i modelli. Il limite è in memoria di ogni istanza: se l'app gira su molte istanze serverless metti un limite anche davanti (CDN o gateway).
- Gli errori non rivelano dettagli interni e le risposte non si conservano in cache.
- Intestazioni su ogni pagina: CSP (script, collegamenti e frame solo dove previsto), `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, HSTS, `Permissions-Policy`, `X-Content-Type-Options`.

## Ricerche su siti e banche dati gratuiti (`/api/cerca`)
- Fonti, tutte gratuite e senza chiavi: Open Food Facts (prodotti e valori nutrizionali), TheMealDB (ricette), Wikipedia in italiano (schede). Il server chiama **solo questi tre indirizzi fissi** (https, nessun reindirizzamento), con tempo massimo di 8 secondi e risposta massima di 600 KB; le risposte uguali si ricordano 10 minuti.
- Ai siti arriva **solo la parola cercata**: nessun dato personale, nessuna chiave. Le richieste partono dal server, quindi l'indirizzo dell'utente non arriva ai siti; per lo stesso motivo l'app non carica immagini da siti esterni.
- I dati ricevuti non si fidano: si leggono campo per campo, si tagliano a lunghezza massima e si tengono solo gli indirizzi https dei siti ammessi; nelle pagine si mostrano come testo, mai come HTML.
- Stesse protezioni delle altre API (stessa origine, JSON, limite di richieste per indirizzo).

## Cosa resta da sapere
- I dati personali che compongono il piano (profilo, patologie, esigenze) vanno ad Anthropic per creare i piani: è inevitabile, usano l'IA. Non sono indicazioni mediche.
- L'anteprima su GitHub Pages / Claude salva chiave e dati cifrati nel browser; la sincronizzazione nello spazio privato dell'artefatto non è cifrata con la passphrase.
- Un XSS (script malevolo nella pagina) potrebbe usare la chiave del browser mentre l'app è aperta. Nei componenti non si usa mai HTML grezzo, ma la CSP ammette gli script in linea di Next (`'unsafe-inline'`): una CSP con nonce per ogni richiesta la renderebbe più forte ed è il prossimo passo consigliato.
- Chi ha il codice di invito può provare passphrase deboli offline sui dati cifrati: scegline una lunga. Dopo aver tolto una persona dalla famiglia, genera un nuovo codice di invito («Nuovo codice di invito»).
- «Esci e dimentica la chiave IA» serve su un computer che non è tuo.
- Tutti i membri di una famiglia possono modificare le persone della famiglia (è voluto).
