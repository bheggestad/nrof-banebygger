# Ulveklubbens banebygger

Stagebygger for NROF nivå 3 (Skytereglement 2026, del II). Tegn stagen i 2D, se den i 3D, få regelkontroll, skriv ut A4-brief og skåringsskjema, og kjør stevner med skåring og resultatliste. Klubben deler et felles bibliotek med stager og banemaler, med innlogging og tilgangsstyring.

## Innhold

- **Omvisning:** første gang man logger inn på en enhet, åpnes en omvisning med piler og korte forklaringer: Hent ▾ (ny stage, banemal, bibliotek), paletten, linjer, skissen og hurtigtastene, verktøylinja og 3D, egenskaper, stagebriefen, kontroll, mål, lagring, utskrift og stevne (nytt stevne, øvelser, skåring og resultater). Den finnes også under «? Hjelp», som hele omvisningen eller som kapitler («Lage en stage», «Brief, kontroll og utskrift», «Stevne og skåring»). Bla med Neste/Tilbake eller piltastene, `Esc` avslutter. At omvisningen er vist, huskes på brukeren i databasen (`profiles.tour_seen_at`), så den åpnes av seg selv bare én gang per person – også på en ny mobil eller PC – og dessuten i nettleseren.
- **Skjulte stager** i et stevne er merket «🔒 Skjult til 22.12.2026» (dagen de deles med klubben) i biblioteket, i stevnet, i Stage-fanen og ved stagenavnet øverst.
- **Startposisjon:** pila i paletten peker oppover, slik den står når den legges inn.
- **2D og 3D med samme modell.** Alt lagres i meter. Fotavtrykket i 2D er i riktig målestokk og er det samme som 3D bygger på. Symbolene oppå er bare lesbare markører.
- **Rotering i 3D:** valgt objekt får en ring med et grep. Dra i grepet for å rotere (`Shift` gir 15°-trinn). I egenskapene stilles rotasjonen med tallfelt og glidebryter (plassering gjøres i skissen, ikke med X/Y).
- **Navn i 3D** står litt over objektet med en tynn strek ned, og løftes trinnvis når de ellers ville ha dekket hverandre. Startbildet i 3D («Oversikt») er så nært at det som er tegnet, fyller bildet (vollene får stikke ut).
- **Navn i 2D** legges ikke oppå holdernumrene på trekassen, og det vises ingen høydetall i skissen (høyden står i egenskapene).
- **Bredere sidepanel:** «⟷» øverst til høyre i sidepanelet gjør det bredt (lettere å fylle ut briefen), og samme knapp gir vanlig bredde igjen. Du kan også dra i venstrekanten av panelet; dobbeltklikk på kanten gir vanlig bredde. Bredden huskes på enheten, og skissen beholder alltid litt plass.
- **Volvo 240 i 3D** er hul med interiør (seter, dashbord, teppe, kledning), lakkerte hjulbuer og uten løse skvettlapper.
- **Bilene i 3D** har tonet glass med gjenskinn, avrundede kanter på panser, dører og støtfangere, og en myk skygge under bilen. Volvoen har blank lakk med klarlakk.
- **VW Amarok** er lik Heimevernets: matt grønn uten mønster og uten krom, dobbeltkabin med lang bakdør, hardtop (plantopp) over lasteplanet som heller svakt bakover og har skrå bakluke (kan slås av i egenskapene: «Hardtop (plantopp) over lasteplanet»), ratt foran dashbordet, sort takplattform med vindavviser, antenne, sorte stålfelger med navkapsel, grå plaststøtfanger med bikubegitter og myke sjakler, sorte speil og hvitt skilt med «NROF».
- **Mercedes G-Wagen** er Forsvarets lange feltvogn (W460) med mål fra bilder: 4,55 m med reservehjul, akselavstand 2,85 m, frontruta og døra godt bak forhjulet. Kalesjen stiger skrått fra frontruta til B-stolpen, og lasteromsdelen bak er høyere, med to plastvinduer på hver side og takgrind med antenner og GPS-kuppel. Matt norsk kamuflasje med store felt, grønne stålfelger, svart grill med stjerne, runde lykter i svarte lyktehus og hvitt skilt med «NROF».
- **Mobil:** skissen fyller skjermen. «＋ Objekter» og «Egenskaper og brief» nederst åpner paletten og sidepanelet nedenfra (samme knapp lukker), og paletten lukkes når et objekt er lagt inn. Toppfeltet og verktøylinja viser bare ikonene, og menyene i toppfeltet (Hent, Lagre, konto) åpnes i full bredde rett under knappen.
- **Ikoner:** knappene har egne strekikoner i appens farger (js/ui/icons.js) i stedet for emojier, som ser ulike ut fra maskin til maskin. I koden kan teksten fortsatt skrives med emojien; den byttes ut automatisk.
- **Gjennomsiktige vegger i 3D:** knappen «Gjennomsiktig» gjør vegger, dører, barrikader, tønner, biler o.l. delvis gjennomsiktige (av/på), og glidebryteren ved siden av stiller hvor mye (10–95 %). Mål, skiver, voll og trekasse holdes massive. Nyttig når du går gjennom stagen i skytterens øye.
- **Omgivelser i 3D:** grusplass, voll, skogbunn, åser med granskog og overskyet himmel, som på Ulven. Trær som ville stått i veien for utsikten i oversikten, vises ikke. Slås av/på med «Skog og himmel i 3D» under «Visning ▾» (huskes i nettleseren). «Kveldsmodus i 3D (lyskastere)» under «Visning ▾» gir mørk kveld med lyskastere på fire master langs banen, slik den ser ut på kveldsstevner om vinteren (huskes i nettleseren). Går 3D tregt, senkes oppløsningen og detaljene automatisk. Delene i hver modell slås sammen per materiale før de tegnes (færre tegnekall), så 3D går jevnere på mobil og nettbrett.
- **Snapping** til hjørner, midtpunkter, kanter (også yttersidene på trekasse og voll), kryss og rutenett, i både 2D og 3D (samme motor). Hold `Alt` for fri plassering og `Shift` for 45°-trinn.
- **Objekter fra reglementet:** papp (hel, ½, ⅓, ¼), stål (popper, plater, med egen innstilling for høyde og størrelse), leirdue (liggende eller stående i klype), svingere (også Mikke Mus med popper: symmetrisk med to like plater, popperen utløser med snor som vises i 2D og 3D og ligger oppå kasse, bakvegg og voll, og svingeren snur seg selv så loddet vender mot popperen), No Shoot (også som overlegg foran mål, 9.5), barrikade (20 mm kryssfiner) med pålagte åpninger merket rødt i 2D og 3D, vegger med vindu/dør (i 2D vist forfra med åpningen, som barrikaden), nett, alpingjerdevegg (oransje eller sort plastnett på stolper, følger terrenget), grønnmalt skytebukk (A-bukker, topplanke med høy forkant, hylle og bord på forsiden), øvingsgranatkast med valgfri form (rund/oval eller firkantet) og størrelse, AO, skytelinje, sperrelinje, merkebånd, lekter, voll og trekasse med flyttbare holdernumre (lås numre og fordel jevnt mellom dem, f.eks. 1–10, 11–18, 19–25). Trekassen har grøft med betongdekke og bakvegg (0,7 m som standard), og kan få voll bak seg: flatt parti (2 m) før vollen skråner opp, bygd mot bakveggen eller helt ned til bakken. Stål og figurer som settes på vollen eller det flate partiet havner i riktig høyde, tønner (blå eller hvite), biler (VW Amarok, Volvo 240 stasjonsvogn, Mercedes G-Wagen fra Forsvaret med kalesje bak og norsk skogskamuflasje), oppgaver («Annen oppgave»: skilt i brunt eller grønt med utropstegn eller spørsmålstegn) og utstyr (M72, drone, rifle, pistol (Glock-type med valg: lykt, sleide fremme eller i bakre stilling, rødpunktsikte eller jernsikter – målene og 2D-symbolet følger valgene), magasiner (Magpul PMAG og Glock-type), såret soldat i full størrelse i norsk skogskamuflasje, og ukjent våpen til våpenhåndtering: boltrifle (modellert etter Mauser M98 med remhull i kolben), hagle (Benelli M4), automatgevær (AG-3) eller pistol (Colt 1911)). Sperrebånd følger terrenget, og vises bare som strek i 2D (kjeglene og stolpene vises i 3D).
- **Regelkontroll** mot 8.10–8.14, 9.2, 9.5, 9.7, 10.1, 5.3 og 2.3: skuddtall (maks 60/50), magasiner, minsteavstand til stål (10/50 m), NS bak mål, mål som vender bort, AO og briefens seks punkter. Et stålmål kan knyttes til en skytelinje/sperrelinje («Sikkerhetsavstand»): da måles 9.2-avstanden fra linjen, og avstanden vises i skissen. Advarsler og info kan ignoreres når de er vurdert (lagres i stagen, kan gjenopprettes). Feil kan ikke ignoreres.
- **Utskrift (A4), i denne rekkefølgen:**
  1. **Brief** på én stående side: sammendrag (antall mål av hver type, også NS og stål, og minimum antall skudd med rifle og pistol), de seks punktene fra 8.14, «Gjennomføring / stagebrief» og forklaringer. Skytebaneleder og assisterende SBL fra Stage / brief står øverst på brief og skåringsskjema. Den som tegner en ny stage, står som skytebaneleder til noe annet skrives inn (er det valgt en skytebaneleder på øvelsen i stevnet, brukes den). Navnene vises ikke når stagen åpnes med QR-koden. Skriften er så stor som mulig: er det god plass, blir den større (lettere å lese på avstand); er det trangt, krympes den, så alt får plass på én side. Detaljert måloversikt er et tilvalg.
  2. **2D-baneskisse** på egen side (auto, stående eller liggende), eller som liten skisse på briefsiden. Skissen fyller det som er igjen av siden etter overskrift, forklaringer og bunntekst, så det blir ingen tomme ekstrasider. Vollen er av som standard («Vis vollen i skissen» slår den på). Utsnittet kan velges selv: dra i skissen i forhåndsvisningen for å flytte, rull for å zoome («↺ Hele banen» tilbakestiller).
  3. **3D-bilde** (valgfritt) på egen side (stående eller liggende), eller som lite bilde på briefsiden. Perspektiv: som i 3D-vinduet, oversikt skrått bakfra, rett ovenfra eller fra startposisjonen – og dra (snu), Shift+dra (flytte) og rull (zoom) i bildet. 3D-vinduet påvirkes ikke. Utsnitt og perspektiv huskes for stagen til neste utskrift.
  4. **Skåringsskjema** (stående eller liggende) med samme sammendrag, og per skytter bare tid, tillegg (s), prosedyrefeil (tidstillegget i sekunder), totaltid og advarsler.
