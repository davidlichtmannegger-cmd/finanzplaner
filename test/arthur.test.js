import test from 'node:test';
import assert from 'node:assert/strict';
import { financeSummary, isOnline, sinceText, arthurCard, greeting, ONLINE_MS } from '../src/arthur.js';

test('Zusammenfassung enthält nur Zahlen, Texte und null', () => {
  const s = financeSummary({ balance: 485.004, nextGoal: { name: 'PS5', kosten: 1000, fortschritt: 0.48512, datum: '2026-12-28' }, nextPayday: { datum: '2026-12-15', betrag: 500 }, level: { level: 3 }, streak: 4 }, '2026-12-03T10:00:00Z');
  assert.deepEqual(s.naechstesZiel, { name: 'PS5', kosten: 1000, fortschritt: 0.485, termin: '2026-12-28' });
  assert.equal(s.gespart, 485);
  assert.equal(s.naechsterZahltag.name, 'Zahltag');
  assert.equal(JSON.stringify(financeSummary({ balance: 0, nextGoal: null, nextPayday: null }, 'x')).includes('undefined'), false);
  assert.equal(financeSummary({ balance: 0 }, 'x').naechstesZiel, null);
});

test('Online heißt: letzte Meldung höchstens drei Minuten her', () => {
  const jetzt = Date.parse('2026-12-03T12:00:00Z');
  assert.equal(isOnline({ zeit: '2026-12-03T11:58:00Z' }, jetzt), true);
  assert.equal(isOnline({ zeit: new Date(jetzt - ONLINE_MS - 1000).toISOString() }, jetzt), false);
  assert.equal(isOnline(null, jetzt), false);
  assert.equal(sinceText({ zeit: '2026-12-03T10:00:00Z' }, jetzt), 'vor 2 Std.');
  assert.equal(sinceText(null, jetzt), 'noch nie');
});

test('Arthur-Karte zeigt Stand, maskiert Text und kennt den Ausfall', () => {
  const jetzt = Date.parse('2026-12-03T12:00:00Z');
  const status = { zeit: '2026-12-03T11:59:00Z', arbeit: { woche: '2026-KW49', gesamt: '<b>?</b>', offen: ['Mo', 'Di'] }, kosten: { heuteEur: 0.05, guthabenEur: 9.5 }, sprache: true };
  const an = arthurCard(status, jetzt);
  assert.match(an, /läuft/); assert.match(an, /hört zu/); assert.match(an, /&lt;b&gt;/); assert.doesNotMatch(an, /<b>\?<\/b>/);
  assert.match(arthurCard({ ...status, zeit: '2026-12-03T08:00:00Z' }, jetzt), /zuletzt vor 4 Std\./);
  assert.match(arthurCard(null, jetzt), /Noch keine Verbindung/);
});

test('Begrüßung nach Tageszeit', () => {
  assert.deepEqual([greeting(7), greeting(12), greeting(21)], ['Guten Morgen', 'Guten Tag', 'Guten Abend']);
});
