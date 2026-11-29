# Changelog – Makler-Prozess

## 2.7.0 – 2026-11-29
Neues Übergabeprotokoll nach der Büro-Vorlage und neuer PDF-Aufbau: keine überlappenden Buchstaben mehr, saubere Seitenumbrüche.

- **Neuer PDF-Aufbau** (PC, Tablet, Web identisch): echter Text statt Bild, keine überlappenden Buchstaben; Mängel, Tabellen und Unterschriften werden nicht mehr durch Seitenumbrüche zerschnitten (Tabellenkopf wiederholt sich); Fußzeile „Seite x von y“; Fotos klein beim Mangel plus Fotoanhang. Gilt auch für alte Protokolle beim erneuten Drucken.
- **Neues Protokollformat** (nur für neue Protokolle; alte bleiben unverändert): Kopf mit Uhrzeit, Anwesenden und bei Auszug neuer Anschrift des Mieters (wird ins Fallfeld „Neue Anschrift Mieter“ übernommen).
- **Räume:** nur noch Mängel erfassen – nummeriert 1, 2, 3 mit Text und Fotos, ohne Bauteil-Auswahl; „Raum geprüft – keine Mängel“; optionale Raumfotos; Bemerkungen/Vereinbarungen; Zimmerschlüssel Ja/Nein/entfällt mit Anzahl und Bezeichnung (am Objekt vorbelegbar).
- **Zähler:** „nicht vorhanden“ und „+ Zähler“.
- **Schlüssel:** Ja/Nein, Anzahl per −/+ oder Eingabe, Bemerkung, Zimmerschlüssel, Gesamtzahl, „+ Schlüssel“; fehlende Schlüssel mit Nachreichungsdatum legen eine Wiedervorlage im Fall an.
- **Abschluss:** Allgemeiner Zustand automatisch (überschreibbar), letzte Renovierung (wird ans Objekt zurückgeschrieben), „Fotos angefertigt“ automatisch, Anlagen, sonstige Bemerkungen; Hinweistext aus der Büro-Vorlage. Kein Energieausweis im Protokoll.
- **Unterschriften:** Vermieter, je Mieter eine, Makler, plus „+ Unterschrift“ für weitere Personen.
- **Mischbetrieb:** Geräte mit 2.6 zeigen und drucken neue Protokolle lesbar (Mängel über Anmerkungen), sollen sie aber nicht unterschreiben – Warnhinweis in der Erfassung. Tablet braucht die neue APK.
- **Behoben:** Kalender-Wochenansicht auf schmalen Tablets im Hochformat breiter als der Bildschirm.
- **Doku:** Hilfe-Themen „Protokoll“ und „Erfassung“ sowie Anleitung mit neuen Bildern.
- Tests: neuer E2E-Test proto2.e2e.js (87 Prüfungen, u. a. Überlappungsprüfung im PDF, Seitenumbrüche, Grenzfälle, Mischbetrieb mit 2.6.0); bestehende Tests angepasst; Layout-Prüfung um die neuen Erfassungsseiten erweitert

## 2.6.0 – 2026-11-06
Fälle und Objekte archivieren, zurückholen und endgültig löschen – mit Aufbewahrungsfrist.