- Nye objekter som settes på bakken står rett (rotasjon 0). Mål som settes i trekassen vender samme vei som kassen.
- **Våpen per mål:** i en rifle- eller pistolstage er alle mål låst til det våpenet. Velger du et annet våpen på et mål (i egenskapene, i måloversikten eller for flere valgte mål), spør appen om øvelsestypen skal endres til kombinert (målet får det nye våpenet, de andre beholder sitt) eller til det andre våpenet (alle mål).
- **Stevne:** legg inn øvelsene først – med banemal, type (rifle/pistol/kombinert), skytebaneleder (fra lista over medlemmer og skyttere, eller fritekst) og magasinkrav – og tegn dem i byggeren når det passer («Tegn i byggeren» åpner «Ny stage» ferdig utfylt; når stagen lagres, kobles den til øvelsen). Tegnede stager låses som kopi. Stevnet summerer minimum antall skudd per våpen og kontrollerer stevnet som helhet: minst én øvelse der alle magasiner skal medbringes (2.3), hvor tvungent magasinbytte er lagt inn (8.12), vekting rifle/pistol (8.1) og feil i de enkelte stagene. Deltakerlisten importeres fra Excel (.xlsx) eller CSV med kolonnene Fornavn og Etternavn (eller Navn) – bare navnene tas med. Ledige plasser kan legges til for etteranmeldte. Skytterne går i ulik rekkefølge på hver øvelse (øvelse 2 omvendt, øvelse 3 delt i midten osv.), og skåringsskjemaene skrives ut i den rekkefølgen. Klassen (T1, T2 eller Åpen) settes på stevnedagen når man ser våpnene; inntil da har skåringsskjemaet «T1 · T2 · Åpen» å ringe rundt. Før tid og treff, få tidstillegg etter 6.2 og resultatliste etter 6.3/6.4. Eksport til CSV. Et stevne kan være **privat** eller **delt med medarrangører** (valgt fra listen over kallenavn og e-post). Stager som lages for stevnet er skjult for resten av klubben til dagen etter stevnedatoen.
- **Skåring:** tiden skrives i sekunder med hundredeler (45,32) eller med minutter (1:23,45). Tider under 15 s eller over 3 minutter må bekreftes. Det som er ført, men ikke lagret, huskes på enheten i 30 dager og vises øverst i stevnet. Et resultat får høyst én av «Brutt øvelse», «DQ fra øvelsen» (begge gir lengste totaltid på øvelsen + 5 s) og «DQ fra stevnet» (regnes ikke med for de andre, 15.9). To ganger DQ fra øvelsen blir DQ fra stevnet (2.5). Advarsler føres med årsak (7.2).
- **Resultater på mobil:** Resultater → «Vis på mobil (QR)» lager en QR-kode og en plakat. Alle som har koden, ser navn, klasse, tider og plassering uten å logge inn, fra og med stevnedagen til 30 dager etter. Arrangøren kan slå den av når som helst.
- **Tilbakemelding:** ? Hjelp → «Meld fra om feil» eller «Foreslå en forbedring». Feil som oppstår i appen, meldes av seg selv. Administrator leser meldingene under Admin.
- **Bibliotek:** **Klubbibliotek** (alle i klubben ser stagen), **Privat bibliotek** (bare du ser den, kan deles med klubben senere), **Banemalbibliotek** og **Slettet** (det som er slettet, kan gjenopprettes derfra). Versjonshistorikk, «Bare mine» og søk. Ved lagring (💾 Lagre ▾ → «Lagre som ny stage …») velger du hvor stagen skal ligge.
- **Autolagring:** en stage som ligger i biblioteket, lagres automatisk et par sekunder etter at du har sluttet å endre (senest hvert 10. sekund mens du jobber). Øverst står «● lagres straks», «lagrer …» eller «lagret». En ny stage må lagres med «Lagre» første gang. Åpner du en annen stage, lagres den du jobbet med, først. Uten nett lagres endringene på enheten og sendes når nettet er tilbake. Historikken får høyst én versjon per 10 minutter fra samme person, og alltid en ny når en annen person har lagret (krever [supabase/oppdatering-2026-12-autolagring.sql](supabase/oppdatering-2026-12-autolagring.sql)).
- **To på samme stage samtidig:** endringene den andre gjør, kommer inn av seg selv etter noen sekunder (appen sjekker hvert 3. sekund om stagen er lagret av noen andre, og henter den inn). «Angre» angrer bare dine egne endringer. Har noen andre lagret stagen mens du jobbet, slås endringene sammen objekt for objekt og felt for felt (js/core/stagemerge.js): A flytter en skive og B legger til en barrikade – begge blir med. Har dere endret det samme (samme objekt på samme måte, eller samme felt i briefen), spør appen om «Behold mine» eller «Bruk den andres» for akkurat det; alt annet tas med fra begge. Har dere endret det samme, venter appen med å hente inn til du lagrer, og spør da. Stevnets kopi av stagen oppdateres høyst hvert 20. sekund ved autolagring.
- **Banemaler:** 💾 Lagre ▾ → «Lagre som banemal …» lagrer banen (låste objekter som trekasse, voll og vegger) knyttet til **skyteanlegg** og **bane/banenummer**, slik at banemalbiblioteket kan filtreres på dem. Målene og operasjonsområdet (AO) kan tas med i samme valg («Ta med skivene og operasjonsområdet», på som standard); NS tas aldri med i en banemal. Den som bruker banemalen velger da med eller uten skiver (AO følger samme valg). Skivene og AO kommer inn ulåst, våpenet tilpasses øvelsestypen, og navnene nummereres om ved kollisjon. Krever tilgangen «Lage og endre banemaler» (superbruker og administrator). En ny stage kan lages rett fra en banemal i «Ny stage»-dialogen (også for stevner). Ulven 11B finnes innebygd bare så lenge ingen banemaler er lagret.
- **Import** av filer fra den gamle banebyggeren (Copilot-versjonen).

