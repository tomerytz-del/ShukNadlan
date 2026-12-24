/* הקול של השיחה החיה (assets/crm-live.js): מהקצב של המכשיר לקצב ש-ElevenLabs מבקשת, PCM של 16 ביט.
   מסנן לפני הדילול: בלעדיו תדרים מעל 8kHz ("ס", "ש") מתקפלים לתוך הדיבור ופוגעים בתמלול. */
const HALF = 24, PHASES = 32;   // דגימות פלט לכל צד, וחלקי דגימה בטבלה

class LiveMic extends AudioWorkletProcessor {
  constructor({ processorOptions: { rate } }){
    super();
    this.step = sampleRate / rate;
    const cut = Math.min(1, 1 / this.step) * .96;
    this.reach = Math.ceil(HALF * Math.max(1, this.step));
    this.table = Array.from({ length: PHASES }, (_, p) => {
      const taps = Float32Array.from({ length: this.reach * 2 }, (_, i) => {
        const x = i - this.reach + 1 - p / PHASES, t = Math.PI * x * cut;
        return Math.abs(x) >= this.reach ? 0 : (t ? Math.sin(t) / t : 1) * (.5 + .5 * Math.cos(Math.PI * x / this.reach));
      });
      const sum = taps.reduce((a, v) => a + v, 0);
      return taps.map(v => v / sum);
    });
    this.buf = new Float32Array(this.reach * 2);
    this.at = this.reach;
    this.out = new Int16Array(Math.round(rate / 40));   // 25ms, כמו ה-SDK
    this.n = 0;
  }
  process([input]){
    const block = input[0];
    if (!block) return true;   // אין מיקרופון מחובר: לא שולחים
    const joined = new Float32Array(this.buf.length + block.length);
    joined.set(this.buf);
    joined.set(block, this.buf.length);
    for (; Math.floor(this.at) + this.reach < joined.length; this.at += this.step){
      const i = Math.floor(this.at), taps = this.table[Math.floor((this.at - i) * PHASES)];
      let v = 0;
      for (let k = 0; k < taps.length; k++) v += joined[i - this.reach + 1 + k] * taps[k];
      this.out[this.n++] = Math.max(-1, Math.min(1, v)) * 32767;
      if (this.n === this.out.length){ this.port.postMessage(this.out.slice()); this.n = 0; }
    }
    const drop = Math.max(0, Math.floor(this.at) - this.reach);
    this.buf = joined.slice(drop);
    this.at -= drop;
    return true;
  }
}
registerProcessor('live-mic', LiveMic);
