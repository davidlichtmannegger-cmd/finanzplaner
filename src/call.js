// Anruf mit Arthur. Das Handy nimmt auf (Mikrofon, Satzerkennung) und schickt jeden Satz als kleines WAV über Firestore
// an den PC; Arthurs Antwort kommt als Sprachstücke zurück und wird der Reihe nach abgespielt.
// Wer dazwischenredet, stoppt Arthur: der PC bricht seine Antwort ab, sobald der neue Satz ankommt.
import { SETTINGS, SILENCE, listener, loudness, resample, wav, toBase64, RATE } from './audio.js';

const MIC_CHECK_MS = 20000; // so lange darf das Mikrofon völlig still bleiben, bevor die App es meldet

// Lautstärke und Tempo stellt David auf der Seite „Mehr“ ein
export const voiceSettings = () => ({
  volume: Math.min(1, Math.max(0.1, Number(localStorage.getItem('arthur.volume')) || 1)),
  tempo: Math.min(1.4, Math.max(0.7, Number(localStorage.getItem('arthur.tempo')) || 1))
});

const RING_MAX_MS = 60000; // so lange darf ein Anruf klingeln
const GAP_WAIT_MS = 1500; // so lange wird auf ein fehlendes Sprachstück gewartet
const NO_ANSWER_MS = 45000; // so lange darf Arthur auf einen Satz schweigen, bevor die App es meldet