- **Archivieren** (nur Admins, am PC/Laptop): im Fall bzw. Objekt oben rechts. Archivierte Fälle verschwinden aus Fällen, Phasen-Ansicht, Start, Kalender und Auswertungen; Daten bleiben vollständig erhalten und nur lesbar. Jederzeit möglich, aber gesperrt, solange Termine/Wiedervorlagen offen sind oder eine Zeit läuft. Objekt optional mit archivieren, wenn kein aktiver Fall mehr daran hängt.
- **Archiv-Ansicht:** Filter „Aktiv / Archiv (n)“ in Fällen und Objekten, Kennzeichnung „archiviert“, Hinweis mit Datum, Person und „Löschen erlaubt ab …“; „Zurückholen“.
- **Endgültig löschen** (nur Admins, nur aus dem Archiv): entfernt den Fall mit Zeiten, Terminen, Protokollen und Dokumenten auf allen Geräten; Bestätigung durch Eintippen der Nummer; vor Fristende nur mit Begründung. Objekte löschbar, wenn keine Fälle mehr daran hängen. Dokumente, die noch anderswo verwendet werden, bleiben erhalten.
- **Aufbewahrung:** Einstellungen → Daten → „Archiv & Aufbewahrung“ mit Frist 6 / 10 Jahre / eigene (Standard 10, Beginn Ende des Abschlussjahres), Liste „Löschen fällig“, Löschprotokoll nur mit Nummer, Datum, Person, Begründung.
- **Auswertungen:** Schalter „inkl. Archiv“, standardmäßig aus.
- **Tablet:** blendet Archiviertes komplett aus (neue APK nötig). Geräte mit 2.5.x gleichen weiter ab und zeigen Archiviertes normal an; nachgereichte Einträge zu gelöschten Fällen werden automatisch aufgeräumt.
- **Doku:** Hilfe-Thema und Anleitungskapitel „Archivieren & Löschen“.
- Tests: neuer E2E-Test archive.e2e.js (50 Prüfungen, inkl. Mischbetrieb PC 2.6.0 ⇄ Gerät 2.5.1 und Tablet-Ausblendung); Layout-Prüfung um Archiv-Ansichten erweitert

## 2.5.1 – 2026-11-06
Ordner-Modus für die Büro-NAS: Netzlaufwerk am PC/Laptop, unterwegs weiterarbeiten, im Büronetz automatisch abgleichen.

- **Kein Einfrieren bei nicht erreichbarem Netzlaufwerk:** Ordnerzugriffe laufen nicht-blockierend mit Zeitgrenze (8 Sek.); nach einem Ausfall wird der Ordner 30 Sek. nicht angefasst, damit hängende SMB-Zugriffe das Speichern nicht bremsen
- **Schnellere Wiederaufnahme:** bei „Ordner nicht erreichbar“ prüft die App alle 45 Sek. leise, ob das Laufwerk wieder da ist
- **Sicherer:** fehlt der Ordner selbst (Laufwerk getrennt, Ordner verschoben), legt die App ihn nicht mehr neu an, sondern meldet „Ordner nicht erreichbar“
- **Hinweise im Assistenten und in den Einstellungen** auf die Büro-NAS (Netzlaufwerk bzw. `\\NAS\Freigabe`)
- **Doku:** Einrichtung_Cloud.html Abschnitt 2b (Netzlaufwerk, FolderSync mit SMB nur im Büro-WLAN, Windows-Offlinedateien aus), Einrichtung_Tablet.html und Hilfe ergänzt
- Tests: folder.e2e.js um das Szenario „Laptop unterwegs, Netzlaufwerk hängt“ erweitert (45 Prüfungen)

## 2.5.0 – 2026-11-05
Gemeinsamer Ordner als dritter Cloud-Weg – ohne App-Registrierung und ohne Anmeldung in der App; Abgleich über den OneDrive-Ordner am PC und FolderSync bzw. Autosync am Tablet.

- **Neu – Ordner-Modus „Gemeinsamer Ordner“** als dritter Sync-Weg neben Nextcloud und OneDrive/SharePoint – ohne App-Registrierung und ohne Anmeldung in der App. Am PC wird der OneDrive-Ordner automatisch vorgeschlagen (…\OneDrive\MaklerProzess), auf dem Tablet gleicht FolderSync oder „Autosync for OneDrive“ den Ordner ab
- **Ablauf:** am PC „Cloud-Sync einrichten → Gemeinsamer Ordner“, danach am Tablet „Bestehendem Büro beitreten → Gemeinsamer Ordner → Ordner wählen“
- **Android-App:** neue native Erweiterung FolderAccess (Speicherzugriffs-Framework); die App erhält nur auf den gewählten Ordner dauerhaften Zugriff. Abgleich zusätzlich beim Zurückkehren in die App
- **Windows:** atomisches Schreiben (Zwischendatei + Umbenennen, mit Wiederholung bei kurz gesperrten Dateien), Ordner-Beobachtung lädt neue Dateien sofort, Schutz gegen Pfade außerhalb des Ordners
- **Robust bei verzögerter oder halber Übertragung:** unvollständige Pakete werden nie übersprungen, sondern beim nächsten Abgleich erneut gelesen; Beitritt wartet auf vollständige Büro-Datei/Snapshot; jedes Gerät legt beschädigte oder fehlende eigene Pakete selbst neu ab; Warnung, wenn ein Paket über 24 Std. fehlt
- **Statusanzeige:** „An Ordner übergeben“, „Ordner nicht erreichbar“ (lokal weiterarbeiten), „Ordner-Zugriff nötig“; Einstellungen mit „Ordner öffnen“ und „Ordner neu wählen“ (Ordner mit anderem Büro wird abgelehnt)
- **Browser-App:** Ordner-Modus nicht verfügbar (Hinweis im Assistenten)
- **Doku:** Einrichtung_Cloud.html Abschnitt 2a (PC, FolderSync, Autosync, Verzögerungen), Einrichtung_Tablet.html Abschnitt 3a, Hilfe und Anleitung ergänzt
- Tests: neue E2E-Tests folder.e2e.js (40 Prüfungen, simulierter OneDrive-Abgleich mit Verzögerung, halben Dateien, Zeitsprung, Ausfall) und folder-apk.e2e.js (22 Prüfungen, Android-Weg)

