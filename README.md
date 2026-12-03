# Arthur – die App

Davids Arthur-Dashboard als PWA (iPhone + PC). Läuft auf GitHub Pages, meldet sich über Firebase an und spricht über Firestore mit Arthur auf dem PC. Aus dem früheren Finanzplaner ist nur eine kleine Lese-Karte geblieben; der letzte Stand des Planers liegt unter dem Git-Tag `finanzplaner-etappe-6`.

## Befehle
- `npm run dev` – lokal starten (http://localhost:5420). `?demo` zeigt eine Vorführung ohne Firebase.
- `npm test` – Tests
- `npm run build` – Produktions-Build nach `dist/`
- `node scripts/icons-bauen.cjs` – App-Symbole neu erzeugen

## Deploy
Jeder Push auf `main` (oder `etappe-*`) baut die App per GitHub Actions und veröffentlicht sie auf GitHub Pages.

## Was die App kann
- **Übersicht:** Arthurs Stand (läuft, Arbeitswoche, offene Angaben, KI-Kosten und Guthaben, hört er zu) und eine Finanzkarte (nur lesen).
- **Chat:** Text an Arthur, er antwortet wie am PC (Befehle, Fragen, Bestätigungen per Knopf).
- **Anruf:** Mitte der Tabs. Arthur kann Sie per Push anrufen (Annehmen/Ablehnen), Sie können ihn anrufen. Gesprochen wird in Sätzen; wer dazwischenredet, unterbricht Arthur.
- **Arbeit:** Wochen und Tage des Stundenzettels ansehen und eintragen.
- **Mehr:** Push einschalten, Testanruf, Fernseher-Tasten, Handscanner, Abmelden.

## Wie Arthur und die App sprechen
Alles läuft über Firestore unter `users/<uid>/` (Regeln: nur der eigene Account). Der PC lauscht mit dem Firebase Admin SDK (Dienstkonto, nur auf dem PC).

| Pfad | Wer schreibt | Inhalt |
|---|---|---|
| `arthur/status` | PC | Arbeitswoche, Kosten, ob Arthur läuft (alle 60 s) |
| `arthur/finanzen` | App | Zusammenfassung der Finanzen für Arthur |
| `arthurChat/{id}` | App und PC | Nachrichten (`von`, `text`, `status`) |
| `arthurRpc/{id}` | App, Antwort vom PC | Anfragen: Arbeit, Fernseher, Handscanner, Testanruf |
| `arthurGeraete/{id}` | App | Push-Adresse des Handys |
| `arthurAnruf/aktuell` + `zuege` | beide | Anruf: Status und Sprachstücke (WAV, 16 kHz, base64) |

## Push-Anruf einrichten
1. Firebase-Konsole → Projekteinstellungen → Cloud Messaging → **Web-Push-Zertifikate** → Schlüsselpaar erzeugen
2. Den öffentlichen Schlüssel als `vapidKey` in `src/firebase-config.js` eintragen
3. iPhone: Seite in Safari öffnen → Teilen → **Zum Home-Bildschirm** → App öffnen → Mehr → „Benachrichtigungen einschalten“

## Aufbau
`src/main.js` (Steuerung), `src/pages.js` (Seiten), `src/data/cloud.js` (Firestore), `src/call.js` + `src/audio.js` (Anruf), `src/push.js` und `public/firebase-messaging-sw.js` (Push), `src/arthur.js`, `src/finanz.js`, `src/logic/` (Termin-Rechner für die Finanzkarte).
