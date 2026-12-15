// Init script, runs before the userscript: a stand-in for the browser's
// on-device speech recognition (see the `speech` fixture option). Tests drive
// it with window.__sr.emit(text, isFinal).
(() => {
  const mode = window.__srMode;
  delete window.__srMode;
  if (mode === 'missing') {
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
    window.SpeechRecognition = undefined;
    window.webkitSpeechRecognition = undefined;
    return;
  }
  const sr = { started: [], aborted: 0, active: null, availableCalls: [], installCalls: 0 };
  class FakeSpeechRecognition {
    static available = async (opts) => {
      sr.availableCalls.push(JSON.parse(JSON.stringify(opts)));
      return mode;
    };
    static install = async () => {
      sr.installCalls++;
      return true;
    };
    constructor() {
      this.lang = '';
      this.continuous = false;
      this.interimResults = false;
      this.processLocally = false;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
    }
    start(track) {
      sr.started.push({ kind: track?.kind ?? null, lang: this.lang, processLocally: this.processLocally });
      sr.active = this;
    }
    stop() {
      this.abort();
    }
    abort() {
      sr.aborted++;
      if (sr.active === this) sr.active = null;
    }
  }
  sr.emit = (text, isFinal) => {
    const r = sr.active;
    if (!r || typeof r.onresult !== 'function') return false;
    const result = Object.assign([{ transcript: text, confidence: 1 }], { isFinal });
    r.onresult({ resultIndex: 0, results: [result] });
    return true;
  };
  window.SpeechRecognition = FakeSpeechRecognition;
  window.webkitSpeechRecognition = FakeSpeechRecognition;
  window.__sr = sr;
})();
