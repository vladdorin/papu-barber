# Papu the Barber

Aplicație iOS și Android pentru programări la frizerie. Clienții aleg serviciul, ziua și ora din intervalele deschise de Papu. Papu are un cont de admin pentru program, zile blocate, programări și prețuri. Plata se face la salon.

Cost: totul e gratuit, în afară de Apple Developer Program (99 USD/an, doar pentru App Store) și Google Play (25 USD, o singură dată, doar pentru publicare).

## Pornire rapidă

1. Instalează Node.js LTS (nodejs.org).
2. Creează un proiect gratuit pe [supabase.com](https://supabase.com).
3. În SQL Editor, rulează `supabase/schema.sql`.
4. În Supabase Auth, creează utilizatorul lui Papu (email + parolă). Copiază user id-ul și rulează la sfârșitul fișierului SQL:
   `insert into admins (user_id) values ('UUID');`
5. În `app.json`, completează `supabaseUrl` și `supabaseAnonKey` (Project Settings → API).
6. Din folderul proiectului:
   ```
   npm install
   npx expo start
   ```
   Scanează codul QR cu aplicația Expo Go (gratuită) pe telefon.

## Structură

- `App.js`: navigare între modul client și admin
- `src/api.js`: toate apelurile către Supabase
- `src/slots.js`: calculul intervalelor libere (program − zile blocate − programări existente − trecut)
- `src/screens/ClientScreen.js`: flow-ul de programare pentru clienți
- `src/screens/AdminScreen.js`: program, prețuri, zile blocate, programări
- `supabase/schema.sql`: tabele, reguli de acces (RLS) și prevenirea suprapunerilor

## Sincronizare Google Calendar (o singură dată)

Funcția `supabase/functions/calendar-sync` creează un eveniment la fiecare programare, îl șterge la anulare și ia din calendar intervalele ocupate, ca să nu se suprapună cu evenimentele personale ale lui Papu.

1. **Google Cloud Console** (console.cloud.google.com): creează un proiect, activează **Google Calendar API** și configurează **OAuth consent screen** (tip External, adaugă emailul lui Papu la Test users).
2. Creează un **OAuth Client ID** de tip „Web application” și pune `https://developers.google.com/oauthplayground` la Authorized redirect URIs.
3. Pe [OAuth Playground](https://developers.google.com/oauthplayground): setează în ⚙ „Use your own OAuth credentials” cu Client ID și Secret, selectează scope-ul `https://www.googleapis.com/auth/calendar`, autorizează cu contul Google al lui Papu și apoi „Exchange authorization code for tokens”. Copiază **Refresh token**.
4. **Important:** în OAuth consent screen apasă **Publish app**. În modul „Testing”, refresh token-ul expiră după 7 zile. Pentru uz personal, Google afișează un avertisment „unverified app”, pe care îl treci cu „Advanced → Continue”.
5. Instalează Supabase CLI (`npm i -g supabase`, gratuit), apoi din folderul proiectului:
   ```
   supabase login
   supabase link --project-ref PROJECT_REF
   supabase secrets set GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... GOOGLE_REFRESH_TOKEN=...
   supabase functions deploy calendar-sync
   ```
6. Rulează în Supabase SQL Editor `supabase/schema.sql` din nou (adaugă coloana `google_event_id`; scriptul e sigur de rulat de mai multe ori).

Dacă Papu are mai multe calendare, setează `GOOGLE_CALENDAR_ID` (ID-ul calendarului, din setările lui Google Calendar). Implicit e calendarul principal.

Limitări:
- Dacă sincronizarea cu Google eșuează la o programare, programarea rămâne salvată în aplicație, dar evenimentul nu apare în calendar. Încă nu există un buton de reîncercare în admin (de adăugat).
- Anularea din admin șterge evenimentul. Dacă Papu șterge manual evenimentul din Google, aplicația nu observă, dar nu e problemă: funcția tratează evenimentul șters ca deja anulat.

## Postări Instagram automate

Funcția `instagram-sync` ia zilnic ultimele 30 de postări ale lui Papu, descarcă pozele în Supabase Storage și le afișează în aplicație. Postările șterse de pe Instagram dispar și din aplicație.

Pași pentru Papu (o singură dată, din contul lui):
1. În aplicația Instagram: Setări → Cont → Trece la contul profesional → Creator sau Business (gratuit, nu pierde postările sau followerii).
2. Pe developers.facebook.com, creează o aplicație de tip „Business” și adaugă produsul „Instagram” (Instagram API with Instagram Login). Papu trebuie adăugat ca „Instagram Tester” și acceptă invitația din setările contului de Instagram.
3. În produsul Instagram din aplicația Meta, apasă „Generate token” pentru contul lui și copiază tokenul. Valabil 60 de zile, îl reînnoiește funcția singură.
4. Trimite tokenul (sau pune-l tu) în Supabase SQL Editor:
   ```
   insert into app_settings (key, value) values ('ig_token', to_jsonb('TOKEN_AICI'::text))
   on conflict (key) do update set value = excluded.value, updated_at = now();
   ```
5. Deploy: `supabase functions deploy instagram-sync`.
6. În GitHub, adaugă workflow-ul `.github/workflows/instagram-sync.yml` (există deja în proiect). Rulează-l manual prima dată din tab-ul Actions pentru test.

Limitări:
- Tokenul merge doar cu contul de Instagram Business sau Creator. Conturile personale nu pot fi folosite.
- Până când aplicația Meta primește aprobare de la Meta, rămâne în modul de dezvoltare: merge doar pentru conturile adăugate ca testeri, ceea ce e suficient pentru Papu.
- Pozele carusel sunt afișate doar prima imagine.
- Verifică produsul și pașii pe developers.facebook.com, pentru că Meta schimbă des interfața.

## Varianta v2 (concept, demo)

Un al doilea aspect al aplicației, inspirat de site-ul din `site-v2/`: fundal cald deschis, Inter + Instrument Serif, carduri de sticlă, bară de taburi plutitoare, vremea la ora programării și swipe spre Waze / Google Maps. Are toate ecranele din v1 (programare, cont, listă de așteptare, Arcade, admin, ghid), dar rulează în **mod demo**: datele de cont și programările din admin sunt inventate, iar nicio scriere nu ajunge în Supabase (nu se creează programări reale).

```bash
npm run start:v2      # Expo Go / simulator / web cu aspectul v2
npm run export:v2     # build web în dist-v2/
npm run deploy:v2     # build + publicare pe workerul separat papu-app-v2
```

Comutatoarele sunt variabile de build: `EXPO_PUBLIC_UI=v2` (aspectul) și `EXPO_PUBLIC_DEMO=1` (date false, fără scrieri). Fără ele, aplicația e v1, neschimbată. Codul specific v2 e în `src/v2/` și `src/theme.js`.

**Varianta v3** = v2 + prima pagină cu elemente din v1: hero cu fotografii care se schimbă și titlul „PROGRAMEAZĂ-TE ACUM”, banda și titlurile cu textele din v1, serviciile într-un carusel cu glisare, alegerea serviciului ca listă, galeria cu pozele întregi. Restul ecranelor sunt ca în v2.

```bash
npm run start:v3 · npm run export:v3 · npm run deploy:v3   # worker separat papu-app-v3
```

## Ce nu este încă făcut

- **Reîncercarea automată** a sincronizărilor eșuate.
- **Notificări** către Papu și clienți (push gratuit prin Expo Notifications, sau SMS, care costă).
- **Testare**: codul nu a fost rulat încă. Logica de sloturi din `src/slots.js` trebuie verificată pe telefon.
- **Build și publicare**: EAS Build are un plan gratuit limitat; alternativ, build local.