## Prøv lokalt (uten server-oppsett)

Appen er vanlige filer uten byggesteg. Den må likevel åpnes via en webserver (nettleseren tillater ikke moduler fra `file://`).

```powershell
cd Claude
py -m http.server 8000
```

Åpne <http://localhost:8000>. Uten Supabase-oppsett kjører appen i **lokal modus**: du er alene, har alle rettigheter, og alt lagres bare i denne nettleseren. Eksempelstage: <http://localhost:8000/?demo=1> (eller **?** → «Åpne eksempelstage»).

3D og Supabase-biblioteket lastes fra jsDelivr, så du trenger nett.

## Oppsett for klubben (Supabase)

Supabase er en gratis database med innlogging. Gratisnivået holder godt for en klubb.

1. Opprett et prosjekt på <https://supabase.com> (region: EU, f.eks. Frankfurt eller Stockholm).
2. **Database:** SQL Editor → New query. Lim inn hele [supabase/schema.sql](supabase/schema.sql). **Bytt ut `din.epost@example.com` nederst med din egen adresse.** Kjør.
3. **Innlogging:** Authentication → Sign In / Providers → Email:
   - «Enable Email provider»: på. «Confirm email»: på.
   - Authentication → URL Configuration: sett **Site URL** til adressen appen skal ligge på (f.eks. `https://<bruker>.github.io/nrof-banebygger/`), og legg samme adresse og `http://localhost:8000/` til under **Redirect URLs**.
