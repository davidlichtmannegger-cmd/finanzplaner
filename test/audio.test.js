import test from 'node:test';
import assert from 'node:assert/strict';
import { listener, resample, wav, toBase64, SETTINGS } from '../src/audio.js';

const block = (amp) => Float32Array.from({ length: 480 }, (_, i) => amp * Math.sin(i / 3));

test('Ein Satz wird erst nach der Stille zurückgegeben, mit Vorlauf', () => {
  const l = listener();
  const sentences = [];
  for (const [amp, n] of [[0.001, 40], [0.2, 40], [0.001, 40], [0.2, 4], [0.001, 40]]) {
    for (let i = 0; i < n; i++) {
      const r = l.block(block(amp));
      if (r) sentences.push(r.length / 480 * SETTINGS.blockMs / 1000);
    }
  }
  assert.equal(sentences.length, 1);
  assert.ok(sentences[0] > 1.2 && sentences[0] < 2.6, `Länge ${sentences[0]}`);
});

test('Kurze Einbrüche im Wort verzögern den Beginn nur', () => {
  const l = listener({ ...SETTINGS, startBlocks: 8, threshold: 0.04 });
  for (let i = 0; i < 20; i++) l.block(block(0.002));
  for (let i = 0; i < 40 && !l.speaking(); i++) l.block(block(i % 7 === 0 ? 0.03 : 0.2));
  assert.equal(l.speaking(), true);
});

test('Unterbrechen übergibt die bisherigen Blöcke an den normalen Zuhörer', () => {
  const unter = listener({ ...SETTINGS, startBlocks: 6, threshold: 0.04, preRollMs: 1500 });
  const normal = listener();
  for (let i = 0; i < 20; i++) unter.block(block(0.002));
  let n = 0;
  while (!unter.speaking() && n++ < 40) unter.block(block(0.2));
  normal.resume(unter.take());
  let done = null;
  for (let i = 0; i < 80 && !done; i++) done = normal.block(block(i < 10 ? 0.2 : 0.001));
  assert.ok(done && done.length > 480 * 10);
  assert.equal(unter.speaking(), false);
});

test('Umrechnen auf 16 kHz und WAV-Kopf stimmen', () => {
  const eingang = Float32Array.from({ length: 48000 }, (_, i) => Math.sin(i / 20));
  const aus = resample(eingang, 48000);
  assert.equal(aus.length, 16000);
  const bytes = wav(aus);
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'RIFF');
  assert.equal(new DataView(bytes.buffer).getUint32(24, true), 16000);
  assert.equal(bytes.length, 44 + 32000);
  assert.equal(atob(toBase64(bytes)).length, bytes.length);
});
