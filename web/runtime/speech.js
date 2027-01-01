// 朗讀和語音輸入：用瀏覽器內建的 Web Speech API，介面跟 artifact 的 tts / dictation 一樣。
const err = (code, message) => Object.assign(new Error(message || code), { code });
const fullLang = (l) => (/^en/i.test(l) ? "en-US" : "zh-TW");

export function makeTts() {
  if (!("speechSynthesis" in self)) return null;
  const subs = new Set();
  let pending = 0;
  const emit = (state) => subs.forEach((f) => { try { f({ state }); } catch {} });
  const voiceFor = (lang) => {
    const vs = speechSynthesis.getVoices();
    return vs.find((v) => v.lang === lang) || vs.find((v) => v.lang.replace("_", "-").startsWith(lang.slice(0, 2)));
  };
  return {
    async add(items) {
      for (const it of items || []) {
        if (!it?.text) continue;
        const u = new SpeechSynthesisUtterance(it.text);
        u.lang = fullLang(it.language || "zh-TW");
        const v = voiceFor(u.lang);
        if (v) u.voice = v;
        pending++;
        u.onstart = () => emit("speaking");
        u.onend = u.onerror = () => { pending = Math.max(0, pending - 1); if (!pending) emit("idle"); };
        speechSynthesis.speak(u);
      }
    },
    onState(cb) { subs.add(cb); return () => subs.delete(cb); },
    async stop() { pending = 0; speechSynthesis.cancel(); emit("idle"); },
  };
}

// getLang：回傳 "zh-TW" 或 "en-US"，每次開始收音時決定
export function makeDictation(getLang) {
  const SR = self.SpeechRecognition || self.webkitSpeechRecognition;
  if (!SR) return null;
  const subs = { partial: new Set(), final: new Set(), state: new Set() };
  const emit = (k, v) => subs[k].forEach((f) => { try { f(v); } catch {} });
  let rec = null;
  let stopWaiters = [];
  return {
    onPartial(cb) { subs.partial.add(cb); },
    onFinal(cb) { subs.final.add(cb); },
    onState(cb) { subs.state.add(cb); },
    // 一定要在使用者點擊的當下呼叫（瀏覽器的規定），所以這裡不 await 任何東西就直接 start
    start() {
      if (rec) return Promise.reject(err("busy"));
      return new Promise((resolve, reject) => {
        const r = new SR();
        rec = r;
        r.lang = fullLang(getLang?.() || "zh-TW");
        r.continuous = true;
        r.interimResults = true;
        let started = false;
        r.onstart = () => { started = true; emit("state", { state: "listening" }); resolve(); };
        r.onresult = (ev) => {
          let interim = "";
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const res = ev.results[i];
            if (res.isFinal) emit("final", { text: res[0].transcript.trim() });
            else interim += res[0].transcript;
          }
          emit("partial", { text: interim.trim() });
        };
        r.onerror = (ev) => {
          if (started) return;
          rec = null;
          emit("state", { state: "idle" });
          const code = ev.error === "not-allowed" || ev.error === "service-not-allowed" ? "not_granted" : ev.error || "failed";
          reject(err(code));
        };
        r.onend = () => {
          rec = null;
          if (!started) reject(err("failed"));
          emit("state", { state: "idle" });
          stopWaiters.forEach((f) => f());
          stopWaiters = [];
        };
        try { r.start(); } catch (e) { rec = null; reject(err("failed", e.message)); }
      });
    },
    // 等最後一段辨識結果送出、收音真的結束才算完成
    stop() {
      if (!rec) return Promise.resolve();
      return new Promise((resolve) => { stopWaiters.push(resolve); rec.stop(); });
    },
  };
}
