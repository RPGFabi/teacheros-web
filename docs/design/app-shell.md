# App-Rahmen und Navigation (#115)

Quelle: lokaler Export `Konzept_Pultwerk_Gemeinsam_Export_11_12_2026`, Seite
„Pultwerk · Interaktiver Prototyp V2“. Abgeglichen wurden Dashboard und Mehr für
Lehrkräfte und Verwaltung, jeweils Desktop und Mobil, sowie das Profil-Disclosure.

## Verhalten

- Ein gemeinsamer Rahmen umgibt alle vorhandenen Portale, einschließlich Inventar-QR-Zugängen,
  Mein Konto, MFA und Betriebshinweisen. Eine erforderliche MFA-Einrichtung ersetzt wie bisher den Rahmen.
- Desktop: Kopfzeile mit Bildmarke, Navigation und Profil. Mobil: kompakte Kopfzeile und feste
  Leiste mit Start, höchstens drei Fachbereichen und Mehr; der Inhalt berücksichtigt die Safe Area.
- Dashboard und Mehr verlinken ausschließlich erlaubte Bereiche. Ohne Fachrechte bleibt Mein Konto.
  Die Lehrkräfteansicht benötigt `teaching.view`, die Verwaltungsansicht eines der dort genutzten
  Verwaltungs-/Stammdatenrechte. Die Ansichtenauswahl vergibt keine Rechte und simuliert keine Konten.
- Die zentrale Prüfung in `visiblePortals` verlangt Modul **und** Recht. Ein Stern öffnet nichts.
- Hash-Adressen, neue Tabs und Browser-Zurück/Vorwärts bleiben benutzbar. Bei einem normalen
  Portalwechsel erhält der Inhalt den Tastaturfokus; Profilwechsel, Escape, Tab und Außenklick schließen das Profil.
- Hell/Dunkel verwendet ThemeSwitch und den bestehenden DesignProvider. Die Wahl bleibt unter
  `teacheros-theme` gespeichert. Name und Initialen stammen, soweit vorhanden, aus `/api/me.account.person`.

## Vorbereitung späterer Stufen

Nach ausdrücklicher Erweiterung des Auftrags sind Stundenplan, Stundenplanung, Klassenbuch,
Notenbuch, ICE, Nachrichten, Formulare, Kalender und Sekretariat als vorbereitete Routen eingebunden.
Sie erscheinen nur bei aktivem zugehörigem Modul und vorhandenem Vorschau-Recht. Die Vorschau-Rechte
sind vorhandene Core-Rechte (`teaching.view`, `school_settings.manage`, `students.view`) und erlauben
**nur** den Hinweis „In Vorbereitung“. Es gibt keine fachlichen API-Aufrufe oder Schreibaktionen.
Die jeweiligen Fachmodule müssen bei ihrer Umsetzung ihre eigenen Rechte und Objektprüfungen ergänzen.
Schüler-/Elternportale werden damit noch nicht freigegeben.

Die Dashboard-Karten nutzen die vorhandenen Portale und diese gekennzeichneten Vorbereitungen.
Stundenplanzeilen, Vertretungszahlen, Vorgänge und Schulstatistik aus dem Figma-Prototyp sind keine
Live-Daten und werden deshalb nicht als echte Dashboard-Kennzahlen übernommen.

## Assets und Gestaltung

`public/design/book.svg`: unveränderte Bildmarke aus Vektor `30:36904`, 19 × 16 px,
in der 36 × 36 px großen Markenfläche. `public/design/administration.png`: unverändertes
Hintergrundbild `8cfa96017b46dcbcc9ebfeab7d3326a716f0389b` aus dem Verwaltungsdashboard
`30:36899`, Desktop als dekorativer Hintergrund. Dunkel ist das Hintergrundbild abgedimmt;
mobil folgt die flache Fläche den mobilen Frames. Prototyp-Porträts werden durch dynamische Initialen ersetzt.
Die Produktbezeichnung lautet Pultwerk; Schulname und erfundene Personen aus dem Prototyp werden nicht fest eingebaut.

Alle Farben kommen aus `design/tokens.css`; die Bildmarke nutzt einen in beiden Modi gleichbleibenden
Markenton, damit ihr weißes Buch ausreichend Kontrast behält. Gemeinsame Bausteine kommen aus
`@hoelzle/react-ui` (Card, Chip, Button, EmptyState, ThemeSwitch).