## 2.4.0 – 2026-11-02
Übergabeprotokoll erweitert: Zimmertürschlüssel, Anmerkungen/weitere Mängel, Sonstiges, Anleitungen, „+“-Menü je Raum; Platz für Android-Tasten.

- **Freiraum unten** für die Android-Navigationstasten in Erfassung, Dialogen, Navigation und Seiten (Android-App und Browser-App); je Gerät zusätzlich „Abstand unten“ (Automatisch, +16, +32, +48) unter Gerät
- **Fotos je Prüfpunkt:** eigene Zeile, Vorschaubilder umbrechend, „+ Foto“ bleibt immer erreichbar, Zähler „n Fotos“ – beliebig viele Fotos
- **Zimmertürschlüssel** als Haken in jedem Raum (Standard aus), im Ausdruck beim Raum
- **„+“-Menü je Raum** (Erfassung und Fallansicht): Anmerkung / weiterer Mangel · Sonstiges · Anleitung – vorbereitet für weitere Funktionen
- **Anmerkungen / weitere Mängel** je Raum mit Typ, Text und Fotos; Mängel zählen in der Mängelübersicht und werden beim nächsten Protokoll zur Prüfung angeboten (übernehmen/behoben)
- **Sonstiges:** neues Feld oberhalb von „Vereinbarte Nacharbeiten“ (Vorlage und offene Protokolle automatisch ergänzt); jederzeit als Popup über „+“ im Raum oder „+ Sonstiges“ in der Kopfzeile, neue Zeilen mit Raumbezug „[Küche] …“
- **Anleitungen:** Block unter Unterlagen, Einträge per „+ Anleitung“ oder aus dem Raum (Raum vorbelegt) mit Bezeichnung, Raum, übergeben (Papier/digital/nicht übergeben) und Foto; im Ausdruck als Liste, Fotos in der Anlage; Chip im Protokollverlauf
- Tests: neuer E2E-Test (32 Prüfungen), alle bisherigen Tests und Layoutprüfung (mit und ohne Zeiterfassung) grün

## 2.3.0 – 2026-10-30
Zeiterfassung büroweit abschaltbar; Räume je Objekt umbenennbar.

- Einstellungen → neuer Reiter **Funktionen** (nur Admin): **Zeiterfassung Ein/Aus**, gilt für das ganze Büro und wird per Cloud-Sync auf alle Geräte verteilt
- Beim Ausschalten werden laufende Aktionen nach Rückfrage gestoppt (mit Vermerk); bisherige Buchungen bleiben gespeichert und sind beim Wiedereinschalten sofort wieder da
- Bei „Aus“ ausgeblendet: Laufend, Zeiterfassung, Leiste mit laufenden Aktionen, Fall-Reiter Aktivitäten und „Nachtragen“, „Aktion starten“ am Objekt, „Starten“ bei Terminen, „Zeit starten“ im Protokoll, Zeit-Auswertungen, Reiter Aktionen, Zeitspalten, Windows-Taskleisten-Zeit/Infobereich
- Startseite ohne Zeiterfassung: Kennzahl **Offene Übergabeprotokolle** und Liste **Letzte Übergaben**
- **Stunden manuell** je Fall (Leistung, Stunden, Satz aus dem Leistungskatalog) für die Abrechnungsarten Stunden und Courtage + Zusatzleistungen; bei eingeschalteter Zeiterfassung zusätzlich zu den gebuchten Zeiten
- **Räume umbenennen**: am Objekt (Übergabe-Stammdaten, wird in noch nicht unterschriebene Protokolle übernommen) und im Protokoll (Stift am Raum bzw. „Umbenennen“ in der Erfassung); nach der Unterschrift wird die Umbenennung erkannt und kann ins Objekt übernommen werden
- Tests: neuer E2E-Test Zeiterfassung aus/ein inkl. Abgleich auf zweites Gerät und Räume umbenennen (32 Prüfungen), bisherige Tests unverändert grün

