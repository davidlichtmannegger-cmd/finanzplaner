// Die Seiten der Arthur-App als HTML. Alles, was von außen kommt (Arthur, PC, Firestore), wird maskiert.
import { esc, euro, shortDate, headerDate, weekdayDate } from './ui/format.js';
import { addDays } from './logic/dates.js';
import { arthurCard, financeCard, greeting, isOnline } from './arthur.js';

const TYPES = [['plan', 'Wie geplant'], ['arbeit', 'Arbeit'], ['schule', 'Berufsschule'], ['krank', 'Krank'], ['urlaub', 'Urlaub'], ['feiertag', 'Feiertag'], ['frei', 'Frei']];

function costCard(status) {
  const k = status?.kosten;
  if (!k) return '';
  const pct = k.limitEur ? Math.min(100, Math.round((k.heuteEur / k.limitEur) * 100)) : 0;
  return `<div class="card">
    <div class="label">KI-Kosten</div>
    <div class="kv"><span>Heute</span><b class="num">${euro(k.heuteEur, { cents: true })} von ${euro(k.limitEur, { cents: true })}</b></div>
    <div class="bar" role="img" aria-label="${pct} Prozent des Tageslimits"><i style="width:${Math.max(2, pct)}%"></i></div>
    <div class="kv" style="margin-top:8px"><span>Guthaben</span><b class="num">${euro(k.guthabenEur, { cents: true })}</b></div>
    <div class="kv"><span>Cloud-Modelle</span><b>${k.api ? 'verbunden' : 'nur lokal'}</b></div>
  </div>`;
}

export function overviewPage({ arthur, finance, now = new Date() }) {
  return `
    <div class="sub" style="margin:0">${esc(headerDate(now))}</div>
    <h1>${greeting(now.getHours())}, Sir</h1>
    ${arthurCard(arthur, now.getTime())}
    ${costCard(arthur)}
    ${financeCard(finance, shortDate)}`;
}

export function messagesHtml(messages) {
  if (!messages.length) return '<div class="typing">Noch keine Nachrichten. Schreiben Sie mir, Sir.</div>';
  const last = messages[messages.length - 1];
  const waiting = messages.some((m) => m.von === 'david' && m.status !== 'fertig' && Date.now() - m.zeit < 90000);
  const bubbles = messages.map((m) => `<div class="bubble ${m.von === 'david' ? 'david' : 'arthur'}">${esc(m.text)}${m.von === 'arthur' && m.modell ? `<small>${esc(m.modell)}${m.eur ? ` · ${(m.eur * 100).toFixed(1)} ct` : ''}</small>` : ''}</div>`).join('');
  const buttons = [];
  if (last.von === 'arthur' && last.bestaetigung) buttons.push(`<button class="cta" data-confirm="${esc(last.bestaetigung)}">Ja, fortfahren</button>`);
  for (const s of last.von === 'arthur' ? last.vorschlaege || [] : []) buttons.push(`<button class="ghost" data-say="${esc(s)}">${esc(s)}</button>`);
  return bubbles + (waiting ? '<div class="typing">Arthur überlegt …</div>' : '') + (buttons.length ? `<div class="suggest">${buttons.join('')}</div>` : '');
}

export function workPage({ weeks, error, loading }) {
  if (loading) return '<h1>Arbeit</h1><p class="hint">Lade Wochen vom PC …</p>';
  if (error) return `<h1>Arbeit</h1><div class="card"><p class="hint red" style="margin:0">${esc(error)}</p></div><button class="cta" data-reload-work style="width:100%">Nochmal versuchen</button>`;
  return `<h1>Arbeit</h1><div class="sub">Stundenzettel, wie ihn Arthur am PC führt.</div>
    ${weeks.map((w) => `<button class="week" data-week="${esc(w.montag)}"><span><b>${esc(w.woche)}</b><small>ab ${esc(shortDate(w.montag))}</small></span><span class="num ${w.luecken?.length ? 'red' : ''}">${esc(w.gesamt)}${w.luecken?.length ? ` · ${w.luecken.length} offen` : ''}</span></button>`).join('') || '<p class="hint">Noch keine Wochen.</p>'}`;
}

export function weekSheet(week) {
  const days = [0, 1, 2, 3, 4].map((n) => addDays(week.montag, n));
  return `<div class="label sheet-title">${esc(week.woche)}</div>
    ${week.luecken?.length ? `<p class="hint red">${week.luecken.map(esc).join('<br>')}</p>` : '<p class="hint">Nichts offen.</p>'}
    ${days.map((d) => `<button class="day" data-day="${d}"><span>${esc(weekdayDate(d))}</span><span class="hint" style="margin:0">bearbeiten</span></button>`).join('')}`;
}

