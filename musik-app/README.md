# Musik – App für Music Assistant (über Home Assistant)

Eine Web-App (PWA) für **iPhone, iPad und Windows**. Du steuerst damit den Music Assistant,
der in deinem Home Assistant eingebunden ist, und kannst die Musik auch **direkt am Handy
oder PC hören**. Sie braucht keinen App Store und keinen Mac und läuft direkt aus deinem
Home Assistant heraus.

Der Aufbau folgt dem, was man von Musik-Apps kennt: unten eine schwebende Leiste mit **Startseite / Radio / Mediathek / Suchen**,
darüber der Mini-Player, und ein Tipp darauf öffnet die große Wiedergabe-Ansicht.

## Neu in 3.2: KI-Playlist mit Claude

Beschreibe in eigenen Worten, was du hören möchtest (z. B. „Ruhige Musik zum Kochen, gerne italienisch“).
Claude schlägt über die KI-Aufgabe von Home Assistant (Anthropic-Integration, `ai_task`) passende Titel vor,
die App sucht sie bei deinen Musikdiensten in Music Assistant und zeigt die gefundenen als Liste:
abspielen, zufällig, zur Warteschlange oder als Playlist speichern. Titel, die nicht eindeutig gefunden
werden (Titel und Künstler müssen passen), stehen unter „Nicht gefunden“.

- Zu finden: am PC in der Seitenleiste („KI-Playlist“), am Handy unter „Suchen“ ganz oben und auf der
  Startseite bei den Knöpfen oben.
- Optional fließt dein Geschmack (Lieblingskünstler und -richtungen, Ausgeblendetes) als Hinweis ein.
- Anzahl: 15, 25, 40, 60 oder 100 Titel (seit 3.2.1). Home Assistant begrenzt die Länge einer Antwort von
  Claude, deshalb fragt die App mehr als 40 Titel in mehreren Teilen an (60 Titel = 2 Anfragen,
  100 Titel = 3 Anfragen). Das dauert länger und kostet entsprechend mehr.
- Lange Listen (ab 16 Titeln) startet die App in Portionen: Die ersten Titel spielen sofort, der Rest wird
  in den folgenden Sekunden an die Warteschlange angehängt. Dafür muss die App so lange geöffnet bleiben
  (bei 100 neuen Titeln etwa eine Minute).
- Jede Anfrage läuft über dein Anthropic-Konto und verbraucht dort etwas Guthaben.
- Voraussetzung: In Home Assistant ist bei der Anthropic-Integration eine „KI-Aufgabe“ eingerichtet.
  Abspielen geht auch ohne direkten Draht zu Music Assistant, „Als Playlist speichern“ nicht.

## Neu in 3.1: Für dich gemacht

- **Tageszeit-Mix** („Dein Montagabend“): wechselt je nach Tageszeit (morgens, mittags, nachmittags,
  abends, nachts) und stellt passende Musikrichtungen aus deiner Mediathek mit deinen Lieblingstiteln zusammen.
- **Künstler-Mixe** für deine meistgehörten Künstler: der Künstler selbst, ähnliche Künstler (soweit
  Music Assistant sie kennt) und Titel aus derselben Musikrichtung.
- **Stimmungen** (Entspannt, Gute Laune, Energie, Konzentration, Party, Gefühlvoll, Nachdenklich) und
  **Mixe deiner Musikrichtungen**. Music Assistant kennt keine Stimmungen; sie werden über passende
  Musikrichtungen angenähert.
- Jeder Mix lässt sich abspielen, zufällig abspielen, neu mischen und **als Playlist speichern**.
- **Dein Geschmack** (Profil): deine Musikrichtungen und Lieblingskünstler aus dem Hörverlauf.
  Richtungen mit ♥ kommen in den Mixen bevorzugt vor, weitere lassen sich hinzufügen; Künstler und
  Richtungen lassen sich ausblenden. Diese Vorlieben werden nur auf dem jeweiligen Gerät gespeichert.
- **Dein Rückblick:** Top-Künstler, Top-Titel, Top-Alben und Musikrichtungen; die Top-Titel lassen sich
  als Playlist speichern. Music Assistant zählt nur, *wie oft* etwas gespielt wurde, nicht *wann* –
  der Rückblick gilt daher für die gesamte Zeit, nicht nur für ein Jahr.