## 2.2.0 – 2026-10-21
Übergabe-Stammdaten am Objekt, vorbelegte Protokolle, Protokollverlauf; Darstellung für jedes Gerät; Windows-Taskleiste.

- **Objekt → Reiter „Übergabe“:** Räume, Zähler (Art, Nummer, Lage, letzter Stand), Schlüssel (Anzahl) und Einbauküche/Geräte anlegen, ändern, löschen, sortieren
- Bestehende Objekte: Stammdaten einmalig aus dem jüngsten Protokoll übernommen (sonst aus der Vorlage); gleiche Kennungen auf allen Geräten, daher keine Dubletten im Cloud-Abgleich
- **Neues Protokoll** vorbelegt aus dem Objekt; **Basis** wählbar (letztes, früheres oder leer); Übernahme per Mehrfachauswahl: Mängel mit/ohne Fotos, Zählernummern, Zählerstände als Vorwert, Schlüsselanzahl, Abschlussanmerkungen; „Als Basis“ direkt aus dem Verlauf
- **Mängelprüfung** beim Anlegen: je Mangel „übernehmen“ oder „behoben“; Kennzeichnung im Protokoll und im Ausdruck („seit UP-…“, „Seit dem vorherigen Protokoll behoben“); geerbte Fotos werden beim Entfernen nicht gelöscht
- **Nach der Unterschrift:** Abweichungen zu den Stammdaten (Zählernummer, Zählerstand, Schlüssel, Räume) anzeigen und per Haken ins Objekt übernehmen
- **Protokollverlauf** als Zeitleiste mit Kurzübersicht (Status, Mieter, Mängel, behoben, Fotos, Zähler, Schlüssel, Nacharbeiten), Details mit Mangelfotos und Verbrauch seit dem vorherigen Protokoll; Hinweisleiste „Letzte Übergabe“ im Objektkopf; 4 Kennzahlen
- **Anzeigegröße:** Automatisch nach Bildschirm/Fenster, je Gerät Kompakt / Normal / Groß (Knopf „Aa“), am PC Strg + / − / 0
- **Hoch- und Querformat:** Tabellen, die nicht passen, werden als Karten untereinander dargestellt; größere Bedienelemente; Druckvorschau-Leiste bricht um; Layout-Prüfung aller Seiten und Dialoge in 8 Formaten
- **Windows-Taskleiste:** Laufzeit im Fenstertitel, Uhr-Symbol im Infobereich (Tooltip, Pause/Fortsetzen/Stopp, Aktion erfassen, Öffnen, Beenden), grüner/gelber Punkt am Programmsymbol, Pause/Stopp in der Vorschau; Schließen bei laufender Zeit → läuft im Infobereich weiter
- Hilfe-Themen „Übergabe am Objekt“ und „Anzeigegröße & Bildschirm“, Anleitung erweitert
- Tests: neuer E2E-Test Übergabe/Taskleiste (44 Prüfungen), Layout-Prüfung (226 Ansichten), bisherige Tests unverändert grün

## 2.1.0 – 2026-10-10
Tablet: Makler-Prozess läuft als **Android-App (APK)** und als **Browser-App (PWA)** – gleicher Code, gleiches Büro, offline-fähig.