4. **E-postmaler:** Authentication → Emails. I malene **Magic Link** og **Confirm signup**, sørg for at både koden og lenken står i teksten, f.eks.:

   ```html
   <h2>Innlogging til NROF Banebygger</h2>
   <p>Koden din er: <strong style="font-size:22px">{{ .Token }}</strong></p>
   <p>Eller klikk: <a href="{{ .ConfirmationURL }}">Logg inn</a></p>
   <p>Koden varer i en time. Har du ikke bedt om dette, kan du se bort fra e-posten.</p>
   ```

5. **Egen e-postavsender (nødvendig før dere inviterer mange):** Supabase sin innebygde e-post sender bare 2 e-poster i timen. Enklest er en egen Gmail-konto for klubben:
   - Slå på totrinnsbekreftelse på Gmail-kontoen, og lag et **app-passord** på <https://myaccount.google.com/apppasswords> (16 tegn).
   - Supabase → Authentication → Emails → **SMTP Settings** → «Enable custom SMTP»: Sender email = Gmail-adressen, Sender name = «Ulveklubbens banebygger», Host `smtp.gmail.com`, Port `465`, Username = Gmail-adressen, Password = app-passordet (uten mellomrom).
   - Authentication → **Rate Limits**: sett «emails per hour» til f.eks. 30–60. Gmail tåler rundt 500 e-poster i døgnet.
   - App-passordet skal bare ligge i Supabase – aldri i koden eller i git.
   - Har klubben eget domene, gir Resend eller Brevo med domeneoppsett (SPF/DKIM) best levering.