export function daySheet(tag) {
  const first = tag.einsaetze?.[0] || {};
  const names = (tag.baustellen || []).map((b) => `<option value="${esc(b.name)}">`).join('');
  return `<form class="sheet-form" id="day-form" data-date="${esc(tag.datum)}">
    <div class="label sheet-title">${esc(weekdayDate(tag.datum))}</div>
    <label class="field">Art des Tages<select class="input" name="typ">${TYPES.map(([v, l]) => `<option value="${v}" ${tag.typ === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="field">Baustelle<input class="input" name="name" list="baustellen" value="${esc(first.name || '')}" autocomplete="off"><datalist id="baustellen">${names}</datalist></label>
    <div class="row">
      <label class="field">Beginn<input class="input" type="time" name="von" value="${esc(first.von || tag.beginn || '')}"></label>
      <label class="field">Ende<input class="input" type="time" name="ende" value="${esc(tag.ende || tag.normalesEnde || '')}"></label>
    </div>
    <label class="field">Bericht<textarea class="input" name="text">${esc(tag.text || '')}</textarea></label>
    <div class="form-error" id="day-error" role="alert"></div>
    <button class="cta" type="submit">Speichern</button>
  </form>`;
}

const KEYS = [['home', 'Home'], ['zurueck', 'Zurück'], ['pause', 'Pause'], ['leiser', 'Leiser'], ['lauter', 'Lauter'], ['stumm', 'Stumm']];

export function morePage({ arthur, user, mode, pushState, voice = { volume: 1, tempo: 1 } }) {
  const online = isOnline(arthur);
  return `<h1>Mehr</h1>
    <h2>Anrufe</h2>
    <div class="card">
      <p class="hint" style="margin-top:0">Damit Arthur Sie anrufen kann, muss dieses Handy Benachrichtigungen erlauben. Am iPhone geht das nur, wenn die App zum Home-Bildschirm hinzugefügt ist.</p>
      <div class="row"><button class="cta" data-push>${pushState === 'on' ? 'Benachrichtigungen sind an' : 'Benachrichtigungen einschalten'}</button><button class="ghost" data-testcall ${online ? '' : 'disabled'}>Testanruf von Arthur</button></div>
      <div class="form-error" id="more-error" role="alert"></div>
    </div>
    <h2>Stimme im Anruf</h2>
    <div class="card">
      <label class="field">Lautstärke<input type="range" min="0.1" max="1" step="0.05" id="set-volume" value="${esc(String(voice.volume))}"></label>
      <label class="field">Sprechtempo<input type="range" min="0.7" max="1.4" step="0.05" id="set-tempo" value="${esc(String(voice.tempo))}"></label>
      <p class="hint" style="margin:0">Gilt ab dem nächsten gesprochenen Satz.</p>
    </div>
    <h2>Fernseher</h2>
    <div class="card"><div class="row">${KEYS.map(([k, l]) => `<button class="ghost" data-key="${k}" ${online ? '' : 'disabled'}>${l}</button>`).join('')}</div>
      <div class="row" style="margin-top:10px"><button class="ghost" data-scanner="1" ${online ? '' : 'disabled'}>Handscanner an</button><button class="ghost" data-scanner="0" ${online ? '' : 'disabled'}>Handscanner aus</button></div>
      ${online ? '' : '<p class="hint">Arthur ist gerade nicht erreichbar.</p>'}</div>
    <h2>Konto</h2>
    <div class="card"><div class="kv"><span>Angemeldet</span><b>${esc(user?.email || (mode === 'demo' ? 'Vorführung' : '–'))}</b></div>
      ${mode === 'cloud' ? '<button class="ghost" data-logout style="width:100%;margin-top:10px">Abmelden</button>' : ''}</div>`;
}

export function loginScreen() {
  return `
    <div class="login">
      <div class="login-logo">A</div>
      <h1>Arthur</h1>
      <p class="sub">Melden Sie sich an, Sir.</p>
      <button class="cta google" id="login-google">Mit Google anmelden</button>
      <div class="or"><span>oder</span></div>
      <form id="login-form" novalidate>
        <input class="input" id="login-email" type="email" autocomplete="email" placeholder="E-Mail">
        <input class="input" id="login-password" type="password" autocomplete="current-password" placeholder="Passwort">
        <div class="form-error" id="login-error" role="alert"></div>
        <button class="cta" type="submit">Anmelden</button>
        <div class="login-links"><button type="button" class="link" id="login-reset">Passwort vergessen?</button></div>
      </form>
    </div>`;
}

export function callScreen({ state, caption, listening, reason, error }) {
  const avatar = `<div class="avatar ${state === 'live' && listening ? 'listening' : ''}">A</div>`;
  if (state === 'ringing') {
    return `<div><h1>Arthur ruft an</h1><p class="hint">${esc(reason || 'Arthur möchte Sie sprechen, Sir.')}</p></div>${avatar}
      <div class="buttons"><button class="round red" data-call="decline" aria-label="Ablehnen">Ablehnen</button><button class="round green" data-call="accept" aria-label="Annehmen">Annehmen</button></div>`;
  }
  return `<div><h1>Arthur</h1><p class="hint">${state === 'connecting' ? 'Verbinde …' : listening ? 'Ich höre zu' : 'Arthur spricht'}</p></div>${avatar}
    <div class="caption" aria-live="polite">${esc(caption || '')}</div>${error ? `<p class="form-error">${esc(error)}</p>` : ''}
    <div class="buttons"><button class="round red" data-call="hangup" aria-label="Auflegen">Auflegen</button></div>`;
}