- **Gemeinsam hören:** QR-Code und Link für Gäste über das Party-Plugin von Music Assistant. Gäste können
  ohne Konto Titel wünschen (je nach Einstellung des Plugins auch nach vorne holen oder überspringen).
  Dafür in Music Assistant unter Einstellungen → Plugins das Plugin „Party“ hinzufügen und
  „Enable Guest Access via QR Code“ einschalten (Menünamen können je nach Version abweichen).
  Ohne externe Adresse oder Fernzugriff in Music Assistant funktioniert der Link nur im eigenen WLAN.

Zu finden auf der Startseite ganz oben („Für dich gemacht“, „Stimmungen“, „Deine Musikrichtungen“ und
die Knöpfe Rückblick / Geschmack / Gemeinsam hören), am PC zusätzlich in der Seitenleiste.
Alles davon braucht den direkten Draht zu Music Assistant (siehe unten).

## Neu in 3.0: Design im Spotify-Stil

Dunkles Design mit grünem Akzent. Am PC: Seitenleiste mit deiner Bibliothek, Inhalt als
abgerundete Fläche, Wiedergabeleiste unten mit Fortschrittsbalken. Am Handy: kompakte Kacheln
oben auf der Startseite, Mini-Player über der Leiste unten.

**Die Sicherungen der vorherigen Stände (2.3.3, 3.0.0 und 3.1.0)** und wie du zurückkommst, stehen in
[`SICHERUNGEN.md`](SICHERUNGEN.md).

## Funktionen

- **Startseite, Radio, Mediathek, Suchen** wie bisher, im neuen Design.
- **Titellisten** für Alben, Playlists und Künstler (beliebte Titel und Alben). Ein Tipp auf einen
  Titel spielt das Album bzw. die Playlist ab dieser Stelle.
- **Mehrfachauswahl:** In Alben und Playlists über das Auswahl-Symbol mehrere Titel markieren und dann
  abspielen, als Nächstes einreihen, zur Warteschlange oder zu einer Playlist hinzufügen.
- **Playlists:** neue Playlist anlegen (am PC mit ＋ in der Seitenleiste, am Handy in der Mediathek),
  Titel hinzufügen (⋮ → „Zur Playlist hinzufügen“ oder per Mehrfachauswahl), Titel entfernen
  (auch mehrere auf einmal) und eigene Playlists löschen. Die Playlists in der Seitenleiste lassen sich
  sortieren (alphabetisch, zuletzt gespielt, zuletzt hinzugefügt).
- **Warteschlange:** Titel nach oben/unten schieben oder direkt als Nächstes, einzeln oder mehrere auf
  einmal entfernen, Titel anspringen, Zufall, Autoplay, Crossfade, Leeren.
- **Songtexte**, wenn möglich mitlaufend: in der Wiedergabe-Ansicht über das Songtext-Symbol. Ein Tipp
  auf eine Zeile springt an diese Stelle. Voraussetzung: In Music Assistant ist ein Songtext-Anbieter
  (LRCLIB für mitlaufende Texte oder Genius) eingeschaltet.
- **Crossfade** (Übergänge zwischen Titeln) je Gerät, in der Warteschlange oder im ⋮-Menü.
- **Audioqualität** für „Dieses Gerät“: normal (komprimiert) oder verlustfrei (FLAC/PCM), in den
  Einstellungen. Welche Qualität dein Musikdienst überhaupt liefert, bestimmt Music Assistant.
- **Podcasts und Hörbücher:** Fortschritt („Weiterhören“ auf der Startseite), Wiedergabegeschwindigkeit
  (0,75× bis 2×, Knopf in der Wiedergabe-Ansicht) und bei Hörbüchern die Kapitel zum Anspringen.
- **Geräte:** „Dieses Gerät“ ist beim Start automatisch gewählt; andere Lautsprecher, Gruppieren,
  Wiedergabe mitnehmen wie bisher.
- **Teilen** von Titeln (Name und Interpret) über das Teilen-Menü des Geräts.

Fast alles Neue braucht den **direkten Draht zu Music Assistant** (Admin-Konto, App aus Home Assistant
geöffnet), siehe unten. Ohne ihn läuft die App mit den Grundfunktionen wie bisher.

**Nicht möglich** (Web-App bzw. Music Assistant bieten es nicht): Offline-Downloads, CarPlay und
Android Auto, Reihenfolge der Titel innerhalb einer Playlist ändern, Songinfos wie Songwriter und Samples.

## Installation (ca. 5 Minuten)

### 1. Dateien nach Home Assistant kopieren

Kopiere den **Inhalt** dieses Ordners `musik-app/` (mit den Unterordnern `icons` und `vendor`)
nach `/config/www/musik/` in Home Assistant. Dafür eignen sich z. B. die Apps (früher
„Add-ons“) **Samba share**, **File editor** oder **Studio Code Server**.

