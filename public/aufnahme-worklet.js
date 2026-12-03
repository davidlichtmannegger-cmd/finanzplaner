// Läuft im Audio-Thread und reicht Blöcke von 30 ms weiter (egal, mit welcher Abtastrate das Gerät aufnimmt).
class Aufnahme extends AudioWorkletProcessor {
  constructor() {
    super();
    this.puffer = new Float32Array(Math.round(sampleRate * 0.03));
    this.voll = 0;
  }

  process(eingaenge) {
    const kanal = eingaenge[0]?.[0];
    if (!kanal) return true;
    for (const wert of kanal) {
      this.puffer[this.voll++] = wert;
      if (this.voll === this.puffer.length) {
        this.port.postMessage(this.puffer.slice());
        this.voll = 0;
      }
    }
    return true;
  }
}

registerProcessor('aufnahme', Aufnahme);