- **Plattform-Schicht** für Tablet: Daten und Dokumente im Gerätespeicher (IndexedDB), Zugangsdaten mit nicht exportierbarem Geräteschlüssel verschlüsselt, PDF-Erzeugung ohne Druckdienst (A4, Seitenumbrüche an Zeilen/Überschriften)
- **Android-App** (Capacitor 8): eigene native HTTP-Erweiterung (OkHttp) für Nextcloud/WebDAV und OneDrive – ohne CORS-Einschränkungen; Kamera direkt aus dem Protokoll; Teilen-Menü für PDF und E-Mail an Mieter; Zurück-Taste; Android-Sicherung der App-Daten aus
- **Browser-App:** installierbar („App installieren“), Offline-Start über Service Worker, Hinweis „Neue Version verfügbar“; OneDrive-Anmeldung per Autorisierungscode + PKCE (Pop-up), Nextcloud mit CORS-Freigabe
- **Tablet-Modus (Außendienst):** Start, Laufend, Objekte, Fälle (ohne Abrechnung), Termine, Zeiterfassung, Übergabeprotokoll; Auswertungen, Einstellungen, Designer, Sicherung bleiben am PC; neue Seite **Gerät** (Cloud, Anmeldung, Speicher, Zurücksetzen)
- **Touch-Layout:** Navigationsleiste links (quer) bzw. unten (hoch), größere Schaltflächen und Eingabefelder
- **Anmeldung am Tablet:** PIN-Pflicht, automatische Sperre nach 10 Min. ohne Bedienung bzw. im Hintergrund, Sperrknopf oben; PIN kann beim ersten Beitritt einmalig am Tablet festgelegt werden
- **Dokumente bei Bedarf:** eigene Fotos/Protokolle bleiben lokal bis zum Hochladen, fremde Dokumente werden erst beim Öffnen geladen; „Speicher freigeben“
- **Erster Start am Tablet:** „Bestehendem Büro beitreten“ oder „Ausprobieren mit Beispieldaten“
- **Bau über GitHub Actions:** APK (signiert über Secrets) + Veröffentlichung der Browser-App auf GitHub Pages inkl. APK-Download; Versionsnummer aus `package.json`
- Windows: Knopf „Tablet einrichten“ in der Cloud-Karte; neue **Einrichtung_Tablet.html**; Anleitung mit Kapiteln Tablet-Installation und Tablet
- Tests: Browser-App gegen Nextcloud mit/ohne CORS und OneDrive-PKCE (50 Prüfungen), Android-Weg mit nachgebildeter nativer Brücke (17 Prüfungen), bisherige Tests unverändert grün

### Bekannte Einschränkungen 2.1.0
- Die APK wird von GitHub gebaut; in der Entwicklungsumgebung war kein Android-SDK verfügbar – der native Teil ist gegen die Capacitor-Schnittstellen geprüft, aber nicht auf einem Gerät getestet
- Browser-App + OneDrive: Microsoft begrenzt die Anmeldung auf 24 Std. (Bestätigen per Tippen)
- Alte Änderungspakete in der Cloud werden weiterhin nicht automatisch aufgeräumt
- OneDrive weiterhin nur gegen einen Nachbau der Microsoft-Schnittstellen getestet

## 2.0.0 – 2026-10-10
Cloud-Sync: mehrere Geräte (Büro-PC, Tablet) teilen sich die Daten – offline-fähig.