Danach sollte es so aussehen:

```
/config/www/musik/index.html
/config/www/musik/app.js
/config/www/musik/ha.js
/config/www/musik/local.js
/config/www/musik/ingress.js
/config/www/musik/ma.js
/config/www/musik/style.css
/config/www/musik/sw.js
/config/www/musik/manifest.webmanifest
/config/www/musik/icons/…
/config/www/musik/vendor/sendspin.js
```

> Falls es den Ordner `/config/www` vorher **noch nicht gab**, musst du Home Assistant einmal
> **neu starten**. Erst danach liefert Home Assistant den Ordner unter `/local/` aus.

### 2. Öffnen und anmelden

Öffne im Browser:

```
http://<adresse-von-home-assistant>:8123/local/musik/index.html
```

Ein Beispiel ist `http://homeassistant.local:8123/local/musik/index.html`. Statt
`homeassistant.local` geht auch die IP-Adresse deines Home Assistant.

Tippe auf **„Mit Home Assistant anmelden“**. Es erscheint die normale Anmeldeseite von
Home Assistant. Danach bist du in der App.

### 3. Als App auf den Startbildschirm legen

- **iPhone/iPad:** In **Safari** öffnen, auf **Teilen** tippen und dann **„Zum Home-Bildschirm“**
  wählen. Danach startet die App ohne Adressleiste.
- **Windows:** In **Edge** oder **Chrome** öffnen und im Menü (⋯) die App installieren:
  - Edge: „Apps“ → „Diese Website als App installieren“
  - Chrome: „Streamen, speichern und teilen“ → „Seite als App installieren“ bzw. „Verknüpfung erstellen…“
    mit dem Häkchen bei „Als Fenster öffnen“

  Wie diese Menüpunkte genau heißen, hängt von der Browser-Version ab. Über eine reine
  `http://`-Adresse bieten manche Versionen nur „Verknüpfung erstellen“ an. Das funktioniert
  genauso, nur ohne Offline-Zwischenspeicher.

## Musik direkt am Handy oder PC hören („Dieses Gerät“)

**Das ist der Standard:** Beim Start meldet die App das Gerät, auf dem sie läuft, bei Music
Assistant als Lautsprecher an und wählt es als Wiedergabegerät. Du suchst Musik aus, und sie
spielt auf dem Gerät, das du in der Hand hast.

- Beim **ersten Mal** dauert es etwa 20 Sekunden, bis Music Assistant das neue Gerät an
  Home Assistant weitergegeben hat. So lange ist noch ein anderer Lautsprecher gewählt.
- Einen anderen Lautsprecher wählst du über das Geräte-Feld oben rechts. Beim nächsten Start
  ist wieder dieses Gerät gewählt.
- Mit **„Aus“** in der Geräteliste schaltest du das ab, auch für künftige Starts. Wieder
  einschalten: „Dieses Gerät“ antippen oder in den Einstellungen (Zahnrad) den Haken bei
  „Beim Start immer dieses Gerät als Wiedergabegerät wählen“ setzen.
- Klappt die Verbindung nicht (z. B. ohne Admin-Konto über `https`), bleibt einfach ein
  anderer Lautsprecher gewählt. Den Grund zeigt die Geräteliste unter „Dieses Gerät“.

**So funktioniert es:** Music Assistant kann Geräte über das Protokoll „Sendspin“ als
Lautsprecher einbinden (geprüft mit Version 2.10.9). Die App nutzt dafür dieselbe Bibliothek wie die
Oberfläche von Music Assistant (`sendspin-js` 5.0.0, liegt im Ordner `vendor/`). Das Handy
erscheint danach in Music Assistant und Home Assistant als neuer Player mit dem Namen
z. B. „iPhone (Musik-App)“. Den Namen kannst du in den Einstellungen (Zahnrad) ändern. Das ist
nötig, wenn zwei gleichartige Geräte die App nutzen, denn die App erkennt ihr Gerät am Namen.

**Zwei Verbindungswege, die App probiert sie der Reihe nach:**

| Weg | Wann | Voraussetzung |
|---|---|---|
| direkt zu Music Assistant (Port 8927) | App über `http://` im Heimnetz geöffnet | Handy und Music Assistant im selben Netz |
| über Home Assistant (Ingress) | sonst, auch über `https://` und von unterwegs | Anmeldung mit einem **Admin-Konto** von Home Assistant |

**Was du wissen solltest:**

