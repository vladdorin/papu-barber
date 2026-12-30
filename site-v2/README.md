# Papu the Barber · site v2 (în test)

O variantă separată de site, ca s-o comparăm cu aplicația actuală. Aplicația Expo nu e atinsă.
HTML, CSS și JS simple, fără build și fără dependențe.

## Pornire

```
cd site-v2
python3 -m http.server 5174
```

Apoi deschide http://127.0.0.1:5174.

## De unde vin datele

- **Servicii, program, zile blocate, ore ocupate**: live, din același Supabase ca aplicația (cheia publică). Orele libere se calculează cu aceeași logică: `slots.js` și `phone.js` sunt copiate din `src/`. Dacă se schimbă acolo, copiază-le din nou.
- **Google Calendar**: intervalele ocupate vin prin funcția `calendar-sync` (`busy`), ca în aplicație.
- **Vremea la ora programării**: [Open-Meteo](https://open-meteo.com) (gratuit, fără cheie, prognoză pe 16 zile). Se păstrează 30 de minute în browser.
- **Harta mică**: dale OpenStreetMap. Pinul e pe Strada Tulnicului (coordonatele străzii, nu ale numărului 16).
- **Timpul de mers**: doar dacă clientul apasă „Cât faci?” și dă voie la locație. Ruta vine de la serverul demo OSRM, bun pentru test. Pentru producție ar trebui alt serviciu de rute.
- **Galerie**: ultimele postări de Instagram din Supabase, dacă există, apoi pozele din `img/`.

## Programarea e în mod demo

În `app.js`, `CFG.liveBooking` e `false`: tot fluxul merge, dar programarea **nu** se trimite în agenda lui Papu.
Pune `true` ca să creeze programări reale (`create_booking` + evenimentul din Google Calendar, ca în aplicație).

## Ce e diferit față de sursa de inspirație

Inspirat din stil (lumină caldă, sticlă mată, titluri mari cu un cuvânt în serif italic, apariții la scroll), nu copiat:
accent negru și alamă în loc de albastru, alte fonturi (Inter + Instrument Serif), hero cu trei fotografii care se desfac la scroll, bandă de text care curge,
selector de programare în trei pași cu bilet, glisor de navigație spre Waze, Google Maps sau Hărți Apple, texte proprii.