export function createCall({ cloud, onState }) {
  const hear = listener();
  // Beim Sprechen von Arthur hört nur der Unterbrecher mit höherer Schwelle zu
  const interrupter = listener({ ...SETTINGS, threshold: 0.04, startBlocks: 6, preRollMs: 1500 });
  const tone = new Audio();

  let state = 'idle'; // idle | ringing | connecting | live
  let callId = null;
  let handled = null; // zuletzt behandelter Anruf (damit er nicht doppelt klingelt)
  let round = 'start'; // auf welche Runde Arthurs Stücke gehören
  let stream = null;
  let ctx = null;
  let queue = new Map(); // n -> Stück
  let nextN = 1;
  let playing = false;
  let waiting = null;
  let busy = false; // Satz wird gerade gesendet
  let caption = '';
  let listening = false; // Arthur hat zu Ende gesprochen
  let unsubs = [];
  let silenceTimer = null;
  let micTimer = null;
  let maxLevel = 0;

  const set = (next, extra = {}) => {
    state = next;
    onState({ state, caption, listening, ...extra });
  };

  // ----- Abspielen -----
  function pump() {
    if (playing) return;
    const item = queue.get(nextN);
    if (!item) {
      // Fehlt ein Stück (Sprung in der Zählung), nach kurzer Zeit weitermachen
      if (queue.size && !waiting) {
        waiting = setTimeout(() => {
          waiting = null;
          const smallest = Math.min(...queue.keys());
          if (smallest > nextN) {
            nextN = smallest;
            pump();
          }
        }, GAP_WAIT_MS);
      }
      return;
    }
    queue.delete(nextN++);
    if (item.art === 'ende') {
      listening = true;
      set(state);
      return pump();
    }
    if (!item.audio) {
      // „verbinde“: Arthur lädt noch seine Stimme
      if (item.art === 'verbinde') {
        caption = item.text || caption;
        set(state);
      }
      return pump();
    }
    playing = true;
    listening = false;
    caption = item.text || caption;
    set(state);
    tone.onended = tone.onerror = () => {
      playing = false;
      pump();
    };
    const { volume, tempo } = voiceSettings();
    tone.volume = volume;
    tone.playbackRate = tempo;
    tone.preservesPitch = true;
    tone.src = `data:audio/wav;base64,${item.audio}`;
    tone.playbackRate = tempo; // manche Browser setzen es beim Laden zurück
    tone.play().catch(() => {
      playing = false;
      pump();
    });
  }

  function stopPlaying() {
    queue = new Map();
    playing = false;
    tone.onended = tone.onerror = null;
    tone.pause();
  }

  function onTurn(item) {
    // Stücke aus alten Runden (abgebrochene Antworten) werden nicht mehr gespielt
    if (item.auf !== round) return;
    clearTimeout(silenceTimer);
    queue.set(item.n, item);
    pump();
  }

  // ----- Aufnehmen -----
  async function openMic() {
    // Auf dem iPhone muss das Abspielen nach einem Fingertipp freigeschaltet werden
    tone.src = SILENCE;
    await tone.play().catch(() => {});
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    ctx = new AudioContext();
    await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}aufnahme-worklet.js`);
    const node = new AudioWorkletNode(ctx, 'aufnahme');
    node.port.onmessage = ({ data }) => onBlock(data);
    ctx.createMediaStreamSource(stream).connect(node);
    await ctx.resume();
  }

  function onBlock(data) {
    if (state !== 'live') return;
    maxLevel = Math.max(maxLevel, loudness(data));
    // Arthur spricht: nur der Unterbrecher lauscht
    if (playing || queue.size) {
      interrupter.block(data);
      if (interrupter.speaking()) {
        stopPlaying();
        hear.resume(interrupter.take());
        listening = true;
        set(state);
      }
      return;
    }
    interrupter.reset();
    const sentence = hear.block(data);
    if (sentence) send(sentence);
  }

  async function send(samples) {
    if (busy) return;
    busy = true;
    try {
      const audio = toBase64(wav(resample(samples, ctx.sampleRate, RATE)));
      round = await cloud.sendTurn(audio);
      // Kommt keine Antwort, soll es nicht stumm weiterlaufen
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => {
        if (state === 'live' && !queue.size && !playing && !listening) set(state, { error: 'Arthur antwortet nicht. Ist der PC noch an? Legen Sie auf und rufen Sie neu an.' });
      }, NO_ANSWER_MS);
      queue = new Map();
      nextN = 1;
      listening = false;
      caption = '';
      set(state, { sending: true });
    } catch (e) {
      set(state, { error: e.message });
    } finally {
      busy = false;
    }
  }

  // ----- Ablauf -----
  async function begin() {
    set('connecting');
    try {
      await openMic();
    } catch (e) {
      await cloud.setCall({ status: 'beendet' }).catch(() => {});
      return finish(`Mikrofon: ${e.message}`);
    }
    nextN = 1;
    round = 'start';
    queue = new Map();
    unsubs.push(cloud.watchTurns(onTurn));
    set('live');
    // Bleibt das Mikrofon völlig still, ist es vermutlich stumm geschaltet oder das falsche
    maxLevel = 0;
    clearTimeout(micTimer);
    micTimer = setTimeout(() => {
      if (state === 'live' && maxLevel < 0.004) set(state, { error: 'Ich höre nichts, Sir. Ist das Mikrofon stumm geschaltet?' });
    }, MIC_CHECK_MS);
  }

  function finish(error) {
    unsubs.forEach((u) => u());
    unsubs = [];
    clearTimeout(silenceTimer);
    clearTimeout(micTimer);
    clearTimeout(waiting);
    waiting = null;
    stopPlaying();
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close().catch(() => {});
    stream = ctx = null;
    hear.reset();
    interrupter.reset();
    caption = '';
    listening = false;
    callId = null;
    set('idle', { error });
  }

  const stopWatching = cloud.watchCall((doc) => {
    // Der Anruf wurde auf dem PC gelöscht (Neustart, Aufräumen): nicht im Anruf-Bildschirm hängen bleiben
    if (!doc) {
      if (state === 'live' || state === 'connecting') finish('Der Anruf wurde vom PC beendet.');
      return;
    }
    const fresh = Date.now() - (doc.seit || 0) < RING_MAX_MS;
    if (doc.status === 'klingelt' && state === 'idle' && fresh && doc.id !== handled) {
      handled = doc.id;
      callId = doc.id;
      set('ringing', { reason: doc.grund || '' });
    } else if (doc.status === 'klingelt' && state === 'ringing' && !fresh) {
      finish();
    } else if (['beendet', 'abgelehnt', 'verpasst'].includes(doc.status) && doc.id === callId && state !== 'idle') {
      finish(doc.status === 'verpasst' ? 'Verpasst' : '');
    }
  });

  return {
    state: () => state,
    // Eingehend: annehmen oder ablehnen
    async accept() {
      if (state !== 'ringing') return;
      await cloud.setCall({ status: 'angenommen' });
      await begin();
    },
    async decline() {
      if (state !== 'ringing') return;
      await cloud.setCall({ status: 'abgelehnt' }).catch(() => {});
      finish();
    },
    // Ausgehend: Arthur anrufen
    async dial() {
      if (state !== 'idle') return;
      await cloud.startCall();
      // Die eigene Anwahl nicht als eingehenden Anruf behandeln
      set('connecting');
      await begin();
      // Meldet sich der PC nicht, nach kurzer Zeit aufgeben
      setTimeout(() => {
        if (state === 'live' && nextN === 1 && !queue.size && round === 'start') {
          cloud.setCall({ status: 'beendet' }).catch(() => {});
          finish('Arthur antwortet nicht. Ist der PC an?');
        }
      }, 15000);
    },
    async hangup() {
      if (state === 'idle') return;
      await cloud.setCall({ status: 'beendet' }).catch(() => {});
      finish();
    },
    close() {
      stopWatching();
      finish();
    }
  };
}