- **Der erste Ton braucht einen Tipp.** Browser erlauben Ton erst nach einer Berührung. Wenn es
  nach dem Öffnen der App stumm bleibt, einmal auf Wiedergabe tippen.
- **Gesperrter Bildschirm (iPhone):** Ob die Musik bei gesperrtem Bildschirm oder im Hintergrund
  zuverlässig weiterläuft, ist nicht gesichert. Das hängt von iOS ab und konnte hier nicht auf
  einem echten iPhone getestet werden. Wenn sie aussetzt, die App wieder nach vorne holen.
- **Datenmenge:** In Safari über `http://` überträgt Music Assistant unkomprimierten Ton
  (etwa 1,4 Mbit/s bei CD-Qualität). Im WLAN ist das unproblematisch.
- **Erscheint „Dieses Gerät“ nicht in Home Assistant?** Dann in Music Assistant unter
  *Einstellungen → Player* nachsehen, ob das Gerät dort auftaucht und aktiviert ist.

## Direkter Draht zu Music Assistant (Empfehlungen, Stöbern, volle Warteschlange)

Home Assistant gibt von Music Assistant nur die Mediathek und die Suche weiter. Empfehlungen,
Musikrichtungen und die vollständige Warteschlange holt die App deshalb direkt bei Music Assistant
ab, über denselben Weg wie „Dieses Gerät“ (Home-Assistant-Ingress).

**Voraussetzungen:** Die App ist aus Home Assistant geöffnet (`/local/musik/`, lokal oder über
Nabu Casa) und du bist mit einem **Admin-Konto** angemeldet. Ob die Verbindung steht, zeigen die
Einstellungen (Zahnrad) unter „Empfehlungen und volle Warteschlange“.

Ohne diese Verbindung läuft die App wie bisher mit den Reihen aus Home Assistant. Stöbern nach
Musikrichtung funktioniert dann trotzdem, zeigt aber nur die Treffer der Musikdienste.

Als Nebeneffekt laden über `https` (Nabu Casa) dann auch die Cover, die Music Assistant nur mit
einer Heimnetz-Adresse liefert.

**Was es nicht gibt:** Welche Empfehlungen erscheinen, bestimmt Music Assistant. Für Apple Music
sind das nach dem Quellcode von Version 2.10.9 die persönlichen Sender und Mixe, keine
Neuerscheinungen. Eine echte Liste „wer hat gerade ein neues Album“ bietet Music Assistant nicht an.
„Neueste Alben“ zeigt deshalb nur Alben aus deiner Mediathek, sortiert nach Erscheinungsjahr.

## Warteschlange und Gruppieren

- **Autoplay:** Das ∞-Symbol schaltet für das gewählte Gerät ein, dass nach dem letzten Titel passende
  Musik weiterläuft. Welche Titel das sind, bestimmt Music Assistant zusammen mit deinem Musikdienst.
  Die Einstellung gilt je Gerät und bleibt in Music Assistant gespeichert.

- **Warteschlange:** Mit dem direkten Draht siehst du die ganze Liste ab dem aktuellen Titel, kannst
  Titel anspringen und entfernen. Ohne ihn gibt Home Assistant nur den aktuellen und den nächsten
  Titel weiter.
- **Gruppieren:** In der Geräteliste steht hinter jedem passenden Lautsprecher ein **＋**. Damit
  spielt er dasselbe wie das gerade gewählte Gerät. Ein Tipp auf das Häkchen löst ihn wieder.
  Welche Lautsprecher sich miteinander gruppieren lassen, bestimmt Music Assistant.
- **Wiedergabe mitnehmen:** Wenn du ein anderes Gerät wählst, während noch Musik läuft, bietet
  die App unten „Hierher holen“ an.

## Von unterwegs

Wenn dein Home Assistant von außen erreichbar ist (z. B. über Home Assistant Cloud /
Nabu Casa), nutze dieselbe Adresse wie für Home Assistant, z. B.
`https://xxxx.ui.nabu.casa/local/musik/index.html`. Melde dich dort einmal an.

Einschränkung: Der Music Assistant liefert manche Cover als Adresse im Heimnetz
(`http://…:8095/imageproxy/…`). Unterwegs oder über `https` laden diese Bilder nicht,
die App zeigt dann einen Platzhalter. Steuerung, Bibliothek und Suche funktionieren trotzdem.
Das Cover in der Wiedergabe-Ansicht kommt über Home Assistant und funktioniert auch unterwegs.

## Anmeldung mit Token (Alternative)

