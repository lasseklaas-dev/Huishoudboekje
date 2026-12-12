# Huishoudboekje

Offline app voor de financiën van twee personen: inkomen, hypotheek, leningen, sparen,
vaste lasten, dagelijkse uitgaven, boodschappen, taken en scenario's.

## Op GitHub Pages zetten

1. Maak op github.com een nieuwe repository, bijvoorbeeld `huishoudboekje`.
2. Kies **Add file → Upload files**, sleep alle bestanden uit deze map erin en kies **Commit changes**.
3. Ga naar **Settings → Pages**. Kies bij *Source* **Deploy from a branch**, branch `main`, map `/ (root)`, en **Save**.
4. Na een paar minuten staat de app op `https://<gebruikersnaam>.github.io/huishoudboekje/`.

Met een gratis GitHub-account moet de repository openbaar zijn. Dat geldt alleen voor de code.
Zet nooit een back-upbestand in de repository.

## Op je telefoon

Open het adres en kies *Zet op beginscherm* (iPhone, Safari) of *App installeren* (Android, Chrome).
Open de app één keer met internet; daarna werkt hij ook zonder.
Vul je gegevens in vanuit het icoon op het beginscherm: op een iPhone heeft dat een eigen opslag, los van Safari.

## Je gegevens

- Ze staan alleen in de browser van het apparaat, niet op GitHub. Ze zijn niet versleuteld en de app heeft geen wachtwoord.
- Browsergegevens wissen verwijdert ook je huishoudboekje. Maak daarom back-ups (Instellingen).
- Twee telefoons synchroniseren niet vanzelf: stuur een back-up door en kies *Samenvoegen*.

## Wat de berekeningen aannemen

- Rente per maand is de jaarrente gedeeld door 12. Je bank kan enkele euro's afwijken.
- Het belastingvoordeel is een schatting: (aftrekbare rente − eigenwoningforfait) × aftrektarief.
  Ingebouwd: 37,56% voor 2026 en 38,16% voor 2027. Het tarief voor 2027 was bij het maken nog niet
  definitief. Je kunt tarief en forfait zelf aanpassen.
- Latere jaren gebruiken het tarief van 2027.

## Scenario's

*Wat doe ik met mijn geld?* vergelijkt extra aflossen, sparen, beleggen, lijfrente en een eigen verdeling.
Wat je door aflossen minder betaalt, gaat in de berekening weer dezelfde kant op.

- Box 3: verwachte cijfers 2027 (heffingsvrij € 60.280 per persoon, forfait 1,28% spaargeld en 6,38% beleggingen, tarief 36%).
  De Eerste Kamer moest hier bij het maken nog over stemmen. Pas ze aan onder *Aannames*.
- Niet meegerekend: boeterente, jaarruimte, beleggingskosten (trek die van je rendement af), inflatie,
  schulden in box 3, de tegenbewijsregeling en veranderingen in toeslagen.
- De stappen bovenaan zijn vaste rekenregels, geen financieel advies.

## Aanpassen

Alles is gewone HTML, CSS en JavaScript, zonder bouwstap. Lettertypes Bitter en Source Sans 3
vallen onder de SIL Open Font License (zie de OFL-bestanden).