6. **Stopp ukjente kontoer (anbefalt):** Authentication → Hooks → «Before User Created» → Postgres → velg `public.hook_before_user_created`. Da kan bare inviterte adresser få konto.
7. **Koble appen:** Project Settings → API. Kopier «Project URL» og «anon public»-nøkkelen inn i [js/config.js](js/config.js). Sett gjerne `clubName`.
   - `anon`-nøkkelen er laget for å ligge i nettleseren. Tilgangen styres av databasen.
   - **Bruk aldri `service_role`-nøkkelen i appen.**
8. Åpne appen, skriv inn adressen din og logg inn med koden fra e-posten. Velg lokalavdeling. Du er administrator. Inviter resten under **⚙ Admin**.

## Brukere og tilganger

Innlogging skjer med en engangskode eller lenke på e-post. Det finnes ikke noe passord å huske (men hver bruker kan lage et i **Min konto** om de vil). Sikkerheten ligger i e-postkontoen: bare den som kan lese e-posten, kan logge inn. Bare inviterte adresser slipper inn, og en administrator kan sperre en bruker når som helst. Innloggingen huskes på enheten til man logger ut.

| Tilgang | Administrator | Superbruker | Redaktør | Leser |
|---|---|---|---|---|
| Se og skrive ut stager i klubbiblioteket | ✓ | ✓ | ✓ | ✓ |
| Lage nye stager (også i privat bibliotek) | ✓ | ✓ | ✓ | – |
| Endre egne stager | ✓ | ✓ | ✓ | – |
| Slette egne stager (kan gjenopprettes) | ✓ | ✓ | ✓ | – |
| Endre andres stager i klubbiblioteket | ✓ | – | – | – |
| Slette andres stager i klubbiblioteket (kan gjenopprettes) | ✓ | – | – | – |
| Lage og endre banemaler | ✓ | ✓ | – | – |
| Opprette stevner og føre skåring | ✓ | ✓ | ✓ | – |
| Invitere nye medlemmer (som leser eller redaktør) | ✓ | ✓ | – | – |
| Administrere brukere (roller, tilganger, lokalavdeling) | ✓ | – | – | – |

