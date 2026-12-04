import './styles/tokens.css';
import './styles/arthur.css';
import { connectFirebase, isConfigured } from './firebase.js';
import { createAuth, authMessage } from './auth.js';
import { createCloud, createDemo } from './data/cloud.js';
import { createCall, voiceSettings } from './call.js';
import { enablePush, pushSupported } from './push.js';
import { financeFromSnapshot } from './finanz.js';
import { financeSummary, arthurCard } from './arthur.js';
import { today } from './logic/dates.js';
import * as pages from './pages.js';

const $ = (selector) => document.querySelector(selector);
const loginHost = $('#login-host');
const params = new URLSearchParams(location.search);

let services = null;
let auth = null;
let user = null;
let cloud = null;
let call = null;
let stops = [];
let page = 'overview';
let arthur = null;
let finance = null;
let messages = [];
let weeks = { list: [], loading: false, error: '' };
let lastSummary = '';
let pushState = localStorage.getItem('arthur.push') || 'off';

// ---------- Kleinkram ----------
let toastTimer = 0;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

const sheet = {
  open(html) {
    $('#sheet-body').innerHTML = html;
    $('#scrim').classList.add('show');
    $('#sheet').classList.add('show');
  },
  close() {
    $('#scrim').classList.remove('show');
    $('#sheet').classList.remove('show');
  }
};
$('#scrim').addEventListener('click', sheet.close);

// ---------- Seiten ----------
function render() {
  $('#page-overview').innerHTML = pages.overviewPage({ arthur, finance });
  $('#page-work').innerHTML = pages.workPage({ weeks: weeks.list, loading: weeks.loading, error: weeks.error });
  $('#page-more').innerHTML = pages.morePage({ arthur, user, mode: cloud?.mode, pushState, voice: voiceSettings() });
  renderChat();
}

function renderChat() {
  const box = $('#messages');
  const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  box.innerHTML = pages.messagesHtml(messages);
  if (atEnd) box.scrollTop = box.scrollHeight;
}

