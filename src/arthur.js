// Arthur-Anbindung: Die App zeigt, was Arthur auf dem PC meldet, und legt für Arthur eine Zusammenfassung der Finanzen ab.
// Beides läuft über Firestore (users/<uid>/arthur/status und users/<uid>/arthur/finanzen).
import { esc, euro } from './ui/format.js';

export const ONLINE_MS = 3 * 60 * 1000; // so lange gilt Arthur nach seiner letzten Meldung als da

export const greeting = (hour) => (hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend');

// Zusammenfassung für Arthur. Firestore kennt kein „undefined“, deshalb überall null statt Lücken.
export function financeSummary(d, nowIso) {
  const g = d.nextGoal;
  const p = d.nextPayday;
  return {
    stand: nowIso,
    gespart: Math.round((d.balance || 0) * 100) / 100,
    naechstesZiel: g ? { name: g.name, kosten: g.kosten, fortschritt: Math.round(g.fortschritt * 1000) / 1000, termin: g.datum || null } : null,
    naechsterZahltag: p ? { datum: p.datum, name: p.name || 'Zahltag', betrag: p.betrag } : null,
    level: null,
    streak: 0
  };
}

export const ageMs = (status, nowMs) => (status?.zeit ? nowMs - Date.parse(status.zeit) : Infinity);
export const isOnline = (status, nowMs = Date.now()) => ageMs(status, nowMs) < ONLINE_MS;

export function sinceText(status, nowMs = Date.now()) {
  const min = Math.round(ageMs(status, nowMs) / 60000);
  if (!Number.isFinite(min)) return 'noch nie';
  if (min < 60) return `vor ${Math.max(1, min)} Min.`;
  if (min < 48 * 60) return `vor ${Math.round(min / 60)} Std.`;
  return `vor ${Math.round(min / 1440)} Tagen`;
}

const row = (label, value, cls = '') => `<div class="kv"><span>${label}</span><b class="num ${cls}">${value}</b></div>`;

export function arthurCard(status, nowMs = Date.now()) {
  if (!status) {
    return `<div class="card arthur-card" id="arthur-card"><div class="label">Arthur</div><p class="hint" style="margin:6px 0 0">Noch keine Verbindung zu deinem PC. Sobald Arthur läuft und der Firebase-Schlüssel dort eingerichtet ist, erscheint hier sein Stand.</p></div>`;
  }
  const online = isOnline(status, nowMs);
  const offen = status.arbeit?.offen?.length || 0;
  const k = status.kosten;
  return `<div class="card arthur-card" id="arthur-card">
    <div class="xp-head"><div class="label">Arthur</div><span class="arthur-state ${online ? 'on' : 'off'}">${online ? 'läuft' : `zuletzt ${esc(sinceText(status, nowMs))}`}</span></div>
    ${status.arbeit ? row(`Arbeitswoche ${esc(status.arbeit.woche)}`, esc(status.arbeit.gesamt)) : ''}
    ${status.arbeit ? row('Offene Angaben', offen ? `${offen}` : 'keine', offen ? 'red' : '') : ''}
    ${k ? row('KI-Kosten heute', euro(k.heuteEur, { cents: true })) : ''}
    ${k && Number.isFinite(k.guthabenEur) ? row('KI-Guthaben', euro(k.guthabenEur, { cents: true })) : ''}
    ${online ? row('Sprache', status.sprache ? 'hört zu' : 'aus') : ''}
  </div>`;
}

// Finanzen nur lesen: Karte aus der Zusammenfassung
export function financeCard(d, shortDate) {
  if (!d) return `<div class="card"><div class="label">Finanzen</div><p class="hint" style="margin:6px 0 0">Noch keine Finanzdaten.</p></div>`;
  const g = d.nextGoal;
  const p = d.nextPayday;
  const pct = g ? Math.round((g.fortschritt || 0) * 100) : 0;
  return `<div class="card">
    <div class="label">Finanzen</div>
    ${row('Im Spar-Topf', euro(d.balance, { cents: true }))}
    ${g ? row(esc(g.name), euro(g.kosten)) + `<div class="bar" role="img" aria-label="${pct} Prozent"><i style="width:${Math.max(2, pct)}%"></i></div><div class="hint" style="margin:6px 0 0">${g.datum ? esc(shortDate(g.datum)) : 'ohne absehbaren Termin'}</div>` : ''}
    ${p ? row('Nächster Zahltag', `${esc(shortDate(p.datum))} · ${euro(p.betrag)}`) : ''}
  </div>`;
}