Superbruker het tidligere «banemester», og i databasen heter rollen fortsatt `banemester`. Bare navnet som vises er endret: de som hadde rollen, har den fortsatt.

Hver bryter kan overstyres per person (f.eks. en redaktør som også får lage banemaler). «Slett» legger stagen under «Slettet» i biblioteket – det kan angres (knappen het tidligere «Arkiver», som noen forvekslet med å lagre). Bare administrator kan slette stager i klubbiblioteket permanent. Reglene håndheves i databasen ([supabase/schema.sql](supabase/schema.sql)), ikke bare i appen.

- **Privat bibliotek:** bare eieren ser og endrer en privat stage – heller ikke administrator. Eieren kan dele den i klubbiblioteket eller slette den permanent. Stager i et stevne er aldri private.
- **Lokalavdeling:** ved første innlogging velger hvert medlem sin NROF-lokalavdeling (Bergen er forhåndsvalgt). Administrator kan endre lokalavdeling på hvert medlem. Administrator og superbruker ser alle medlemmer. Redaktører og lesere ser bare medlemmer i egen avdeling (f.eks. når de deler et stevne).

Samtidig redigering: hvis to lagrer samme stage, får den siste beskjed og kan lagre sin versjon som ny – ingenting overskrives i stillhet. Hver lagring tar vare på forrige versjon (Bibliotek → Historikk). Ulagret arbeid huskes i nettleseren også ved krasj.

### Stevner og hemmelige stager

- Den som oppretter stevnet, velger om det er privat eller delt, og hvem som er medarrangører. Bare oppretteren kan endre listen.
- Medarrangører kan lage, endre og slette stagene i stevnet.
- **Skårere** velges av arrangørene (Oppsett → Tilgang) og kan være hvem som helst av medlemmene, også lesere. De kan bare føre skåring og sette klasse, og slipper inn fra og med stevnedagen.
- Stager i et stevne vises for resten av klubben fra dagen etter stevnedatoen (norsk tid). Uten dato forblir de skjult.
- Administrator ser heller ikke private stevner før de er frigitt.
- Administrator kan bytte eier på stager i klubbiblioteket («Bytt eier» på kortet), f.eks. stager som er flyttet over fra den gamle banebyggeren. Private stager kan ikke få ny eier.
- Et stevne med stager slettes aldri for godt, fordi det ville ha publisert stagene. «Slett stevnet» skjuler det bare (arkiverer), og arrangørene kan hente det tilbake under «Slettede stevner».

