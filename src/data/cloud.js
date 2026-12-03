// Die Verbindung zu Arthur: alles läuft über Firestore unter users/<uid>/. Der PC lauscht und antwortet.
//   arthur/status      Arthurs Stand (schreibt der PC)
//   arthur/finanzen    Zusammenfassung der Finanzen (schreibt diese App)
//   arthurChat         Gespräch per Text
//   arthurRpc          Anfragen an den PC (Arbeit, Fernseher …), die Antwort steht im Dokument
//   arthurGeraete      Push-Adresse dieses Handys
//   arthurAnruf/aktuell, Unterliste zuege   der Anruf
const FINANCE = ['income', 'savingsRules', 'goals', 'ledger'];
const RPC_TIMEOUT_MS = 20000;

export async function createCloud({ db, uid }) {
  const fs = await import('firebase/firestore');
  const base = (...parts) => fs.doc(db, 'users', uid, ...parts);
  const coll = (...parts) => fs.collection(db, 'users', uid, ...parts);
  const unsubs = new Set();
  const keep = (u) => {
    unsubs.add(u);
    return () => {
      unsubs.delete(u);
      u();
    };
  };

  return {
    mode: 'cloud',

    // Finanzen nur lesen: aus den vorhandenen Sammlungen
    watchFinance(cb) {
      const state = { profile: null, ...Object.fromEntries(FINANCE.map((c) => [c, []])) };
      const loaded = new Set();
      const emit = () => loaded.size === FINANCE.length + 1 && cb(structuredClone(state));
      const stops = [
        fs.onSnapshot(base(), (s) => {
          state.profile = s.data() || null;
          loaded.add('profile');
          emit();
        }, () => cb(null)),
        ...FINANCE.map((c) =>
          fs.onSnapshot(coll(c), (s) => {
            state[c] = s.docs.map((d) => ({ ...d.data(), id: d.id }));
            loaded.add(c);
            emit();
          }, () => cb(null))
        )
      ];
      return keep(() => stops.forEach((s) => s()));
    },

    watchDoc: (name, cb) => keep(fs.onSnapshot(base('arthur', name), (s) => cb(s.exists() ? s.data() : null), () => cb(null))),
    writeDoc: (name, value) => fs.setDoc(base('arthur', name), value),

    // Chat
    watchChat(cb) {
      const q = fs.query(coll('arthurChat'), fs.orderBy('zeit', 'desc'), fs.limit(60));
      return keep(fs.onSnapshot(q, (s) => cb(s.docs.map((d) => ({ ...d.data(), id: d.id })).reverse())));
    },
    sendChat: (fields) => fs.addDoc(coll('arthurChat'), { von: 'david', zeit: Date.now(), status: 'neu', ...fields }),

    // Anfrage an den PC und warten auf die Antwort
    rpc(request, timeoutMs = RPC_TIMEOUT_MS) {
      return new Promise((resolve, reject) => {
        let stop = () => {};
        const timer = setTimeout(() => {
          stop();
          reject(new Error('Arthur antwortet nicht. Ist der PC an?'));
        }, timeoutMs);
        fs.addDoc(coll('arthurRpc'), { ...request, status: 'neu', zeit: Date.now() })
          .then((ref) => {
            stop = fs.onSnapshot(ref, (s) => {
              const d = s.data();
              if (d?.status !== 'fertig') return;
              clearTimeout(timer);
              stop();
              try {
                const answer = JSON.parse(d.antwort);
                fs.deleteDoc(ref).catch(() => {});
                answer.code >= 400 ? reject(new Error(answer.daten?.text || `Fehler ${answer.code}`)) : resolve(answer.daten);
              } catch (e) {
                reject(e);
              }
            });
          })
          .catch((e) => {
            clearTimeout(timer);
            reject(e);
          });
      });
    },

    // Push-Adresse dieses Handys
    saveDevice: (token) => fs.setDoc(base('arthurGeraete', token.slice(-24).replace(/[^\w-]/g, '_')), { token, name: navigator.platform || 'Handy', zeit: Date.now() }),

    // Anruf
    watchCall: (cb) => keep(fs.onSnapshot(base('arthurAnruf', 'aktuell'), (s) => cb(s.exists() ? s.data() : null), () => cb(null))),
    setCall: (patch) => fs.updateDoc(base('arthurAnruf', 'aktuell'), patch),
    startCall: () => fs.setDoc(base('arthurAnruf', 'aktuell'), { id: Date.now().toString(36), status: 'angenommen', von: 'david', grund: '', seit: Date.now(), n: 0 }),
    watchTurns(cb) {
      // Nur Arthurs Sprachstücke; die Reihenfolge ordnet der Anruf nach dem Feld n
      const q = fs.query(coll('arthurAnruf', 'aktuell', 'zuege'), fs.where('von', '==', 'arthur'));
      return keep(fs.onSnapshot(q, (s) => s.docChanges().forEach((c) => c.type === 'added' && cb({ ...c.doc.data(), id: c.doc.id }))));
    },
    async sendTurn(audio) {
      const ref = await fs.addDoc(coll('arthurAnruf', 'aktuell', 'zuege'), { von: 'david', status: 'neu', audio, zeit: Date.now() });
      return ref.id;
    },

    close: () => [...unsubs].forEach((u) => u())
  };
}

// Vorführung ohne Firebase (?lokal): Arthur antwortet aus einer Handvoll Beispiele
export function createDemo() {
  const listeners = new Set();
  let chat = [{ id: 'a0', von: 'arthur', text: 'Guten Abend, Sir. Womit kann ich dienen?', zeit: Date.now() - 60000, status: 'fertig' }];
  const emit = () => listeners.forEach((cb) => cb([...chat]));
  const status = {
    zeit: new Date().toISOString(),
    arbeit: { woche: '2026-KW49', gesamt: '?', offen: ['Mo: Baustelle fehlt', 'Di: Baustelle fehlt'] },
    kosten: { heuteEur: 0.05, guthabenEur: 9.42, limitEur: 1, api: true },
    sprache: true
  };
  const weeks = [
    { montag: '2026-11-30', woche: '2026-KW49', gesamt: '?', luecken: ['Mo: Baustelle fehlt', 'Di: Baustelle fehlt'] },
    { montag: '2026-11-23', woche: '2026-KW48', gesamt: '42,5 h', luecken: [] }
  ];
  return {
    mode: 'demo',
    watchFinance: (cb) => {
      cb(null);
      return () => {};
    },
    watchDoc: (name, cb) => {
      cb(name === 'status' ? status : null);
      return () => {};
    },
    writeDoc: async () => {},
    watchChat: (cb) => {
      listeners.add(cb);
      cb([...chat]);
      return () => listeners.delete(cb);
    },
    async sendChat({ text }) {
      chat.push({ id: `d${chat.length}`, von: 'david', text, zeit: Date.now(), status: 'neu' });
      emit();
      setTimeout(() => {
        chat.forEach((m) => (m.status = 'fertig'));
        chat.push({ id: `a${chat.length}`, von: 'arthur', text: `Sehr wohl, Sir. (Vorführung) Sie sagten: „${text}“.`, zeit: Date.now(), status: 'fertig' });
        emit();
      }, 700);
    },
    rpc: async (req) => (req.art === 'arbeit' && req.pfad === '/api/arbeit/wochen' ? weeks : { ok: true }),
    saveDevice: async () => {},
    watchCall: (cb) => {
      cb(null);
      return () => {};
    },
    setCall: async () => {},
    startCall: async () => {},
    watchTurns: () => () => {},
    sendTurn: async () => 'x',
    close() {}
  };
}
