/* =============================================================================
 * voice.js — 語音教學引擎 (Web Speech API, zh-TW)
 * -----------------------------------------------------------------------------
 * - 長文自動切句：避開 Chrome 單句超過 ~15 秒會被截斷的問題
 * - 字幕事件：每唸一句就發出 caption 事件，供畫面顯示同步字幕
 * - 暫停 / 繼續：以「取消後從目前句子重唸」實作，避開 Android Chrome pause() 失效
 * - 看門狗計時：瀏覽器沒有任何語音時，課程仍會依估算時間自動前進
 * - 設定（開關、語速、音調、指定語音、字幕）存在 localStorage
 * ========================================================================== */
(function (global) {
  'use strict';

  const LS_KEY = 'switchlab.voice.v1';
  const synth = 'speechSynthesis' in global ? global.speechSynthesis : null;
  const listeners = {};

  const defaults = { enabled: true, rate: 1.0, pitch: 1.0, voiceURI: '', captions: true };
  const settings = Object.assign({}, defaults, readSettings());

  let voices = [];
  let zhVoices = [];
  let session = null; // { chunks, i, opts, resolve, paused }
  let unlocked = false;

  function readSettings() {
    try {
      return JSON.parse(global.localStorage.getItem(LS_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  function saveSettings() {
    try {
      global.localStorage.setItem(LS_KEY, JSON.stringify(settings));
    } catch (e) { /* private mode */ }
  }

  function on(type, fn) {
    (listeners[type] = listeners[type] || []).push(fn);
  }

  function emit(type, detail) {
    (listeners[type] || []).forEach((fn) => {
      try { fn(detail || {}); } catch (e) { /* listener error */ }
    });
  }

  // ---------------------------------------------------------------------------
  // 語音清單：台灣中文優先，其次香港、其他中文；名稱含 Natural / Online / Google 者優先
  // ---------------------------------------------------------------------------
  function voiceScore(v) {
    let s = 0;
    if (/zh[-_]TW|cmn[-_]Hant[-_]TW/i.test(v.lang)) s += 100;
    else if (/zh[-_]HK|yue/i.test(v.lang)) s += 60;
    else if (/^(zh|cmn)/i.test(v.lang)) s += 40;
    if (/natural|online|neural/i.test(v.name)) s += 20;
    if (/google/i.test(v.name)) s += 10;
    if (v.localService) s += 2;
    return s;
  }

  function refreshVoices() {
    if (!synth) return;
    voices = synth.getVoices() || [];
    zhVoices = voices
      .filter((v) => /^(zh|cmn|yue)/i.test(v.lang))
      .sort((a, b) => voiceScore(b) - voiceScore(a));
    emit('voices', { voices: zhVoices });
  }

  if (synth) {
    refreshVoices();
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', refreshVoices);
    } else {
      synth.onvoiceschanged = refreshVoices;
    }
  }

  function pickVoice() {
    if (settings.voiceURI) {
      const chosen = voices.find((v) => v.voiceURI === settings.voiceURI);
      if (chosen) return chosen;
    }
    return zhVoices[0] || null;
  }

  // ---------------------------------------------------------------------------
  // 切句：依句號／問號／驚嘆號／分號切開，過長的句子再以逗號切
  // ---------------------------------------------------------------------------
  function splitSentences(text) {
    const clean = String(text).replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const raw = clean.match(/[^。！？；!?;]+[。！？；!?;]*/g) || [clean];
    const out = [];
    raw.forEach((piece) => {
      let p = piece.trim();
      while (p.length > 80) {
        let cut = Math.max(p.lastIndexOf('，', 80), p.lastIndexOf('、', 80), p.lastIndexOf(',', 80));
        if (cut < 24) cut = 79;
        out.push(p.slice(0, cut + 1));
        p = p.slice(cut + 1).trim();
      }
      if (p) out.push(p);
    });
    return out;
  }

  function estimateMs(text, rate) {
    // 中文朗讀約每秒 4–5 字；預留寬鬆時間，看門狗只在「完全沒聲音」時才會觸發
    return Math.max(3500, (text.length * 360) / (rate || 1) + 2500);
  }

  function estimateSeconds(text) {
    return Math.round(String(text).replace(/\s/g, '').length / (4.3 * settings.rate));
  }

  // ---------------------------------------------------------------------------
  // 播放核心
  // ---------------------------------------------------------------------------
  function runSession(s) {
    if (session !== s || s.paused) return;
    if (s.i >= s.chunks.length) {
      session = null;
      emit('end', { label: s.opts.label });
      if (typeof s.opts.onEnd === 'function') s.opts.onEnd();
      s.resolve(true);
      return;
    }

    const idx = s.i;
    const text = s.chunks[idx];
    const rate = Math.max(0.5, Math.min(2, settings.rate * (s.opts.rate || 1)));
    const pitch = Math.max(0.5, Math.min(2, settings.pitch * (s.opts.pitch || 1)));
    let done = false;
    let watchdog = null;

    const advance = () => {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      if (session !== s || s.paused) return;
      s.i = idx + 1;
      runSession(s);
    };

    emit('caption', { text, index: idx, total: s.chunks.length, label: s.opts.label, caption: s.opts.caption !== false });

    if (!synth || !settings.enabled) {
      // 無語音環境：以估算時間模擬朗讀，讓課程與字幕依然能推進
      watchdog = setTimeout(advance, estimateMs(text, rate) * 0.55);
      return;
    }

    const u = new SpeechSynthesisUtterance(text);
    const voice = pickVoice();
    if (voice) u.voice = voice;
    u.lang = voice ? voice.lang : 'zh-TW';
    u.rate = rate;
    u.pitch = pitch;
    u.volume = 1;
    u.onend = advance;
    u.onerror = (e) => {
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) {
        done = true;
        clearTimeout(watchdog);
        return;
      }
      advance();
    };
    watchdog = setTimeout(advance, estimateMs(text, rate));
    try {
      synth.speak(u);
    } catch (e) {
      advance();
    }
  }

  /**
   * 朗讀文字。回傳 Promise：自然唸完 resolve(true)，被打斷 resolve(false)。
   * opts: { label, rate, pitch, onEnd, caption, force }
   *   force: 即使語音關閉也以「字幕＋估時」方式播放（課程模式使用）
   */
  function speak(text, opts) {
    const options = opts || {};
    const hadSession = !!session || (synth && (synth.speaking || synth.pending));
    stop(true);
    if (!text || (!settings.enabled && !options.force)) {
      return Promise.resolve(false);
    }
    const chunks = splitSentences(text);
    if (!chunks.length) return Promise.resolve(false);

    return new Promise((resolve) => {
      const s = { chunks, i: 0, opts: options, resolve, paused: false };
      session = s;
      emit('start', { label: options.label, total: chunks.length });
      // Chrome：cancel() 後立即 speak() 偶爾會被吞掉，稍微延遲
      if (hadSession) setTimeout(() => runSession(s), 80);
      else runSession(s);
    });
  }

  function stop(silent) {
    const s = session;
    session = null;
    if (synth) {
      try { synth.cancel(); } catch (e) { /* ignore */ }
    }
    if (s) s.resolve(false);
    if (!silent) emit('stop', {});
  }

  function pause() {
    if (!session || session.paused) return;
    session.paused = true;
    if (synth) {
      try { synth.cancel(); } catch (e) { /* ignore */ }
    }
    emit('pause', { label: session.opts.label });
  }

  function resume() {
    if (!session || !session.paused) return;
    session.paused = false;
    emit('resume', { label: session.opts.label });
    const s = session;
    setTimeout(() => runSession(s), 60);
  }

  // iOS Safari 需在使用者手勢中先唸一次，之後程式觸發的語音才會發聲
  function unlock() {
    if (unlocked || !synth) return;
    unlocked = true;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      synth.speak(u);
    } catch (e) { /* ignore */ }
  }

  function setSetting(key, value) {
    if (!(key in defaults)) return;
    settings[key] = value;
    saveSettings();
    if (key === 'enabled' && !value) stop();
    emit('settings', { key, value, settings: Object.assign({}, settings) });
  }

  global.SwitchLab = global.SwitchLab || {};
  global.SwitchLab.Voice = {
    supported: !!synth,
    settings,
    on,
    speak,
    stop: () => stop(false),
    pause,
    resume,
    unlock,
    setSetting,
    splitSentences,
    estimateSeconds,
    getVoices: () => zhVoices.slice(),
    isSpeaking: () => !!session && !session.paused,
    isPaused: () => !!session && session.paused,
    isActive: () => !!session
  };
})(window);