- **Betriebsmodus** wählbar: *Lokal* (wie 1.0) oder *Cloud-Sync*; Umstieg und Rückweg per Assistent
- **Anbieter:** Nextcloud (WebDAV, App-Passwort) oder OneDrive/SharePoint (Microsoft Graph, Anmeldung per Gerätecode); Ziel: eigenes OneDrive, SharePoint-Website oder geteilter Ordner
- **Offline-first:** vollständige lokale Kopie je Gerät, Änderungen warten in einer Warteschlange und werden bei Verbindung abgeglichen
- **Abgleich** 3 Sek. nach jeder Änderung + alle 2 Min. + Knopf „Jetzt synchronisieren“; Status in der Leiste oben
- **Zusammenführen feldgenau**, bei gleichem Feld gewinnt die spätere Änderung (Hybrid-Logical-Clock); **Konfliktprotokoll** mit verständlichen Feldnamen
- **Unterschriebene Übergabeprotokolle** bleiben gesperrt: der unterschriebene Stand gilt auf allen Geräten, spätere Offline-Änderungen werden abgewiesen und gemeldet
- **Verschlüsselung:** alle Daten-Pakete AES-256-GCM, Schlüssel per PBKDF2 aus dem Büro-Passwort; Wiederherstellungsschlüssel exportierbar
- **Dokumente** (Protokolle, Fotos, PDFs, Anhänge) liegen lesbar im Cloud-Ordner `dateien`, gleiche Struktur wie lokal; große Dateien in Teilen hochgeladen
- **Bestehendem Büro beitreten** direkt beim ersten Start; neues Gerät fragt einmalig, wer daran arbeitet
- Geräteliste mit letztem Abgleich, „Gerät neu aus Cloud laden“, „Anmeldung erneuern“
- Zugangsdaten (App-Passwort, Microsoft-Token, Büro-Schlüssel) mit Windows-Kontoverschlüsselung gespeichert
- Hilfe-Thema „Cloud-Sync“, Anleitung erweitert, neue **Einrichtung_Cloud.html** (App-Passwort, App-Registrierung, Ordnerwahl)
- Sicherung enthält den Abgleichsstand; Umzug des Datenordners nimmt ihn mit
- Tests: Sync-Kern (Konvergenz 400 Runden), End-to-End mit WebDAV-Server (2 Geräte, offline, Konflikte, Sperre), OneDrive-Weg gegen Graph-Nachbau

### Bekannte Einschränkungen 2.0.0
- Alte Änderungspakete in der Cloud werden noch nicht automatisch aufgeräumt (Snapshots alle 150 Pakete beschleunigen neue Geräte)
- OneDrive wurde gegen einen Nachbau der Microsoft-Schnittstellen getestet, nicht gegen ein echtes Microsoft-365-Konto
- Android-App (APK/PWA) folgt in Etappe 2

## 1.0.0 – 2026-10-05
Erste ausführbare Version (Windows, ohne Installation).

- Fälle Verkauf/Vermietung mit 5 Phasen, Objekte als Stammdaten, konfigurierbare Erfassungsfelder
- Aktionen je Phase mit erlaubten Leistungen und Standardleistung, erweiterbarer Leistungskatalog
- Zeiterfassung Start/Pause/Stopp, Leistungswechsel, Nachtragen, Änderungsprotokoll
- „Laufend“: alle laufenden Aktionen aller Mitarbeiter, steuerbar mit Rückfrage
- Termine & Wiedervorlagen mit Wochenansicht
- Übergabeprotokoll (Einzug/Auszug) mit konfigurierbarer Vorlage, Touch-Erfassung, Fotos je Prüfpunkt/Zähler
- Unterschrift digital am Gerät (PDF wird abgelegt) oder auf Papier (Scan hochladen); Mail an Mieter mit Einverständnis
- Leistungsnachweis je Fall mit Abrechnungsart (Courtage, Stunden, Courtage + Zusatzleistungen, Pauschale)
- Designer für Ausdrucke inkl. Logo, Import/Export (JSON), Vorlage „Lugtiv“; Druckvorschau, Drucken, PDF
- Auswertungen: Zeiten je Mitarbeiter, Aufwand je Aktion/Leistung, Pipeline, Leistungsnachweise
- Datenordner frei wählbar, Umzug (z. B. auf NAS) per Assistent
- Vollsicherung/Wiederherstellung als ZIP, automatische Tagessicherung (letzte 14)
- Anmeldung per Benutzerauswahl, umschaltbar auf Mitarbeiter + PIN
- Hilfe-Overlay (F1 / ?) je Seite, Anleitung.html
- Einrichtungsassistent beim ersten Start (leer oder mit Beispieldaten)

### Bekannte Einschränkungen 1.0.0
- Einzelplatz: gleichzeitiges Arbeiten mehrerer PCs auf demselben Datenordner wird noch nicht abgesichert (geplant: Mehrplatz-Sperre / Server-DB)
- E-Mail: Mailprogramm öffnet sich mit vorbereiteter Nachricht, PDF wird zum Anhängen im Explorer markiert
- Programmdatei ist nicht digital signiert (Windows SmartScreen-Hinweis beim ersten Start)
