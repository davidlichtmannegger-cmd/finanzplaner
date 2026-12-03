// Sprache am Handy: erkennt, wann David spricht, und macht daraus ein kleines WAV (16 kHz, mono).
export const RATE = 16000;

export const SETTINGS = {
  blockMs: 30,
  threshold: 0.012, // Mindestlautstärke (RMS), darunter ist es still
  overNoise: 3, // so viel lauter als das Grundrauschen
  startBlocks: 3,
  silenceMs: 700, // so lange Stille beendet einen Satz
  preRollMs: 300,
  minMs: 350,
  maxMs: 12000
};

export function loudness(block) {
  let sum = 0;
  for (const v of block) sum += v * v;
  return Math.sqrt(sum / (block.length || 1));
}

// Nimmt Blöcke entgegen. block() gibt am Ende eines Satzes dessen Ton zurück, sonst null.
export function listener(e = SETTINGS) {
  let noise = 0.003;
  let preRoll = [];
  let sentence = null;
  let loud = 0;
  let quiet = 0;
  let spoken = 0;

  function reset() {
    preRoll = [];
    sentence = null;
    loud = quiet = spoken = 0;
  }

  function block(data) {
    const level = loudness(data);
    const isLoud = level > Math.max(e.threshold, noise * e.overNoise);
    if (!sentence) {
      if (!isLoud) noise = noise * 0.95 + level * 0.05;
      preRoll.push(data);
      if (preRoll.length > Math.ceil(e.preRollMs / e.blockMs)) preRoll.shift();
      // Kurze Einbrüche mitten im Wort setzen nichts zurück, sie kosten nur einen Punkt.
      loud = isLoud ? loud + 1 : Math.max(0, loud - 1);
      if (loud >= e.startBlocks) {
        sentence = [...preRoll];
        spoken = loud * e.blockMs;
        quiet = 0;
      }
      return null;
    }
    sentence.push(data);
    quiet = isLoud ? 0 : quiet + e.blockMs;
    if (isLoud) spoken += e.blockMs;
    const duration = sentence.length * e.blockMs;
    if (quiet < e.silenceMs && duration < e.maxMs) return null;
    const done = spoken >= e.minMs ? join(sentence) : null;
    if (duration >= e.maxMs) noise = Math.max(noise, level / 2);
    reset();
    return done;
  }

  // Mitten im Satz erkannt (Unterbrechen): bisherige Blöcke an den normalen Zuhörer übergeben
  const take = () => {
    const blocks = sentence || [];
    reset();
    return blocks;
  };
  const resume = (blocks) => {
    sentence = [...blocks];
    loud = e.startBlocks;
    spoken = blocks.length * e.blockMs;
    quiet = 0;
  };

  return { block, reset, take, resume, speaking: () => Boolean(sentence) };
}

function join(blocks) {
  const all = new Float32Array(blocks.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of blocks) {
    all.set(b, at);
    at += b.length;
  }
  return all;
}

// Auf 16 kHz bringen (Handys nehmen meist mit 44,1 oder 48 kHz auf)
export function resample(data, from, to = RATE) {
  if (from === to) return data;
  const n = Math.floor((data.length * to) / from);
  const out = new Float32Array(n);
  const ratio = from / to;
  for (let i = 0; i < n; i++) {
    const start = i * ratio;
    const end = Math.min(data.length, start + ratio);
    // Mittelwert über das abgedeckte Stück: einfach und ohne hörbares Aliasing für Sprache
    let sum = 0;
    let count = 0;
    for (let j = Math.floor(start); j < Math.ceil(end); j++, count++) sum += data[j];
    out[i] = count ? sum / count : data[Math.min(data.length - 1, Math.floor(start))];
  }
  return out;
}

// 16-bit-Mono-WAV
export function wav(samples, rate = RATE) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Uint8Array(buffer);
}

export function toBase64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

// Eine Sekunde Stille: schaltet auf dem iPhone das Abspielen frei (muss nach einem Fingertipp laufen)
export const SILENCE = `data:audio/wav;base64,${toBase64(wav(new Float32Array(160)))}`;