**Oppdatering av en eksisterende database:** kjør disse én gang hver, i denne rekkefølgen, i Supabase → SQL Editor: [supabase/oppdatering-2026-12-stevner.sql](supabase/oppdatering-2026-12-stevner.sql), deretter [supabase/oppdatering-2026-12-banemaler.sql](supabase/oppdatering-2026-12-banemaler.sql) (rollen superbruker – `banemester` i databasen –, lokalavdeling, privat bibliotek, banemaler med skyteanlegg/bane; gamle stagemaler blir vanlige stager i klubbiblioteket). Deretter [supabase/oppdatering-2026-12-eier.sql](supabase/oppdatering-2026-12-eier.sql) (administrator kan bytte eier på en stage), og til slutt [supabase/oppdatering-2026-12-stevne-innstillinger.sql](supabase/oppdatering-2026-12-stevne-innstillinger.sql) (valget «samme rekkefølge på alle øvelser» lagres for alle enheter) og [supabase/oppdatering-2026-12-qr.sql](supabase/oppdatering-2026-12-qr.sql) (QR-koden på briefen: stevnestager kan åpnes av alle som har koden, fra og med stevnedagen). Så [supabase/oppdatering-2026-12-gjenoppretting.sql](supabase/oppdatering-2026-12-gjenoppretting.sql) (gjenoppretting fra sikkerhetskopi) og [supabase/oppdatering-2026-12-qr-uten-navn.sql](supabase/oppdatering-2026-12-qr-uten-navn.sql) (navnene på skytebanelederne vises ikke i QR-visningen). Deretter [supabase/oppdatering-2026-12-autolagring.sql](supabase/oppdatering-2026-12-autolagring.sql) (høyst én versjon i historikken per 10 minutter ved autolagring) og [supabase/oppdatering-2026-12-omvisning.sql](supabase/oppdatering-2026-12-omvisning.sql) (omvisningen huskes per bruker). Til slutt [supabase/oppdatering-2026-12-skaaring.sql](supabase/oppdatering-2026-12-skaaring.sql) (skårere, resultatliste på mobil, tilbakemeldinger og dato for siste sikkerhetskopi). Appen virker også før den er kjørt, men uten disse fire tingene. Ikke kjør `schema.sql` på nytt. Nye installasjoner bruker `schema.sql`, som allerede inneholder dette.

### Sikkerhetskopi og gjenoppretting

Admin → «Last ned sikkerhetskopi» lagrer alt administrator kan se i én fil. Appen minner administratoren om det når det er over et år siden sist. «Gjenopprett fra sikkerhetskopi …» sammenligner fila med det som finnes nå:

- **Mangler nå:** legges inn igjen med samme eier, dato, historikk og resultater (forhåndsvalgt).
- **Er endret siden kopien:** erstattes bare hvis du krysser av. Da lastes det først ned en kopi av slik det er nå.
- **Medlemslisten:** adresser som mangler, kan få tilgang igjen. Det sendes ingen e-post, og sperrede kontoer åpnes ikke.

Kopien kan også legges inn i et helt nytt Supabase-prosjekt: eierne finnes igjen på e-postadressen når de har logget inn der. Til da blir administratoren eier.

### Samme skytter ført på to enheter

Er det ført et resultat for samme skytter og øvelse på en annen enhet, spør appen hvilket som gjelder i stedet for å overskrive. Det gjelder også resultater som er ført uten nett og sendes senere.

### Databasen holdes våken

Gratisversjonen av Supabase settes på pause når databasen er for lite brukt i løpet av en uke. [.github/workflows/hold-databasen-vaken.yml](.github/workflows/hold-databasen-vaken.yml) gjør noen få ufarlige oppslag fire ganger i døgnet. Feiler det, sender GitHub e-post til eieren av repoet. Står databasen på pause, startes den igjen med «Resume project» på supabase.com. Betalt versjon (Pro) settes aldri på pause.

## Publisering (GitHub Pages)

Appen ligger på <https://bheggestad.github.io/nrof-banebygger/> (repo: <https://github.com/bheggestad/nrof-banebygger>).

1. Repoet inneholder bare `Claude/`-mappen (ikke `Copilot/`, og ikke reglementet – se `.gitignore`).
2. Settings → Pages → Deploy from a branch → `main` / `/ (root)`.
3. I Supabase (steg 3 over): Site URL = `https://bheggestad.github.io/nrof-banebygger/`, og Redirect URLs = samme adresse + `http://localhost:8000/`.
4. **Kjør `py tools/versjon.py` før hver commit.** Skriptet lager versjonsnummeret og lista over filene i `sw.js`. Glemmes det, får ikke brukerne endringene. `py tools/versjon.py --sjekk` kontrollerer at det er gjort.
5. Endringer publiseres ved å committe og pushe til `main`. Siden oppdateres etter et minutt eller to.