function showPage(name) {
  page = name;
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${name}`));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.page === name));
  $('#chat-form').hidden = name !== 'chat';
  if (name === 'chat') $('#messages').scrollTop = $('#messages').scrollHeight;
  if (name === 'work' && !weeks.list.length && !weeks.loading) loadWeeks();
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => showPage(t.dataset.page)));

// Alle 30 s die Anzeige „läuft / zuletzt vor …“ auffrischen
setInterval(() => {
  const el = $('#arthur-card');
  if (el) el.outerHTML = arthurCard(arthur, Date.now());
}, 30000);

// ---------- Verbindung ----------
function attach(next) {
  stops.forEach((s) => s());
  stops = [];
  call?.close();
  cloud?.close?.();
  cloud = next;
  lastSummary = '';
  stops.push(
    cloud.watchDoc('status', (doc) => {
      arthur = doc;
      render();
    }),
    cloud.watchChat((list) => {
      messages = list;
      renderChat();
    }),
    cloud.watchFinance((snap) => {
      finance = snap ? financeFromSnapshot(snap, today()) : null;
      if (finance) publishFinance();
      render();
    })
  );
  call = createCall({ cloud, onState: showCall });
  render();
}

// Arthur (PC) liest diese Zusammenfassung; geschrieben wird nur, wenn sich etwas geändert hat.
function publishFinance() {
  if (cloud.mode !== 'cloud') return;
  const summary = financeSummary(finance, new Date().toISOString());
  const key = JSON.stringify({ ...summary, stand: null });
  if (key === lastSummary) return;
  lastSummary = key;
  cloud.writeDoc('finanzen', summary).catch(() => {
    lastSummary = '';
  });
}

// ---------- Chat ----------
$('#chat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#chat-input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  await cloud.sendChat({ text }).catch((err) => toast(err.message));
});

$('#messages').addEventListener('click', (e) => {
  const confirm = e.target.closest('[data-confirm]');
  const say = e.target.closest('[data-say]');
  if (confirm) cloud.sendChat({ text: 'Ja, fortfahren', bestaetigung: confirm.dataset.confirm }).catch((err) => toast(err.message));
  if (say) cloud.sendChat({ text: say.dataset.say }).catch((err) => toast(err.message));
});

// ---------- Arbeit ----------
async function loadWeeks() {
  weeks = { list: [], loading: true, error: '' };
  render();
  try {
    weeks = { list: await cloud.rpc({ art: 'arbeit', pfad: '/api/arbeit/wochen', methode: 'GET' }), loading: false, error: '' };
  } catch (err) {
    weeks = { list: [], loading: false, error: err.message };
  }
  render();
}

$('#page-work').addEventListener('click', async (e) => {
  if (e.target.closest('[data-reload-work]')) return loadWeeks();
  const week = e.target.closest('[data-week]');
  if (week) sheet.open(pages.weekSheet(weeks.list.find((w) => w.montag === week.dataset.week)));
});

$('#sheet-body').addEventListener('click', async (e) => {
  const day = e.target.closest('[data-day]');
  if (!day) return;
  try {
    sheet.open(pages.daySheet(await cloud.rpc({ art: 'arbeit', pfad: `/api/arbeit/tag?datum=${day.dataset.day}`, methode: 'GET' })));
  } catch (err) {
    toast(err.message);
  }
});

$('#sheet-body').addEventListener('submit', async (e) => {
  const form = e.target.closest('#day-form');
  if (!form) return;
  e.preventDefault();
  const f = new FormData(form);
  const name = String(f.get('name') || '').trim();
  const body = {
    datum: form.dataset.date,
    typ: f.get('typ'),
    einsaetze: name ? [{ name, von: String(f.get('von') || '') }] : [],
    ende: String(f.get('ende') || ''),
    text: String(f.get('text') || '')
  };
  try {
    await cloud.rpc({ art: 'arbeit', pfad: '/api/arbeit/tag', methode: 'POST', body });
    sheet.close();
    toast('Gespeichert, Sir.');
    loadWeeks();
  } catch (err) {
    $('#day-error').textContent = err.message;
  }
});

// ---------- Mehr ----------
$('#page-more').addEventListener('click', async (e) => {
  const err = $('#more-error');
  const key = e.target.closest('[data-key]');
  const scanner = e.target.closest('[data-scanner]');
  try {
    if (e.target.closest('[data-push]')) {
      await enablePush({ app: services?.app, cloud });
      pushState = 'on';
      localStorage.setItem('arthur.push', 'on');
      toast('Benachrichtigungen sind an.');
      render();
    } else if (e.target.closest('[data-testcall]')) {
      await cloud.rpc({ art: 'anruf', grund: 'Dies ist ein Testanruf, Sir.' });
      toast('Es klingelt gleich …');
    } else if (key) {
      await cloud.rpc({ art: 'taste', taste: key.dataset.key });
    } else if (scanner) {
      toast((await cloud.rpc({ art: 'handscanner', an: scanner.dataset.scanner === '1' })).text);
    } else if (e.target.closest('[data-logout]')) {
      await auth.logout();
    }
  } catch (error) {
    if (err) err.textContent = error.message;
    else toast(error.message);
  }
});

// Lautstärke und Tempo: sofort speichern, ohne die Seite neu zu zeichnen (sonst springt der Regler)
$('#page-more').addEventListener('input', (e) => {
  if (e.target.id === 'set-volume') localStorage.setItem('arthur.volume', e.target.value);
  if (e.target.id === 'set-tempo') localStorage.setItem('arthur.tempo', e.target.value);
});

// ---------- Anruf ----------
function showCall(s) {
  const el = $('#call');
  el.hidden = s.state === 'idle';
  el.className = `call ${s.state === 'ringing' ? 'ring' : s.state === 'idle' ? '' : 'live'}`;
  if (s.state !== 'idle') el.innerHTML = pages.callScreen(s);
  else if (s.error) toast(s.error);
}
$('#call').addEventListener('click', (e) => {
  const action = e.target.closest('[data-call]')?.dataset.call;
  if (action === 'accept') call.accept().catch((err) => toast(err.message));
  if (action === 'decline') call.decline();
  if (action === 'hangup') call.hangup();
});
$('#dial').addEventListener('click', () => call?.dial().catch((err) => toast(err.message)));

// ---------- Anmeldung ----------
function showLogin() {
  loginHost.hidden = false;
  loginHost.innerHTML = pages.loginScreen();
  const error = $('#login-error');
  const email = $('#login-email');
  const password = $('#login-password');
  const run = async (fn) => {
    error.textContent = '';
    try {
      await fn();
    } catch (err) {
      error.textContent = authMessage(err);
    }
  };
  $('#login-google').addEventListener('click', () => run(() => auth.google()));
  $('#login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    run(() => auth.login(email.value.trim(), password.value));
  });
  $('#login-reset').addEventListener('click', () =>
    run(async () => {
      if (!email.value.trim()) throw { code: 'auth/invalid-email' };
      await auth.reset(email.value.trim());
      toast('Link zum Zurücksetzen ist unterwegs');
    })
  );
}

const hideLogin = () => {
  loginHost.hidden = true;
  loginHost.innerHTML = '';
};

async function start() {
  if (params.has('demo') || !isConfigured() || params.has('lokal')) {
    attach(createDemo());
    return;
  }
  loginHost.hidden = false;
  loginHost.innerHTML = '<div class="login"><div class="login-logo">A</div><p class="sub">Verbinde …</p></div>';
  try {
    services = await connectFirebase();
    auth = await createAuth(services.auth);
    auth.onChange(async (u) => {
      user = u;
      if (!u) {
        stops.forEach((s) => s());
        stops = [];
        call?.close();
        cloud?.close?.();
        cloud = null;
        showLogin();
        return;
      }
      hideLogin();
      attach(await createCloud({ db: services.db, uid: u.uid }));
    });
  } catch (err) {
    console.error(err);
    toast('Firebase nicht erreichbar – Vorführung');
    hideLogin();
    attach(createDemo());
  }
}

if (pushSupported() && Notification.permission !== 'granted') {
  pushState = 'off';
  localStorage.removeItem('arthur.push');
}
start();