Falls die Anmeldung über die Anmeldeseite nicht klappt, gibt es eine Alternative. Das kann
z. B. in der Startbildschirm-App auf dem iPhone passieren.

1. Home Assistant → dein Profil (unten links) → **Sicherheit** → **Langlebige Zugriffstoken** →
   **Token erstellen**
2. In der App „Stattdessen mit Token anmelden“ aufklappen, Adresse und Token eintragen.

Das Token wird nur im Browser bzw. in der App auf dem Gerät gespeichert. Über
**Einstellungen → Abmelden** wird es dort gelöscht. In Home Assistant kannst du es jederzeit
widerrufen.

## Häufige Probleme

| Problem | Lösung |
|---|---|
| Seite nicht gefunden (404) | Liegen die Dateien in `/config/www/musik/`? Gab es `www` vorher nicht, Home Assistant neu starten. |
| „Kein Music-Assistant-Player gefunden“ | Läuft der Music Assistant und ist die Integration unter *Einstellungen → Geräte & Dienste* geladen? |
| Startseite/Mediathek: „Integration wurde nicht gefunden“ | Die automatische Erkennung hat nicht geklappt (möglich z. B. bei Benutzern ohne Admin-Rechte). Dann die ID unter *Einstellungen (Zahnrad)* eintragen. Du findest sie in Home Assistant unter *Einstellungen → Geräte & Dienste → Music Assistant*, in der Browser-Adresse hinter `config_entry=`. |
| „Dieses Gerät“: Verbindung fehlgeschlagen | Die Meldung unter dem Eintrag nennt den Grund. Im Heimnetz die App über `http://` öffnen oder mit einem Admin-Konto anmelden. Hat Music Assistant eine andere Adresse als Home Assistant, diese in den Einstellungen eintragen. |
| „Dieses Gerät“ ist verbunden, aber stumm | Einmal auf Wiedergabe tippen. Lautstärke des Geräts und den Stumm-Schalter am iPhone prüfen. |
| Anmeldung in der Startbildschirm-App auf dem iPhone hängt | Mit Token anmelden (siehe oben). |
| Hinweis „https / http“ auf der Anmeldeseite | Die App wurde über `https` geöffnet, Home Assistant läuft aber über `http`. Die App über dieselbe Adresse wie Home Assistant öffnen. |
| Nach einem Update sieht die App aus wie vorher | Die App ganz schließen (App-Umschalter, nach oben wischen) und neu öffnen. Im Browser die Seite neu laden. |

## Sicherheit

- Alles in `/config/www` ist **ohne Anmeldung** abrufbar. Die App-Dateien enthalten aber
  keine Zugangsdaten. Die gibt es erst nach der Anmeldung, und sie bleiben auf deinem Gerät.
- Die App kann nur, was dein Home-Assistant-Benutzer darf.
- „Dieses Gerät“ verbindet sich ohne Kopplung mit Music Assistant (Gastzugang von Sendspin).
  Die Verbindung ist verschlüsselt, aber nicht gegen einen Angreifer im eigenen Netz
  abgesichert, der sich aktiv dazwischenschaltet. Für Musik im Heimnetz ist das üblich.

## Was (noch) nicht drin ist

- Warteschlange umsortieren per Ziehen
- Neuerscheinungen der Musikdienste (bietet Music Assistant nicht an)
- Favoriten setzen
- Eine „echte“ App aus dem App Store bzw. Microsoft Store

## Updates

Neue Dateien einfach wieder nach `/config/www/musik/` kopieren und die App neu öffnen.

## Entwicklung und Tests

Die Tests laufen mit einem nachgebauten Home Assistant im Browser (Playwright):

```bash
cd tests/musik-app
npm install
node test.mjs            # automatische Tests
node mock-ha.mjs         # Test-Server zum Ausprobieren: http://localhost:8123/local/musik/index.html
```

Die Schnittstelle von Music Assistant (Empfehlungen, Musikrichtungen, Warteschlange, Hörverlauf, Party-Plugin) ist im
Test-Server nach dem Quellcode von Music Assistant 2.10.9 nachgebaut. Gegen einen echten
Music-Assistant-Server wurde dieser Teil nicht getestet.

In den automatischen Tests ersetzt eine Attrappe die Sendspin-Bibliothek. Die echte Bibliothek
wurde getrennt gegen einen echten Sendspin-Server geprüft (`aiosendspin` 10.2.1, dieselbe
Version wie in Music Assistant 2.10.9): Anmeldung, Verschlüsselung und Freischaltung als
Abspielgerät. Fremdsoftware und Lizenzen: siehe `vendor/LIZENZEN.md`.
