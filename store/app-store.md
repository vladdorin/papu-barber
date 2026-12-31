# Fișa App Store: Papu the Barber

Textele sunt gata de copiat în App Store Connect. Limba principală: **Română**.

## Informații despre aplicație

| Câmp | Valoare |
|---|---|
| Nume (max. 30) | Papu the Barber |
| Subtitlu (max. 30) | Programări la frizerie |
| Bundle ID | ro.papubarber.app |
| SKU | papu-barber-ios |
| Categorie principală | Lifestyle |
| Categorie secundară | niciuna |
| Preț | Gratuit |
| Disponibilitate | România |
| Politica de confidențialitate | https://papu.vladvdorin.workers.dev/confidentialitate |
| Suport | https://papu.vladvdorin.workers.dev/suport |
| Marketing (opțional) | https://papu.vladvdorin.workers.dev |
| Copyright | 2026 + numele legal al lui Papu sau al firmei |

## Text promoțional (max. 170)

Vezi orele libere ale lui Papu și programează-te în câteva atingeri. Plătești la salon, după tuns.

## Descriere

Programează-te la Papu the Barber, în Alba Iulia, direct de pe telefon.

Alegi serviciul, ziua și ora. Vezi doar orele libere, luate direct din agenda lui Papu. Înainte să confirmi, ai pe ecran prețul, durata, adresa și vremea de la ora la care vii.

CE POȚI FACE
• Te programezi la tuns, la barbă sau la amândouă
• Îți vezi programările și le anulezi din aplicație
• Primești un memento înainte de programare, dacă pornești notificările
• Programezi și pe altcineva din contul tău, de exemplu copilul
• Vezi promoțiile lui Papu și prețul redus înainte să confirmi
• Intri pe lista de așteptare când o zi e plină
• Deschizi drumul spre salon în aplicația ta de hărți
• Te joci Papu Run, Flappy Scissors sau Hair Snake

BINE DE ȘTIUT
• Plata se face la salon. Aplicația nu cere cardul.
• Contul e opțional. Cu el îți vezi programările și istoricul și îl poți șterge oricând.
• Dacă faci multe programări într-o zi sau într-o săptămână, următoarele așteaptă aprobarea lui Papu.

Strada Tulnicului nr. 16, Alba Iulia
Telefon: 0745 210 590

## Cuvinte cheie (max. 100 de octeți, fără diacritice)

frizerie,frizer,tuns,barba,programare,barbershop,alba iulia,coafor,barbati,fade,salon

## Noutăți (versiunea 1.0.0)

Prima versiune a aplicației.

## Capturi

În `capturi-iphone/`: 6 imagini PNG de 1320 × 2868 (iPhone cu ecran mare), în ordinea din numele fișierelor. Aplicația e doar pentru iPhone, deci nu trebuie capturi de iPad.
Programările și numele din capturi sunt date de test.

## App Privacy

„Do you or your third-party partners collect data from this app?” → **Yes**

„Used to track you” → **No** la toate. Toate se bifează **Linked to the user**, cu scopul **App Functionality**.

| Tip de dată | De ce |
|---|---|
| Name | programare și cont |
| Phone Number | programare și cont |
| Email Address | cont |
| User ID | cont |
| Device ID | adresa pentru notificări |
| Gameplay Content | scorurile din Arcade |
| Other User Content | porecla din clasament |
| Other Data Types | data nașterii (opțional) și programările |

La Name, Phone Number, Email Address și data nașterii se adaugă și scopul **Developer's Advertising or Marketing**, pentru că aplicația cere acordul pentru oferte.

Nu se colectează: locația, date de plată, contacte, date de sănătate, istoric de navigare, date de diagnosticare.

## Clasificarea de vârstă

Răspuns „None” sau „No” la violență, conținut sexual, limbaj, alcool, droguri, jocuri de noroc, loot boxes, conținut medical, acces liber la web, chat și reclame.
La **User-Generated Content**: **Yes**, pentru porecla vizibilă în clasament. Porecla trece printr-un filtru, poate fi raportată, iar Papu o poate ascunde sau poate bloca jucătorul. Apple calculează singur vârsta din răspunsuri.

## Alte întrebări

- Export compliance: declarat deja în aplicație (`ITSAppUsesNonExemptEncryption = false`, doar HTTPS).
- Content rights: aplicația arată fotografii și harta OpenStreetMap (cu mențiunea ei). Confirmă că Papu are drepturi pe fotografii.
- Statut de comerciant (DSA, obligatoriu în UE): îl declară titularul contului. Pentru comercianți, Apple afișează public adresa, telefonul și emailul.

## Note pentru recenzor (App Review)

Se lipesc în engleză. Contul de test se scrie doar în App Store Connect, la „Sign-in information”, nu aici: repo-ul e public.

> Papu the Barber is the booking app of a single barbershop in Alba Iulia, Romania. The interface is in Romanian.
>
> Booking works without an account: open "Programare", choose a service, a day and a time, then enter a name and phone number. Payment happens at the shop, for a real-world service, so the app has no in-app purchases.
>
> Bookings go to the barber's real calendar. If you complete one, please cancel it from "Contul meu" → "Anulează programarea" while signed in to the test account.
>
> Account deletion: "Contul meu" → scroll to the bottom → "Șterge contul". Please do this last, because it removes the test account.
>
> Game leaderboards show player nicknames. Nicknames are filtered, any player can report one with the flag button (it is hidden for them at once), and the owner can hide it or block the player.
>
> "Admin" is a tab for the shop owner only and is hidden for customers.

## Pașii de publicare

1. Contul Apple Developer (99 USD pe an). Cu cont de firmă apare numele firmei; cu cont personal apare numele persoanei.
2. Rulează `supabase/migration-19-promotii-altcineva-porecle.sql` în Supabase → SQL Editor. Aduce promoțiile, filtrul și raportarea poreclelor (cerute de Apple).
3. Creează un cont de test obișnuit (nu admin) pentru recenzor.
4. `npx eas-cli login`, apoi `npx eas-cli build -p ios --profile production`. La prima rulare cere contul Apple și poate crea singur certificatele și cheia pentru notificări.
5. `npx eas-cli submit -p ios`, apoi testare pe un iPhone real prin TestFlight: programare, anulare, notificări, ștergerea unui cont de test.
6. Completează fișa cu textele de mai sus, alege build-ul și apasă „Submit for Review”.
