# Sicherungen der Musik-App

Jeder Stand der App bleibt im Verlauf des Repositorys erhalten und lässt sich über seine
Commit-Kennung wieder herunterladen und einspielen.

| Datum | Version | Commit | Hinweis |
|---|---|---|---|
| 14.12.2026 | Musik-App 2.3.3, Windows-App 1.0.1 | `d78089c0f317099125672aa54e543580c4ee750b` | Stand vor dem Neubau 3.0 (Spotify-Stil) |
| 14.12.2026 | Musik-App 3.0.0, Windows-App 1.0.1 | `945318394e5518b7b4d7a16735ffc06d759588b3` | Stand vor Schritt 2 (Personalisierung) |
| 14.12.2026 | Musik-App 3.1.0, Windows-App 1.0.1 | `2a18f5828b7cd54de4d33c452c24661b23617e26` | Stand vor Schritt 3 (KI-Playlist) |
| 15.12.2026 | Musik-App 3.2.0, Windows-App 1.0.1 | `f22694c5d8268d32aafee667fb562b237cd5e610` | Stand vor 3.2.1 (KI-Playlist mit bis zu 100 Titeln) |

## Einen gesicherten Stand wieder einspielen

Im Terminal von Home Assistant (Commit-Kennung aus der Tabelle einsetzen):

```bash
cd /tmp && curl -sL https://codeload.github.com/patricstar1986/patricstar1986/tar.gz/d78089c0f317099125672aa54e543580c4ee750b -o musik.tar.gz && tar -xzf musik.tar.gz && rm -rf /config/www/musik && mkdir -p /config/www/musik && cp -r patricstar1986-*/musik-app/. /config/www/musik/ && rm -rf musik.tar.gz patricstar1986-*
```

Danach die App neu öffnen. In den Einstellungen (Zahnrad) steht ganz unten die Version.

## Die Dateien in Home Assistant direkt sichern

Zusätzlich lässt sich der gerade eingespielte Stand in Home Assistant selbst kopieren
(außerhalb von `www`, damit die Kopie nicht im Netz erreichbar ist):

```bash
cp -r /config/www/musik /config/musik-sicherung-$(date +%Y-%m-%d)
```

Zurückholen:

```bash
rm -rf /config/www/musik && cp -r /config/musik-sicherung-JJJJ-MM-TT /config/www/musik
```