Appen lagres på enheten av en service worker (`sw.js`). En ny versjon lastes ned i bakgrunnen og kontrolleres fil for fil. Den gjelder fra neste gang appen åpnes, og den som har appen åpen, får beskjeden «En ny versjon av banebyggeren er klar». Filer fra to versjoner blandes aldri. Kan appen ikke starte, vises en beskjed med «Last inn på nytt» i stedet for en tom side. På localhost brukes ikke service workeren (legg til `?sw=1` for å prøve den).

## Import fra den gamle banebyggeren

📂 Hent ▾ → «Importer fil (json)». Gamle `stagebygger-*`-filer gjenkjennes og regnes om til meter med samme formler som den gamle 3D-visningen brukte. Ulven 11B-bakgrunnen blir til trekasse med voll. Stager laget med den gamle Ulven-malen (der vollen var et eget objekt) gjøres om automatisk når de åpnes, så voll og bakvegg følger samme hjørne. Kontroller plasseringen etterpå – de gamle symbolene var ikke målestokkriktige.

## Tidtaker (senere)

Nå føres tiden inn manuelt. Datamodellen (`match_entries.data`) har plass til rådata fra timeren (skuddtider) senere. Mulige veier:

- **Bluetooth (Web Bluetooth):** flere nyere skuddtimere har Bluetooth LE. Web Bluetooth virker i Chrome og Edge på Android, Windows, Mac og ChromeOS, men **ikke** i Safari/iPhone/iPad. Protokollene er sjelden offentlig dokumentert, så dette må avklares per timermodell (hvilke timere klubben har).
- **Import av fil:** mange timer-apper kan eksportere CSV. En import per skytter/stage er enkel å lage og virker på alle enheter.
- **Manuelt (nå):** rask inntasting på mobil/nettbrett med beregning av totaltid med en gang.

## Tester

Med webserveren i gang:

- <http://localhost:8000/tests/smoke.html> – modell, 2D↔3D-samsvar, snapping med mus i 2D og 3D, skåring, regler, utskrift, import, lagring/konflikt.
- <http://localhost:8000/tests/ui.html> – klikker gjennom hele appen (plassere, tegne, lagre, bibliotek, banemaler, utskrift, 3D, stevne, skåring, resultater).
- <http://localhost:8000/tests/stevne.html> – skåring i mobilstørrelse: tider, påbegynt skåring, DQ, advarsler, skårere, angring, resultater på mobil og tilbakemelding.
- <http://localhost:8000/tests/sql.html> – kjører databaseskjemaet i en Postgres inne i nettleseren og prøver tilgangene som administrator, redaktør, leser, skårer og uten innlogging, samt gjenoppretting, resultatliste og tilbakemeldinger. Rører ikke klubbens database.

Alle skal vise «ALT OK». Testene bruker lokal modus i nettleseren.

## Filer

```
index.html            appen
css/app.css           utseende og utskrift
js/app.js             appskall: sider, menyer, lagring, hurtigtaster
js/editor.js          verktøy, plassering, utklippstavle (felles for 2D og 3D)
js/core/              datamodell (meter), katalog, snapping, regler, skåring, stevneoppsett, Excel-lesing, import
js/view/plan2d.js     2D-skisse (SVG)
js/view/view3d.js     3D (three.js), skytterens øye
js/view/models3d.js   3D-modeller bygget fra de samme målene som 2D
js/view/scenery.js    himmel, lys, terreng og skog rundt banen i 3D
js/view/photo.js      fototeksturer (textures/) og grusflaten
textures/             bildefiler til 3D, bearbeidet fra Poly Haven (polyhaven.com, CC0 – fri bruk)
js/ui/                paneler, utskrift, bibliotek, admin, stevne, innlogging
js/data/              Supabase/lokal lagring, roller, eksempelstage
supabase/schema.sql   database, tilgangsregler, historikk
supabase/oppdatering-*.sql  oppdateringer for eksisterende databaser
tests/                automatiske tester
```
