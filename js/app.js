/* =============================================================================
 * app.js — 交換器 3D 立體拆解互動實驗室（主程式）
 * 依賴：three.js r128、Tone.js（選用）、Lucide（選用）、data.js、voice.js
 * ========================================================================== */
(function () {
  'use strict';

  const SL = window.SwitchLab || {};
  const { PARTS_DATA, END_DEVICES, QUIZ_QUESTIONS, TOUR_STOPS, LESSON_CHAPTERS } = SL.data;
  const Voice = SL.Voice;
  const $ = (id) => document.getElementById(id);

  const loaderText = $('loader-text');

  function failBoot(message) {
    loaderText.textContent = message;
    loaderText.classList.add('loader-error');
    document.querySelector('.loader-ring').style.display = 'none';
  }

  if (typeof THREE === 'undefined') {
    failBoot('3D 函式庫載入失敗，請確認網路連線後重新整理頁面。');
    return;
  }

  // ---------------------------------------------------------------------------
  // 0. 環境偵測
  // ---------------------------------------------------------------------------
  const ENV = {
    coarse: window.matchMedia('(pointer: coarse)').matches,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    get mobile() { return window.innerWidth < 768; },
    get landscapePhone() { return window.innerHeight <= 520 && window.innerWidth > window.innerHeight; }
  };
  ENV.lowPower = ENV.coarse || (navigator.hardwareConcurrency || 8) <= 4;

  const LS_LESSON = 'switchlab.lesson.v1';

  // ---------------------------------------------------------------------------
  // 1. 狀態
  // ---------------------------------------------------------------------------
  const state = {
    explodeTarget: 0.35,
    explodeCurrent: 0.35,
    selectedPartId: 'asicModule',
    activeTab: 'lesson',
    audioEnabled: true,
    audioReady: false,
    panelOpen: window.innerWidth >= 1024,
    simMode: 'idle',
    camTable: [
      { dev: 'PC-A 研發主機', mac: '00:1A:2B:3C:4D:01', port: 1, vlan: 10, age: 295 },
      { dev: 'Server-C 資料庫', mac: '00:1A:2B:3C:4D:03', port: 12, vlan: 10, age: 288 }
    ],
    telemetry: {
      throughput: 14.8,
      latency: 2.4,
      temp: 44.2,
      rpm: 4200,
      poe: 142,
      history: [12, 13.5, 14.2, 13.8, 15.1, 14.8, 16.0, 14.5, 15.3, 14.8, 14.1, 15.6, 14.9, 15.2, 14.8]
    },
    techPatrol: true,
    roverActive: true,
    quizIndex: 0,
    quizScore: 0,
    quizAnswered: false,
    lessonProgress: readLessonProgress()
  };

  function readLessonProgress() {
    try {
      const v = JSON.parse(localStorage.getItem(LS_LESSON));
      return { last: (v && v.last) || 0, done: (v && Array.isArray(v.done)) ? v.done : [] };
    } catch (e) {
      return { last: 0, done: [] };
    }
  }

  function saveLessonProgress() {
    try { localStorage.setItem(LS_LESSON, JSON.stringify(state.lessonProgress)); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------------------
  // 2. Tone.js 合成音效
  // ---------------------------------------------------------------------------
  let synthClick, synthChime, synthFlood, synthServo, ambientGain;

  function initAudio() {
    if (state.audioReady || typeof Tone === 'undefined') return;
    try {
      Tone.start();
      synthClick = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.005, decay: 0.08, sustain: 0.0, release: 0.05 }
      }).toDestination();
      synthClick.volume.value = -14;

      synthChime = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.01, decay: 0.25, sustain: 0.05, release: 0.4 }
      }).toDestination();
      synthChime.volume.value = -16;

      synthFlood = new Tone.MetalSynth({
        frequency: 260,
        envelope: { attack: 0.005, decay: 0.14, release: 0.08 },
        harmonicity: 3.2,
        modulationIndex: 14,
        resonance: 1200,
        octaves: 1.0
      }).toDestination();
      synthFlood.volume.value = -24;

      synthServo = new Tone.MembraneSynth({
        pitchDecay: 0.03,
        octaves: 1.5,
        envelope: { attack: 0.004, decay: 0.06, sustain: 0, release: 0.05 }
      }).toDestination();
      synthServo.volume.value = -22;

      ambientGain = new Tone.Gain(state.audioEnabled ? 0.018 : 0).toDestination();
      const filter = new Tone.Filter(180, 'lowpass').connect(ambientGain);
      new Tone.Noise('pink').connect(filter).start();

      state.audioReady = true;
    } catch (e) { /* audio unavailable */ }
  }

  let lastServo = 0;
  function playSound(type) {
    if (!state.audioEnabled) return;
    initAudio();
    if (!state.audioReady) return;
    try {
      const now = Tone.now();
      if (type === 'click') synthClick.triggerAttackRelease('C5', '32n', now);
      else if (type === 'select') synthChime.triggerAttackRelease(['E5', 'B5'], '16n', now);
      else if (type === 'packet') synthChime.triggerAttackRelease(['G5', 'D6'], '32n', now);
      else if (type === 'flood') synthFlood.triggerAttackRelease('16n', now);
      else if (type === 'servo') {
        // 拖曳滑桿時避免每個 input 事件都觸發
        if (now - lastServo < 0.08) return;
        lastServo = now;
        synthServo.triggerAttackRelease('G2', '32n', now);
      } else if (type === 'correct') synthChime.triggerAttackRelease(['C5', 'E5', 'G5'], '8n', now);
      else if (type === 'wrong') synthClick.triggerAttackRelease('A2', '8n', now);
    } catch (e) { /* ignore */ }
  }

  function setAmbient(on) {
    if (ambientGain) ambientGain.gain.rampTo(on ? 0.018 : 0, 0.25);
  }

  function refreshIcons() {
    if (window.lucide) window.lucide.createIcons();
  }

  function swapIcon(id, name, addClass, removeClass) {
    const old = $(id);
    if (!old) return;
    const i = document.createElement('i');
    i.id = id;
    i.setAttribute('data-lucide', name);
    i.className = 'w-4 h-4 ' + addClass;
    old.replaceWith(i);
    refreshIcons();
    void removeClass;
  }

  function toggleAudio() {
    state.audioEnabled = !state.audioEnabled;
    if (state.audioEnabled) initAudio();
    setAmbient(state.audioEnabled);
    swapIcon('audio-icon', state.audioEnabled ? 'volume-2' : 'volume-x', state.audioEnabled ? 'text-emerald-400' : 'text-slate-400');
    $('audio-label').textContent = state.audioEnabled ? '音效開' : '已靜音';
    $('btn-audio').setAttribute('aria-pressed', String(state.audioEnabled));
  }

  // ---------------------------------------------------------------------------
  // 3. 語音介面整合
  // ---------------------------------------------------------------------------
  let currentSpeechLabel = '旁白';

  function setVoiceStatus(text, mode) {
    const dot = $('voice-dot');
    const st = $('voice-status');
    if (st && text) st.textContent = text;
    dot.className = 'w-2 h-2 rounded-full shrink-0 ' +
      (mode === 'speaking' ? 'bg-emerald-400 pulse-dot' : mode === 'paused' ? 'bg-amber-400' : Voice.settings.enabled ? 'bg-cyan-400' : 'bg-slate-500');
    $('btn-stop-speech').classList.toggle('hidden', mode !== 'speaking' && mode !== 'paused');
  }

  function speakText(text, opts) {
    const o = opts || {};
    currentSpeechLabel = o.captionLabel || shortLabel(o.label);
    return Voice.speak(text, o);
  }

  function shortLabel(label) {
    if (!label) return '旁白';
    return label.replace(/^(講解|元件講解|導覽)[:：]\s*/, '').slice(0, 10);
  }

  function showCaption(text) {
    const bar = $('caption-bar');
    const bubbleOpen = !$('speech-bubble').classList.contains('hidden');
    if (!Voice.settings.captions || bubbleOpen || !text) {
      bar.classList.add('hidden');
      return;
    }
    $('caption-label').textContent = currentSpeechLabel;
    $('caption-text').textContent = text;
    bar.classList.remove('hidden');
  }

  function hideCaption() {
    $('caption-bar').classList.add('hidden');
  }

  Voice.on('start', (d) => setVoiceStatus(d.label || '語音教學播放中…', 'speaking'));
  Voice.on('caption', (d) => {
    setVoiceStatus(d.label || '語音教學播放中…', 'speaking');
    if (d.caption) showCaption(d.text);
  });
  Voice.on('end', () => { setVoiceStatus('語音播放完畢', 'idle'); hideCaption(); });
  Voice.on('stop', () => { setVoiceStatus(Voice.settings.enabled ? '語音教學待機中' : '語音旁白已關閉', 'idle'); hideCaption(); });
  Voice.on('pause', () => setVoiceStatus('已暫停', 'paused'));
  Voice.on('resume', (d) => setVoiceStatus(d.label || '繼續播放', 'speaking'));

  function stopVoiceNarration() {
    Voice.stop();
  }

  function applyVoiceToggleUI() {
    const on = Voice.settings.enabled;
    swapIcon('voice-icon', on ? 'mic' : 'mic-off', on ? 'text-cyan-300' : 'text-slate-400');
    $('voice-label').textContent = on ? '語音開' : '語音關';
    $('btn-voice').setAttribute('aria-pressed', String(on));
    $('set-voice-enabled').checked = on;
  }

  function toggleVoice() {
    Voice.setSetting('enabled', !Voice.settings.enabled);
    applyVoiceToggleUI();
    if (!Voice.settings.enabled) {
      setVoiceStatus('語音旁白已關閉', 'idle');
    } else {
      setVoiceStatus('語音教學已開啟', 'idle');
      speakText('語音教學已開啟，點擊任何 3D 元件、人物或原理按鈕，我都會為您語音解說。', { label: '語音提示' });
    }
  }

  function quizSpeech(q, idx) {
    const letters = ['A', 'B', 'C', 'D'];
    return `第 ${idx + 1} 題。${q.q}。` + q.opts.map((o, i) => `${letters[i]}，${o}。`).join('');
  }

  function speakCurrentTab() {
    if (state.activeTab === 'lesson') {
      speakText('完整語音教學課程共有 ' + LESSON_CHAPTERS.length + ' 章。按下從頭開始，老師會帶你一步一步認識交換器，鏡頭與動畫會跟著旁白同步。', { label: '講解：語音課程' });
    } else if (state.activeTab === 'role') {
      speakText(
        '交換器是運作於 OSI 第二層資料連結層的核心區域網路設備。與傳統集線器全埠廣播不同，交換器依據 MAC 位址表精準轉發資料訊框，讓每一個連接埠都擁有獨立碰撞網域並支援全雙工高速傳輸。',
        { label: '講解：交換器角色定位' }
      );
    } else if (state.activeTab === 'structure') {
      const p = PARTS_DATA.find((item) => item.id === state.selectedPartId) || PARTS_DATA[2];
      speakText(`${p.name}。${p.desc}`, { label: `講解：${p.name}` });
    } else if (state.activeTab === 'principle') {
      speakText('交換器動作原理。' + $('sim-explain').textContent, { label: '講解：動作原理' });
    } else if (state.activeTab === 'quiz') {
      speakText(quizSpeech(QUIZ_QUESTIONS[state.quizIndex], state.quizIndex), { label: `朗讀第 ${state.quizIndex + 1} 題` });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Three.js 場景、燈光、渲染器
  // ---------------------------------------------------------------------------
  const container = $('canvas-container');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: !ENV.lowPower || window.devicePixelRatio < 2, powerPreference: 'high-performance' });
  } catch (e) {
    failBoot('您的裝置或瀏覽器未啟用 WebGL，無法顯示 3D 場景。請改用最新版 Chrome、Edge、Safari 或 Firefox。');
    return;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x091120);
  scene.fog = new THREE.FogExp2(0x091120, 0.022);

  const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 120);
  const maxDpr = ENV.lowPower ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = ENV.lowPower ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  container.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95);
  hemiLight.position.set(0, 14, 0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
  keyLight.position.set(8, 13, 9);
  keyLight.castShadow = true;
  const shadowSize = ENV.lowPower ? 1024 : 2048;
  keyLight.shadow.mapSize.set(shadowSize, shadowSize);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 35;
  keyLight.shadow.camera.left = -12;
  keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 12;
  keyLight.shadow.camera.bottom = -12;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const cyanRimLight = new THREE.PointLight(0x38bdf8, 1.8, 22);
  cyanRimLight.position.set(-7, 5.5, -5);
  scene.add(cyanRimLight);

  const warmFillLight = new THREE.PointLight(0xf59e0b, 0.9, 18);
  warmFillLight.position.set(7, 4.5, 5);
  scene.add(warmFillLight);

  const pedestalGlow = new THREE.PointLight(0x22d3ee, 1.2, 8);
  pedestalGlow.position.set(0, 1.2, 0);
  scene.add(pedestalGlow);

  // ---------------------------------------------------------------------------
  // 5. 鏡頭控制器（Pointer Events：滑鼠／觸控／觸控筆通用）
  // ---------------------------------------------------------------------------
  const DEFAULT_CAM = { theta: 0.52, phi: 1.06, radius: 12.6, target: new THREE.Vector3(0, 1.9, 0) };
  const camCtrl = {
    theta: DEFAULT_CAM.theta,
    phi: DEFAULT_CAM.phi,
    radius: DEFAULT_CAM.radius,
    target: DEFAULT_CAM.target.clone(),
    goalTheta: DEFAULT_CAM.theta,
    goalPhi: DEFAULT_CAM.phi,
    goalRadius: DEFAULT_CAM.radius,
    goalTarget: DEFAULT_CAM.target.clone(),
    viewX: 0,
    viewY: 0
  };
  const PHI_MIN = 0.22;
  const PHI_MAX = Math.PI / 2 - 0.04;
  const R_MIN = 3.6;
  const R_MAX = 24;

  function focusCamera(theta, phi, radius, targetArr) {
    camCtrl.goalTheta = theta;
    camCtrl.goalPhi = Math.max(0.25, Math.min(PHI_MAX, phi));
    camCtrl.goalRadius = Math.max(R_MIN, Math.min(R_MAX, radius));
    camCtrl.goalTarget.set(targetArr[0], targetArr[1], targetArr[2]);
  }

  function resetCameraToPanorama() {
    focusCamera(DEFAULT_CAM.theta, DEFAULT_CAM.phi, DEFAULT_CAM.radius, DEFAULT_CAM.target.toArray());
    playSound('click');
  }

  // 直式螢幕視角較窄：自動拉遠，避免主體被裁切
  function aspectRadiusFactor() {
    const aspect = camera.aspect;
    return aspect >= 1.1 ? 1 : Math.min(1.85, Math.pow(1.1 / aspect, 0.62));
  }

  // 依面板遮擋區域平移投影中心，讓主體落在「看得見」的範圍中央
  function computeViewOffsetGoal() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const rootStyle = getComputedStyle(document.documentElement);
    const headerH = parseFloat(rootStyle.getPropertyValue('--header-h')) || 56;
    let ox = 0;
    let oy = -headerH * 0.35;
    if (state.panelOpen) {
      const panel = $('side-panel').getBoundingClientRect();
      if (ENV.mobile && !ENV.landscapePhone) {
        oy += Math.max(0, h - panel.top) * 0.5 - headerH * 0.15;
      } else if (panel.width > 0 && panel.width < w * 0.7) {
        ox += (panel.width + 12) * 0.5;
      }
    }
    if (w >= 1024) ox -= 112; // 左側 HUD
    return { ox, oy };
  }

  let viewGoal = { ox: 0, oy: 0 };

  function updateCameraTransform() {
    const damp = ENV.reducedMotion ? 0.25 : 0.085;
    camCtrl.theta += (camCtrl.goalTheta - camCtrl.theta) * damp;
    camCtrl.phi += (camCtrl.goalPhi - camCtrl.phi) * damp;
    camCtrl.radius += (camCtrl.goalRadius - camCtrl.radius) * damp;
    camCtrl.target.lerp(camCtrl.goalTarget, damp);

    const r = camCtrl.radius * aspectRadiusFactor();
    const sinPhi = Math.sin(camCtrl.phi);
    camera.position.set(
      camCtrl.target.x + r * sinPhi * Math.sin(camCtrl.theta),
      camCtrl.target.y + r * Math.cos(camCtrl.phi),
      camCtrl.target.z + r * sinPhi * Math.cos(camCtrl.theta)
    );
    camera.lookAt(camCtrl.target);

    camCtrl.viewX += (viewGoal.ox - camCtrl.viewX) * 0.12;
    camCtrl.viewY += (viewGoal.oy - camCtrl.viewY) * 0.12;
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.setViewOffset(w, h, camCtrl.viewX, camCtrl.viewY, w, h);
  }

  const pointers = new Map();
  let gesture = { moved: false, startX: 0, startY: 0, pan: false, pinchDist: 0, midX: 0, midY: 0 };

  function orbit(dx, dy, speed) {
    camCtrl.goalTheta -= dx * speed;
    camCtrl.goalPhi = Math.max(PHI_MIN, Math.min(PHI_MAX, camCtrl.goalPhi - dy * speed));
  }

  function pan(dx, dy) {
    const panSpeed = camCtrl.goalRadius * 0.0016;
    const right = new THREE.Vector3(Math.cos(camCtrl.theta), 0, -Math.sin(camCtrl.theta));
    camCtrl.goalTarget.addScaledVector(right, -dx * panSpeed);
    camCtrl.goalTarget.y = Math.max(0.5, Math.min(5.5, camCtrl.goalTarget.y + dy * panSpeed));
  }

  function zoomBy(delta) {
    camCtrl.goalRadius = Math.max(R_MIN, Math.min(R_MAX, camCtrl.goalRadius + delta));
  }

  function firstInteraction() {
    initAudio();
    Voice.unlock();
  }

  const canvasEl = renderer.domElement;

  canvasEl.addEventListener('pointerdown', (e) => {
    firstInteraction();
    canvasEl.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    container.classList.add('grabbing');
    if (pointers.size === 1) {
      gesture = { moved: false, startX: e.clientX, startY: e.clientY, pan: e.button === 2 || e.shiftKey, pinchDist: 0 };
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      gesture.midX = (a.x + b.x) / 2;
      gesture.midY = (a.y + b.y) / 2;
      gesture.moved = true;
    }
  });

  canvasEl.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse') queueHover(e.clientX, e.clientY);
      return;
    }
    const prev = pointers.get(e.pointerId);
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1) {
      const threshold = e.pointerType === 'mouse' ? 3 : 8;
      if (Math.hypot(e.clientX - gesture.startX, e.clientY - gesture.startY) > threshold) gesture.moved = true;
      if (gesture.pan) pan(dx, dy);
      else orbit(dx, dy, e.pointerType === 'mouse' ? 0.0065 : 0.008);
      hideTooltip();
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      if (gesture.pinchDist > 0) zoomBy((gesture.pinchDist - dist) * 0.035);
      pan(midX - gesture.midX, midY - gesture.midY);
      gesture.pinchDist = dist;
      gesture.midX = midX;
      gesture.midY = midY;
    }
  });

  function endPointer(e) {
    if (!pointers.has(e.pointerId)) return;
    const wasSingle = pointers.size === 1;
    pointers.delete(e.pointerId);
    if (wasSingle && !gesture.moved && e.type === 'pointerup') {
      handleSceneClick(e.clientX, e.clientY);
    }
    if (pointers.size === 1) {
      // 由雙指回到單指：重設起點，避免畫面跳動
      const [p] = [...pointers.values()];
      gesture.startX = p.x;
      gesture.startY = p.y;
      gesture.pinchDist = 0;
    }
    if (pointers.size === 0) container.classList.remove('grabbing');
  }
  canvasEl.addEventListener('pointerup', endPointer);
  canvasEl.addEventListener('pointercancel', endPointer);
  canvasEl.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pointers.size) hideTooltip(); });
  canvasEl.addEventListener('contextmenu', (e) => e.preventDefault());
  canvasEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    firstInteraction();
    zoomBy(e.deltaY * (e.ctrlKey ? 0.03 : 0.01));
  }, { passive: false });

  // ---------------------------------------------------------------------------
  // 6. 機房環境
  // ---------------------------------------------------------------------------
  const interactiveObjects = [];
  const rackLeds = [];

  function registerInteractive(rootObj, type, id, label, sub) {
    rootObj.traverse((child) => {
      if (child.isMesh) {
        child.userData.interactive = { type, id, label, sub };
        interactiveObjects.push(child);
      }
    });
  }

  function buildLabArchitecture() {
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 512;
    floorCanvas.height = 512;
    const fctx = floorCanvas.getContext('2d');
    fctx.fillStyle = '#131d31';
    fctx.fillRect(0, 0, 512, 512);
    fctx.strokeStyle = '#1e2f4d';
    fctx.lineWidth = 4;
    for (let i = 0; i <= 512; i += 64) {
      fctx.beginPath(); fctx.moveTo(i, 0); fctx.lineTo(i, 512); fctx.stroke();
      fctx.beginPath(); fctx.moveTo(0, i); fctx.lineTo(512, i); fctx.stroke();
    }
    fctx.fillStyle = '#294066';
    for (let x = 32; x < 512; x += 64) {
      for (let y = 32; y < 512; y += 64) fctx.fillRect(x - 1, y - 1, 2, 2);
    }
    const floorTex = new THREE.CanvasTexture(floorCanvas);
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(6, 6);
    floorTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 32),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.45, metalness: 0.25 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(2.65, 2.78, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.015;
    scene.add(floorRing);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x0f1a2e, roughness: 0.7, metalness: 0.2 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(20, 7.5, 0.3), wallMat);
    backWall.position.set(0, 3.75, -7.2);
    backWall.receiveShadow = true;
    scene.add(backWall);

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.65 });
    const pillarGeo = new THREE.BoxGeometry(0.45, 7.5, 0.45);
    [-8.5, -3.8, 3.8, 8.5].forEach((px) => {
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(px, 3.75, -6.9);
      pillar.castShadow = true;
      scene.add(pillar);
    });

    const ceilingLightMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd });
    const frameGeo = new THREE.BoxGeometry(3.0, 0.12, 0.9);
    const panelGeo = new THREE.PlaneGeometry(2.8, 0.75);
    [-4.5, 0, 4.5].forEach((lx) => {
      const frame = new THREE.Mesh(frameGeo, pillarMat);
      frame.position.set(lx, 7.2, -0.5);
      scene.add(frame);
      const panel = new THREE.Mesh(panelGeo, ceilingLightMat);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(lx, 7.13, -0.5);
      scene.add(panel);
    });

    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.12, roughness: 0.1, metalness: 0.1 });
    const glassGeo = new THREE.BoxGeometry(0.1, 6.2, 13);
    [-9.2, 9.2].forEach((gx) => {
      const glass = new THREE.Mesh(glassGeo, glassMat);
      glass.position.set(gx, 3.1, -0.5);
      scene.add(glass);
    });

    const pedGroup = new THREE.Group();
    const baseMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.9, 2.2, 0.35, 32),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.7 })
    );
    baseMesh.position.y = 0.175;
    baseMesh.receiveShadow = true;
    baseMesh.castShadow = true;
    pedGroup.add(baseMesh);

    const colMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.75, 0.85, 24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.8 })
    );
    colMesh.position.y = 0.75;
    pedGroup.add(colMesh);

    const holoRing = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.03, 16, 64), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    holoRing.rotation.x = Math.PI / 2;
    holoRing.position.y = 0.38;
    pedGroup.add(holoRing);
    scene.add(pedGroup);

    // 背景機櫃：共用幾何與材質，LED 以少量共用材質切換（大幅減少材質數量）
    const rackBodyGeo = new THREE.BoxGeometry(1.4, 3.8, 1.3);
    const rackBodyMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.65 });
    const bladeGeo = new THREE.BoxGeometry(1.24, 0.24, 0.06);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.4, metalness: 0.7 });
    const ledGeo = new THREE.BoxGeometry(0.05, 0.04, 0.03);
    const ledOn = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const ledOff = new THREE.MeshBasicMaterial({ color: 0x064e3b });
    const ledBlue = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    function createServerRack(x, z, rotY) {
      const rack = new THREE.Group();
      const body = new THREE.Mesh(rackBodyGeo, rackBodyMat);
      body.position.y = 1.9;
      body.castShadow = true;
      body.receiveShadow = true;
      rack.add(body);
      for (let i = 0; i < 10; i++) {
        const blade = new THREE.Mesh(bladeGeo, bladeMat);
        blade.position.set(0, 0.5 + i * 0.32, 0.66);
        rack.add(blade);
        for (let j = 0; j < 3; j++) {
          const led = new THREE.Mesh(ledGeo, j === 0 ? ledOn : ledBlue);
          led.position.set(-0.45 + j * 0.12, 0.5 + i * 0.32, 0.7);
          rack.add(led);
          rackLeds.push({ mesh: led, on: true, phase: Math.random() * Math.PI * 2, speed: 2 + Math.random() * 6 });
        }
      }
      rack.position.set(x, 0, z);
      rack.rotation.y = rotY;
      scene.add(rack);
    }
    rackLeds.matOn = ledOn;
    rackLeds.matOff = ledOff;

    createServerRack(-7.2, -5.4, 0.25);
    createServerRack(-5.4, -5.8, 0.1);
    createServerRack(5.4, -5.8, -0.1);
    createServerRack(7.2, -5.4, -0.25);
  }

  // ---------------------------------------------------------------------------
  // 7. 即時 3D 顯示器（Canvas 動態貼圖）
  // ---------------------------------------------------------------------------
  const dynamicDisplays = {};

  function createMonitor(width, height, pos, rotY, canvasW, canvasH, title, interactiveId) {
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    const group = new THREE.Group();
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.18, height + 0.18, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.8 })
    );
    bezel.castShadow = true;
    group.add(bezel);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    screen.position.z = 0.08;
    group.add(screen);

    if (pos[1] < 3.0) {
      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.09, pos[1] - height / 2, 12),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 })
      );
      stand.position.y = -(height / 2 + (pos[1] - height / 2) / 2);
      group.add(stand);
      const foot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.5, 0.08, 20),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 })
      );
      foot.position.y = -pos[1] + 0.04;
      group.add(foot);
    }

    group.position.set(pos[0], pos[1], pos[2]);
    group.rotation.y = rotY;
    scene.add(group);
    if (interactiveId) registerInteractive(group, 'display', interactiveId, title, '點擊檢視即時數據');
    return { canvas, ctx, tex, group };
  }

  function initDynamicDisplays() {
    dynamicDisplays.noc = createMonitor(6.8, 3.0, [0, 4.35, -6.95], 0, 1024, 460, 'NOC 網路戰情主螢幕', 'noc');
    dynamicDisplays.cam = createMonitor(2.4, 1.55, [-5.5, 2.0, -3.2], 0.52, 512, 340, 'MAC 位址表即時顯示器', 'cam');
    dynamicDisplays.thermal = createMonitor(2.4, 1.55, [5.5, 2.0, -3.2], -0.52, 512, 340, '溫控與風扇遙測顯示器', 'thermal');
  }

  const UI_FONT = '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';

  function redrawDynamicDisplays(time) {
    const noc = dynamicDisplays.noc;
    if (noc) {
      const c = noc.ctx;
      c.fillStyle = '#071120';
      c.fillRect(0, 0, 1024, 460);
      c.fillStyle = '#0e223d';
      c.fillRect(0, 0, 1024, 54);
      c.fillStyle = '#38bdf8';
      c.font = `bold 24px ${UI_FONT}`;
      c.fillText('NOC 企業交換器即時監控中心  |  CORE-SW-24P', 24, 35);
      c.fillStyle = state.simMode === 'hub' ? '#fb7185' : '#34d399';
      c.font = 'bold 20px monospace';
      c.fillText(state.simMode === 'hub' ? '● HUB 碰撞警告' : '● L2 WIRE-SPEED OK', 760, 35);

      c.strokeStyle = '#1e3a5f';
      c.lineWidth = 2;
      c.strokeRect(24, 74, 540, 210);
      c.fillStyle = '#94a3b8';
      c.font = `16px ${UI_FONT}`;
      c.fillText('背板即時吞吐量 (Gbps)', 38, 100);
      c.fillStyle = '#22d3ee';
      c.font = 'bold 34px monospace';
      c.fillText(state.telemetry.throughput.toFixed(1) + ' Gbps', 360, 106);

      const hist = state.telemetry.history;
      c.beginPath();
      for (let i = 0; i < hist.length; i++) {
        const x = 40 + (i / (hist.length - 1)) * 508;
        const y = 266 - (hist[i] / 28) * 135;
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.strokeStyle = '#38bdf8';
      c.lineWidth = 4;
      c.stroke();

      c.strokeStyle = '#1e3a5f';
      c.lineWidth = 2;
      c.strokeRect(584, 74, 416, 210);
      c.fillStyle = '#94a3b8';
      c.font = `16px ${UI_FONT}`;
      c.fillText('24 埠即時活動矩陣 (RJ45 PoE+)', 600, 100);
      for (let p = 0; p < 24; p++) {
        const px = 602 + (p % 8) * 48;
        const py = 120 + Math.floor(p / 8) * 50;
        const active = [0, 4, 11, 17].includes(p) || Math.sin(time * 3 + p) > 0.35;
        c.fillStyle = p === 17 ? '#f59e0b' : active ? '#10b981' : '#1e293b';
        c.fillRect(px, py, 36, 34);
        c.fillStyle = '#0f172a';
        c.font = 'bold 14px monospace';
        c.fillText(String(p + 1).padStart(2, '0'), px + 8, py + 22);
      }

      const cards = [
        ['轉發延遲', state.telemetry.latency.toFixed(1) + ' µs', '#34d399'],
        ['ASIC 核心溫度', state.telemetry.temp.toFixed(1) + ' °C', '#fbbf24'],
        ['風扇轉速', Math.round(state.telemetry.rpm) + ' RPM', '#a78bfa'],
        ['CAM 已學習筆數', state.camTable.length + ' / 16384', '#38bdf8']
      ];
      cards.forEach((item, idx) => {
        const bx = 24 + idx * 248;
        c.fillStyle = '#0d1b30';
        c.fillRect(bx, 304, 232, 130);
        c.strokeStyle = '#1e3a5f';
        c.strokeRect(bx, 304, 232, 130);
        c.fillStyle = '#94a3b8';
        c.font = `18px ${UI_FONT}`;
        c.fillText(item[0], bx + 18, 342);
        c.fillStyle = item[2];
        c.font = 'bold 32px monospace';
        c.fillText(item[1], bx + 18, 398);
      });
      noc.tex.needsUpdate = true;
    }

    const cam = dynamicDisplays.cam;
    if (cam) {
      const c = cam.ctx;
      c.fillStyle = '#071324';
      c.fillRect(0, 0, 512, 340);
      c.fillStyle = '#0f294a';
      c.fillRect(0, 0, 512, 46);
      c.fillStyle = '#38bdf8';
      c.font = `bold 20px ${UI_FONT}`;
      c.fillText('CAM 位址轉發表 (MAC Table)', 16, 30);
      c.fillStyle = '#94a3b8';
      c.font = 'bold 15px monospace';
      c.fillText('MAC ADDRESS        PORT  VLAN  AGE', 16, 78);
      c.strokeStyle = '#1e3a5f';
      c.beginPath(); c.moveTo(14, 88); c.lineTo(498, 88); c.stroke();
      if (state.camTable.length === 0) {
        c.fillStyle = '#fbbf24';
        c.font = `18px ${UI_FONT}`;
        c.fillText('表單已清空，等待訊框學習中...', 90, 180);
      } else {
        state.camTable.forEach((row, i) => {
          const y = 122 + i * 48;
          c.fillStyle = i % 2 === 0 ? '#0d1e36' : '#091629';
          c.fillRect(14, y - 24, 484, 38);
          c.fillStyle = row.vlan === 20 ? '#fbbf24' : '#34d399';
          c.font = 'bold 16px monospace';
          c.fillText(`${row.mac}   P${String(row.port).padStart(2, '0')}   V${row.vlan}   ${row.age}s`, 20, y);
        });
      }
      cam.tex.needsUpdate = true;
    }

    const th = dynamicDisplays.thermal;
    if (th) {
      const c = th.ctx;
      c.fillStyle = '#091120';
      c.fillRect(0, 0, 512, 340);
      c.fillStyle = '#25193f';
      c.fillRect(0, 0, 512, 46);
      c.fillStyle = '#c084fc';
      c.font = `bold 20px ${UI_FONT}`;
      c.fillText('熱像監控與 PWM 風扇遙測', 16, 30);
      c.fillStyle = '#cbd5e1';
      c.font = `16px ${UI_FONT}`;
      c.fillText('ASIC 晶片溫度：' + state.telemetry.temp.toFixed(1) + ' °C', 20, 86);
      c.fillStyle = '#1e293b';
      c.fillRect(20, 100, 472, 24);
      const tempRatio = Math.min(1, (state.telemetry.temp - 20) / 60);
      c.fillStyle = tempRatio > 0.65 ? '#f43f5e' : '#f59e0b';
      c.fillRect(20, 100, 472 * tempRatio, 24);
      [1, 2, 3].forEach((f, idx) => {
        const y = 165 + idx * 52;
        const rpm = Math.round(state.telemetry.rpm + Math.sin(time * 2 + f) * 85);
        c.fillStyle = '#94a3b8';
        c.font = '15px monospace';
        c.fillText(`FAN-0${f}  ${rpm} RPM`, 20, y);
        c.fillStyle = '#1e293b';
        c.fillRect(190, y - 14, 302, 18);
        c.fillStyle = '#38bdf8';
        c.fillRect(190, y - 14, 302 * Math.min(1, rpm / 8500), 18);
      });
      th.tex.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------------------
  // 8. 交換器 3D 拆解模型（8 大模組）
  // ---------------------------------------------------------------------------
  const switchRoot = new THREE.Group();
  switchRoot.position.set(0, 1.95, 0);
  scene.add(switchRoot);

  const switchParts = {};
  const portWorldPositions = [];
  const portLedMats = [];
  const fanBlades = [];
  const explodeGuideLines = [];
  let asicCoreGlowMat;

  function buildSwitchModel() {
    const W = 4.4, H = 0.66, D = 2.5;

    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.82 });
    const brushedSteelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.78 });
    const pcbMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.45, metalness: 0.25 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.92 });
    const siliconMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.5 });
    const aluminumMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.88 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.88 });

    function registerPart(partDef, group) {
      switchRoot.add(group);
      const mats = new Set();
      group.traverse((c) => {
        if (c.isMesh && c.material) {
          c.castShadow = true;
          c.receiveShadow = true;
          if (c.material.emissive) mats.add(c.material);
        }
      });
      switchParts[partDef.id] = { def: partDef, group, offsetVec: new THREE.Vector3(...partDef.offset), mats: [...mats] };
      registerInteractive(group, 'part', partDef.id, partDef.name, partDef.en);

      if (partDef.offset.some((v) => v !== 0)) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(...partDef.offset)]);
        const line = new THREE.Line(lineGeo, new THREE.LineDashedMaterial({ color: 0x38bdf8, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.45 }));
        line.computeLineDistances();
        switchRoot.add(line);
        explodeGuideLines.push({ line, offset: new THREE.Vector3(...partDef.offset) });
      }
    }

    // PART 1: Top Cover — 每個模組使用自己的材質副本，選取高亮時才不會互相影響
    const topGroup = new THREE.Group();
    const topMetal = darkMetalMat.clone();
    const topSteel = brushedSteelMat.clone();
    const topPlate = new THREE.Mesh(new THREE.BoxGeometry(W, 0.07, D), topMetal);
    topPlate.position.y = H / 2;
    topGroup.add(topPlate);
    const lipGeo = new THREE.BoxGeometry(0.06, 0.22, D - 0.04);
    [-W / 2 + 0.04, W / 2 - 0.04].forEach((sx) => {
      const lip = new THREE.Mesh(lipGeo, topSteel);
      lip.position.set(sx, H / 2 - 0.12, 0);
      topGroup.add(lip);
    });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(W - 0.4, 0.015, 0.12), new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }));
    stripe.position.set(0, H / 2 + 0.04, D / 2 - 0.26);
    topGroup.add(stripe);
    const ventGeo = new THREE.BoxGeometry(0.16, 0.02, 0.65);
    const ventMat = siliconMat.clone();
    for (let v = -1.4; v <= 1.4; v += 0.28) {
      const vent = new THREE.Mesh(ventGeo, ventMat);
      vent.position.set(v, H / 2 + 0.036, -0.35);
      topGroup.add(vent);
    }
    registerPart(PARTS_DATA[0], topGroup);

    // PART 2: Front Panel
    const frontGroup = new THREE.Group();
    const frontSteel = brushedSteelMat.clone();
    const frontAlu = aluminumMat.clone();
    const frontSilicon = siliconMat.clone();
    const fPlate = new THREE.Mesh(new THREE.BoxGeometry(W, H - 0.04, 0.1), frontSteel);
    fPlate.position.set(0, 0, D / 2);
    frontGroup.add(fPlate);

    const statusLedGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.04, 12);
    [0x10b981, 0x38bdf8, 0xf59e0b].forEach((color, idx) => {
      const led = new THREE.Mesh(statusLedGeo, new THREE.MeshBasicMaterial({ color }));
      led.rotation.x = Math.PI / 2;
      led.position.set(-W / 2 + 0.22, 0.14 - idx * 0.13, D / 2 + 0.06);
      frontGroup.add(led);
    });

    const cageGeo = new THREE.BoxGeometry(0.16, 0.14, 0.14);
    const holeGeo = new THREE.BoxGeometry(0.11, 0.09, 0.04);
    const portLedGeo = new THREE.BoxGeometry(0.035, 0.025, 0.02);
    for (let i = 0; i < 24; i++) {
      const col = Math.floor(i / 2);
      const row = i % 2;
      const blockGap = Math.floor(col / 4) * 0.12;
      const px = -1.62 + col * 0.21 + blockGap;
      const py = row === 0 ? 0.11 : -0.11;
      const pz = D / 2 + 0.06;

      const cage = new THREE.Mesh(cageGeo, frontAlu);
      cage.position.set(px, py, pz - 0.03);
      frontGroup.add(cage);
      const hole = new THREE.Mesh(holeGeo, frontSilicon);
      hole.position.set(px, py, pz + 0.035);
      frontGroup.add(hole);

      const isSpecial = [0, 4, 11, 17].includes(i);
      const ledMat = new THREE.MeshBasicMaterial({ color: i === 17 ? 0xfbbf24 : isSpecial ? 0x10b981 : 0x1e3a5f });
      const pLed = new THREE.Mesh(portLedGeo, ledMat);
      pLed.position.set(px - 0.045, py + (row === 0 ? 0.09 : -0.09), pz + 0.04);
      frontGroup.add(pLed);
      if (isSpecial) portLedMats.push({ mat: ledMat, portIdx: i, on: true });
      portWorldPositions[i] = new THREE.Vector3(px, py, pz + 0.06);
    }

    const sfpGeo = new THREE.BoxGeometry(0.21, 0.14, 0.2);
    const sfpGlowGeo = new THREE.BoxGeometry(0.14, 0.06, 0.03);
    const sfpGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (let s = 0; s < 4; s++) {
      const sx = 1.38 + (s % 2) * 0.28;
      const sy = s < 2 ? 0.11 : -0.11;
      const sfp = new THREE.Mesh(sfpGeo, frontAlu);
      sfp.position.set(sx, sy, D / 2 + 0.03);
      frontGroup.add(sfp);
      const glow = new THREE.Mesh(sfpGlowGeo, sfpGlowMat);
      glow.position.set(sx, sy, D / 2 + 0.13);
      frontGroup.add(glow);
    }
    registerPart(PARTS_DATA[1], frontGroup);

    // PART 3: ASIC & Heatsink
    const asicGroup = new THREE.Group();
    const asicAlu = aluminumMat.clone();
    const substrate = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 0.92), pcbMat.clone());
    substrate.position.set(0, -0.02, 0.05);
    asicGroup.add(substrate);
    asicCoreGlowMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.75, roughness: 0.2, metalness: 0.8 });
    const asicDie = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.58), asicCoreGlowMat);
    asicDie.position.set(0, 0.04, 0.05);
    asicGroup.add(asicDie);
    const hsBase = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.95), asicAlu);
    hsBase.position.set(0, 0.12, 0.05);
    asicGroup.add(hsBase);
    const finGeo = new THREE.BoxGeometry(0.035, 0.2, 0.92);
    for (let f = -0.4; f <= 0.41; f += 0.1) {
      const fin = new THREE.Mesh(finGeo, asicAlu);
      fin.position.set(f, 0.24, 0.05);
      asicGroup.add(fin);
    }
    registerPart(PARTS_DATA[2], asicGroup);

    // PART 4: CPU, RAM & CAM
    const cpuGroup = new THREE.Group();
    const cpuChip = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.46), siliconMat.clone());
    cpuChip.position.set(-1.35, -0.02, -0.3);
    cpuGroup.add(cpuChip);
    const cpuCap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.32), aluminumMat.clone());
    cpuCap.position.set(-1.35, 0.025, -0.3);
    cpuGroup.add(cpuCap);
    const camMat = new THREE.MeshStandardMaterial({ color: 0x312e81, emissive: 0x6366f1, emissiveIntensity: 0.45, roughness: 0.3, metalness: 0.5 });
    camMat.userData.baseEmissive = 0x6366f1;
    camMat.userData.baseIntensity = 0.45;
    const ramGeo = new THREE.BoxGeometry(0.38, 0.06, 0.22);
    [-0.78, -0.46].forEach((cz) => {
      const ram = new THREE.Mesh(ramGeo, camMat);
      ram.position.set(-1.35, -0.02, cz + 0.9);
      cpuGroup.add(ram);
    });
    registerPart(PARTS_DATA[3], cpuGroup);

    // PART 5: Main PCB & PHY
    const pcbGroup = new THREE.Group();
    const pcbSilicon = siliconMat.clone();
    const pcbAlu = aluminumMat.clone();
    const board = new THREE.Mesh(new THREE.BoxGeometry(W - 0.24, 0.06, D - 0.28), pcbMat.clone());
    board.position.set(0, -0.14, 0);
    pcbGroup.add(board);
    const phyGeo = new THREE.BoxGeometry(0.32, 0.05, 0.32);
    for (let p = 0; p < 6; p++) {
      const phy = new THREE.Mesh(phyGeo, pcbSilicon);
      phy.position.set(-1.45 + p * 0.52, -0.09, 0.72);
      pcbGroup.add(phy);
    }
    const traceGeo = new THREE.BoxGeometry(0.03, 0.012, 0.7);
    const traceMat = goldMat.clone();
    for (let t = -1.2; t <= 1.2; t += 0.3) {
      const trace = new THREE.Mesh(traceGeo, traceMat);
      trace.position.set(t, -0.105, 0.45);
      pcbGroup.add(trace);
    }
    const capGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.18, 12);
    for (let c = 0; c < 8; c++) {
      const cap = new THREE.Mesh(capGeo, pcbAlu);
      cap.position.set(-0.9 + c * 0.24, -0.02, -0.78);
      pcbGroup.add(cap);
    }
    registerPart(PARTS_DATA[4], pcbGroup);

    // PART 6: PSU & PoE+
    const psuGroup = new THREE.Group();
    const psuBox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.36, 1.45), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.75 }));
    psuBox.position.set(1.45, 0.05, -0.35);
    psuGroup.add(psuBox);
    const coilGeo = new THREE.TorusGeometry(0.14, 0.055, 12, 20);
    const coilMat = copperMat.clone();
    [-0.55, -0.15].forEach((tz) => {
      const coil = new THREE.Mesh(coilGeo, coilMat);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(1.45, 0.24, tz);
      psuGroup.add(coil);
    });
    const poeBadge = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.16), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
    poeBadge.position.set(1.45, 0.24, 0.15);
    psuGroup.add(poeBadge);
    registerPart(PARTS_DATA[5], psuGroup);

    // PART 7: Fans
    const fanGroup = new THREE.Group();
    const fanHousingMat = darkMetalMat.clone();
    const fanAlu = aluminumMat.clone();
    const housingGeo = new THREE.BoxGeometry(0.56, 0.48, 0.22);
    const hubGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.08, 12);
    const bladeGeo = new THREE.BoxGeometry(0.07, 0.19, 0.02);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.4 });
    [-1.1, 0, 1.1].forEach((fx) => {
      const housing = new THREE.Mesh(housingGeo, fanHousingMat);
      housing.position.set(fx, 0.02, -D / 2 + 0.14);
      fanGroup.add(housing);
      const hub = new THREE.Group();
      hub.position.set(fx, 0.02, -D / 2 + 0.02);
      const centerCyl = new THREE.Mesh(hubGeo, fanAlu);
      centerCyl.rotation.x = Math.PI / 2;
      hub.add(centerCyl);
      for (let b = 0; b < 5; b++) {
        const blade = new THREE.Mesh(bladeGeo, bladeMat);
        const ang = (b / 5) * Math.PI * 2;
        blade.position.set(Math.cos(ang) * 0.11, Math.sin(ang) * 0.11, 0);
        blade.rotation.z = ang + 0.4;
        blade.rotation.y = 0.35;
        hub.add(blade);
      }
      fanGroup.add(hub);
      fanBlades.push(hub);
    });
    registerPart(PARTS_DATA[6], fanGroup);

    // PART 8: Bottom Chassis
    const botGroup = new THREE.Group();
    const botPlate = new THREE.Mesh(new THREE.BoxGeometry(W, 0.07, D), darkMetalMat.clone());
    botPlate.position.y = -H / 2 + 0.03;
    botGroup.add(botPlate);
    const earGeo = new THREE.BoxGeometry(0.32, 0.48, 0.07);
    const earMat = aluminumMat.clone();
    [-W / 2 - 0.16, W / 2 + 0.16].forEach((ex) => {
      const ear = new THREE.Mesh(earGeo, earMat);
      ear.position.set(ex, 0, D / 2 - 0.12);
      botGroup.add(ear);
    });
    registerPart(PARTS_DATA[7], botGroup);
  }

  // ---------------------------------------------------------------------------
  // 9. 終端設備與網路線
  // ---------------------------------------------------------------------------
  const cableCurves = {};

  function buildConnectedDevices() {
    const deskMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
    const pcBodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.6 });
    const tableGeo = new THREE.BoxGeometry(1.3, 0.08, 1.0);
    const legGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.85, 8);

    END_DEVICES.forEach((dev) => {
      const grp = new THREE.Group();
      grp.position.set(dev.pos[0], 0, dev.pos[2]);

      const table = new THREE.Mesh(tableGeo, deskMat);
      table.position.y = 0.85;
      table.castShadow = true;
      table.receiveShadow = true;
      grp.add(table);
      [[-0.55, -0.4], [0.55, -0.4], [-0.55, 0.4], [0.55, 0.4]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, pcBodyMat);
        leg.position.set(lx, 0.425, lz);
        grp.add(leg);
      });

      if (dev.id === 'srvC') {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.7), pcBodyMat);
        tower.position.y = 1.36;
        tower.castShadow = true;
        grp.add(tower);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.04), new THREE.MeshBasicMaterial({ color: dev.color }));
        strip.position.set(0, 1.65, 0.36);
        grp.add(strip);
      } else {
        const mon = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.52, 0.06), pcBodyMat);
        mon.position.set(0, 1.24, -0.15);
        grp.add(mon);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.43), new THREE.MeshBasicMaterial({ color: dev.color }));
        scr.position.set(0, 1.24, -0.115);
        grp.add(scr);
        const kb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.03, 0.2), pcBodyMat);
        kb.position.set(0, 0.91, 0.22);
        grp.add(kb);
      }

      const lblCanvas = document.createElement('canvas');
      lblCanvas.width = 256;
      lblCanvas.height = 84;
      const lctx = lblCanvas.getContext('2d');
      lctx.fillStyle = 'rgba(11, 18, 32, 0.85)';
      lctx.fillRect(4, 4, 248, 76);
      lctx.strokeStyle = '#' + dev.color.toString(16).padStart(6, '0');
      lctx.lineWidth = 4;
      lctx.strokeRect(4, 4, 248, 76);
      lctx.fillStyle = '#ffffff';
      lctx.font = `bold 22px ${UI_FONT}`;
      lctx.fillText(dev.name, 16, 36);
      lctx.fillStyle = '#94a3b8';
      lctx.font = '16px monospace';
      lctx.fillText(`Port ${dev.port} | VLAN ${dev.vlan}`, 16, 64);
      const lblTex = new THREE.CanvasTexture(lblCanvas);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: lblTex, toneMapped: false }));
      sprite.scale.set(1.9, 0.62, 1);
      sprite.position.set(0, 2.15, 0);
      grp.add(sprite);

      grp.rotation.y = Math.atan2(-dev.pos[0], -dev.pos[2]) * 0.4;
      scene.add(grp);
      registerInteractive(grp, 'device', dev.id, dev.name, `Port ${dev.port} · VLAN ${dev.vlan}`);

      const portAnchor = portWorldPositions[dev.portIdx].clone().add(switchRoot.position);
      const startPos = new THREE.Vector3(dev.pos[0], 0.92, dev.pos[2]);
      const mid1 = new THREE.Vector3(dev.pos[0] * 0.62, 0.32, dev.pos[2] * 0.72 + 1.1);
      const mid2 = new THREE.Vector3(portAnchor.x * 1.1, 0.72, portAnchor.z + 1.15);
      const curve = new THREE.CatmullRomCurve3([startPos, mid1, mid2, portAnchor]);
      cableCurves[dev.id] = curve;

      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 36, 0.028, 8, false),
        new THREE.MeshStandardMaterial({ color: dev.color, emissive: dev.color, emissiveIntensity: 0.25, roughness: 0.35 })
      );
      scene.add(tube);
    });
  }

  // ---------------------------------------------------------------------------
  // 10. 互動角色與巡檢機器人
  // ---------------------------------------------------------------------------
  const animatedActors = { architect: null, technician: null, rover: null };

  function createCharacter(opts) {
    const group = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.6 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: opts.shirtColor, roughness: 0.55 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: opts.pantsColor, roughness: 0.65 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.7 });
    const legGeo = new THREE.BoxGeometry(0.18, 0.78, 0.18);
    const armGeo = new THREE.BoxGeometry(0.14, 0.56, 0.14);

    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(-0.12, 0.39, 0);
    leftLeg.castShadow = true;
    group.add(leftLeg);
    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0.12, 0.39, 0);
    rightLeg.castShadow = true;
    group.add(rightLeg);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.26), shirtMat);
    torso.position.set(0, 1.09, 0);
    torso.castShadow = true;
    group.add(torso);

    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.02), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    badge.position.set(0.11, 1.18, 0.14);
    group.add(badge);

    const leftArm = new THREE.Mesh(armGeo, shirtMat);
    leftArm.position.set(-0.32, 1.08, 0);
    leftArm.castShadow = true;
    group.add(leftArm);
    const rightArm = new THREE.Mesh(armGeo, shirtMat);
    rightArm.position.set(0.32, 1.08, 0);
    rightArm.castShadow = true;
    group.add(rightArm);

    if (opts.hasTablet) {
      const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.03), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
      tablet.position.set(0, -0.22, 0.18);
      tablet.rotation.x = -0.5;
      rightArm.add(tablet);
      rightArm.rotation.x = -0.7;
    }

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), skinMat);
    head.position.set(0, 1.6, 0);
    head.castShadow = true;
    group.add(head);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.35), hairMat);
    hair.position.set(0, 1.75, -0.01);
    group.add(hair);

    if (opts.glasses) {
      const glMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
      [-0.07, 0.07].forEach((gx) => {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.02), glMat);
        lens.position.set(gx, 1.62, 0.17);
        group.add(lens);
      });
    }

    group.position.set(...opts.pos);
    scene.add(group);
    registerInteractive(group, 'character', opts.id, opts.name, opts.role);
    return { group, leftLeg, rightLeg, leftArm, rightArm, head, waveTimer: 0 };
  }

  function buildActors() {
    animatedActors.architect = createCharacter({
      id: 'architect', name: '林工程師', role: '網路架構師 (點擊對話)',
      shirtColor: 0x0284c7, pantsColor: 0x1e293b, glasses: true, hasTablet: true, pos: [-3.3, 0, 3.3]
    });
    animatedActors.architect.group.rotation.y = 0.7;

    animatedActors.technician = createCharacter({
      id: 'technician', name: '陳技師', role: '機房維運巡檢員 (點擊互動)',
      shirtColor: 0xf59e0b, pantsColor: 0x0f172a, glasses: false, hasTablet: true, pos: [3.6, 0, -4.2]
    });

    const rover = new THREE.Group();
    const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.34, 0.95), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.6 }));
    rBody.position.y = 0.28;
    rBody.castShadow = true;
    rover.add(rBody);
    const rTop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.18, 16), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.8 }));
    rTop.position.y = 0.54;
    rover.add(rTop);
    const lidarRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 10, 24), new THREE.MeshBasicMaterial({ color: 0x10b981 }));
    lidarRing.rotation.x = Math.PI / 2;
    lidarRing.position.y = 0.56;
    rover.add(lidarRing);
    const scanBeam = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 1.4, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })
    );
    scanBeam.rotation.x = -Math.PI / 2;
    scanBeam.position.set(0, 0.45, 0.9);
    rover.add(scanBeam);
    rover.position.set(6.2, 0, 2.2);
    scene.add(rover);
    registerInteractive(rover, 'rover', 'rover', '熱像巡檢機器人 R-01', '點擊查看紅外線熱掃描');
    animatedActors.rover = { group: rover, lidarRing, scanBeam, t: 0 };
  }

  // ---------------------------------------------------------------------------
  // 11. 封包動畫（共用幾何，結束時釋放材質，避免記憶體洩漏）
  // ---------------------------------------------------------------------------
  const activePackets = [];
  const packetGeo = new THREE.OctahedronGeometry(0.12, 0);
  const haloGeo = new THREE.SphereGeometry(0.19, 12, 12);
  const MAX_PACKETS = 24;

  function spawnPacketOnCurve(deviceId, reverse, colorHex, onComplete) {
    const curve = cableCurves[deviceId];
    if (!curve || activePackets.length >= MAX_PACKETS) return;
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const haloMat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.35, depthWrite: false });
    const mesh = new THREE.Mesh(packetGeo, mat);
    mesh.add(new THREE.Mesh(haloGeo, haloMat));
    mesh.position.copy(curve.getPointAt(reverse ? 1 : 0));
    scene.add(mesh);
    activePackets.push({ mesh, mats: [mat, haloMat], curve, t: reverse ? 1 : 0, speed: 0.62, reverse, onComplete });
  }

  function clearPackets() {
    activePackets.forEach((p) => {
      scene.remove(p.mesh);
      p.mats.forEach((m) => m.dispose());
    });
    activePackets.length = 0;
  }

  let asicPulseTimer = null;
  function pulseAsicCore(colorHex) {
    if (!asicCoreGlowMat) return;
    asicCoreGlowMat.emissive.setHex(colorHex);
    asicCoreGlowMat.emissiveIntensity = 2.4;
    clearTimeout(asicPulseTimer);
    asicPulseTimer = setTimeout(() => {
      asicCoreGlowMat.emissive.setHex(0x0284c7);
      asicCoreGlowMat.emissiveIntensity = 0.75;
    }, 550);
  }

  function addCamEntry(entry) {
    if (!state.camTable.some((r) => r.port === entry.port)) {
      state.camTable.push(Object.assign({ age: 300 }, entry));
      renderCamTable();
    }
  }

  const SIMS = {
    learn: {
      badge: 'MAC 學習中', hud: 'MAC 學習', sound: 'packet',
      explain: 'PC-B (Port 5, VLAN 10) 送出乙太網路訊框，交換器讀取來源 MAC 00:1A:2B:3C:4D:02 並立即寫入 CAM 位址表！',
      voice: 'MAC 位址學習演示。PC-B 從第五埠送出乙太網路訊框，交換器自動讀取來源 MAC 位址，並寫入內部的 CAM 位址表。',
      run() {
        spawnPacketOnCurve('pcB', false, 0x22d3ee, () => {
          pulseAsicCore(0x22d3ee);
          playSound('select');
          addCamEntry({ dev: 'PC-B 設計工作站', mac: '00:1A:2B:3C:4D:02', port: 5, vlan: 10 });
          spawnPacketOnCurve('pcA', true, 0x22d3ee);
        });
      }
    },
    flood: {
      badge: '未知單播泛洪', hud: '泛洪 (Flooding)', sound: 'flood',
      explain: 'PC-A 送出目的 MAC 不在表中的訊框 → ASIC 查表未命中，將訊框複製並泛洪（Flood）至同 VLAN 10 的所有其他埠（Port 5 與 Port 12）！',
      voice: '未知單播泛洪演示。因為目的 MAC 位址尚未記錄在位址表中，交換器會將訊框複製並泛洪送往同一個 VLAN 內的所有其他連接埠。',
      run() {
        spawnPacketOnCurve('pcA', false, 0xfbbf24, () => {
          pulseAsicCore(0xfbbf24);
          playSound('flood');
          spawnPacketOnCurve('pcB', true, 0xfbbf24);
          spawnPacketOnCurve('srvC', true, 0xfbbf24);
        });
      }
    },
    unicast: {
      badge: '單播線速轉發', hud: '單播轉發', sound: 'packet',
      explain: 'PC-A 傳送訊框至 Server-C → CAM 表命中 Port 12！ASIC 直接建立 Port 1 ↔ Port 12 專屬點對點通道，其餘連接埠完全不受干擾。',
      voice: '精準單播轉發演示。CAM 位址表成功命中第十二埠，主交換晶片立即建立第一埠到第十二埠的專屬線速通道，完全不干擾其他設備。',
      run() {
        addCamEntry({ dev: 'Server-C 資料庫', mac: '00:1A:2B:3C:4D:03', port: 12, vlan: 10 });
        spawnPacketOnCurve('pcA', false, 0x34d399, () => {
          pulseAsicCore(0x34d399);
          playSound('select');
          spawnPacketOnCurve('srvC', true, 0x34d399);
        });
      }
    },
    vlan: {
      badge: 'VLAN 隔離生效', hud: 'VLAN 20 隔離', sound: 'packet',
      explain: '財務部 PC-D (VLAN 20) 發送廣播訊框 → 交換器檢查 802.1Q VLAN 標籤，嚴格阻斷訊框進入 VLAN 10（研發/資料庫），保護部門資安！',
      voice: 'VLAN 邏輯隔離演示。財務部終端位於 VLAN 20，交換器依據標籤嚴格阻隔廣播訊框進入 VLAN 10，有效防止廣播風暴並保障部門資安。',
      run() {
        addCamEntry({ dev: 'PC-D 財務終端', mac: '00:1A:2B:3C:4D:04', port: 18, vlan: 20 });
        spawnPacketOnCurve('pcD', false, 0xa855f7, () => {
          pulseAsicCore(0xa855f7);
          playSound('click');
          spawnPacketOnCurve('pcD', true, 0xa855f7);
        });
      }
    },
    hub: {
      badge: 'Hub 碰撞模擬', hud: 'Hub 碰撞警告', sound: 'flood',
      explain: '【對比模式：傳統 Hub】無 MAC 表與隔離機制，PC-A 與 PC-D 同時發送訊框導致全埠碰撞（紅光），頻寬被迫共享且效能驟降！',
      voice: '傳統集線器對比模擬。集線器沒有 MAC 位址表，所有連接埠共用同一個碰撞網域，同時發送資料就會發生嚴重碰撞與頻寬壅塞。',
      run() {
        spawnPacketOnCurve('pcA', false, 0xf43f5e, () => {
          pulseAsicCore(0xf43f5e);
          playSound('wrong');
          ['pcB', 'srvC', 'pcD'].forEach((id) => spawnPacketOnCurve(id, true, 0xf43f5e));
        });
        spawnPacketOnCurve('pcD', false, 0xf43f5e);
      }
    }
  };

  let simResetTimer = null;
  function runSimulation(mode, opts) {
    const sim = SIMS[mode];
    if (!sim) return;
    const silent = (opts && opts.silent) || (player.active && !player.paused);
    state.simMode = mode;
    playSound(sim.sound);
    $('sim-status-badge').textContent = sim.badge;
    $('hud-mode-tag').textContent = sim.hud;
    $('sim-explain').textContent = sim.explain;
    if (!silent) speakText(sim.voice, { label: '講解：' + sim.badge });
    sim.run();
    clearTimeout(simResetTimer);
    simResetTimer = setTimeout(() => {
      state.simMode = 'idle';
      $('hud-mode-tag').textContent = 'L2 交換中';
    }, 6000);
  }

  function flushCam() {
    state.camTable = [];
    renderCamTable();
    $('sim-explain').textContent = 'CAM 位址表已清空！現在執行「MAC 位址學習」或「未知單播泛洪」，即可觀察交換器如何重新建立表單。';
    playSound('click');
  }

  // ---------------------------------------------------------------------------
  // 12. Raycasting（點擊與滑鼠提示，提示以 rAF 節流）
  // ---------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const mouseNDC = new THREE.Vector2();
  const tooltipEl = $('tooltip-3d');
  let hoverQueued = null;

  function getHitAt(clientX, clientY) {
    const rect = canvasEl.getBoundingClientRect();
    mouseNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    mouseNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouseNDC, camera);
    const hits = raycaster.intersectObjects(interactiveObjects, false);
    return hits.length > 0 ? hits[0].object.userData.interactive : null;
  }

  function queueHover(x, y) {
    hoverQueued = { x, y };
  }

  function hideTooltip() {
    tooltipEl.classList.add('hidden');
  }

  function processHover() {
    if (!hoverQueued) return;
    const { x, y } = hoverQueued;
    hoverQueued = null;
    const hit = getHitAt(x, y);
    if (hit) {
      $('tooltip-title').textContent = hit.label;
      $('tooltip-sub').textContent = hit.sub || '';
      tooltipEl.style.left = Math.min(window.innerWidth - 240, x + 14) + 'px';
      tooltipEl.style.top = Math.max(12, y - 36) + 'px';
      tooltipEl.classList.remove('hidden');
      canvasEl.style.cursor = 'pointer';
    } else {
      hideTooltip();
      canvasEl.style.cursor = '';
    }
  }

  function handleSceneClick(clientX, clientY) {
    const hit = getHitAt(clientX, clientY);
    if (!hit) return;
    if (player.active) pausePlayer();

    if (hit.type === 'part') {
      selectPart(hit.id, true);
    } else if (hit.type === 'character') {
      interactWithCharacter(hit.id);
    } else if (hit.type === 'rover') {
      interactWithRover();
    } else if (hit.type === 'device') {
      const dev = END_DEVICES.find((d) => d.id === hit.id);
      if (dev) {
        showSpeech('🖥️', dev.name, `Port ${dev.port} · VLAN ${dev.vlan}`, `MAC 位址：${dev.mac}。點擊下方按鈕可直接從這台終端發送測試訊框至交換器！`, [
          { label: '發送單播訊框', fn: () => runSimulation('unicast') },
          { label: '測試 VLAN 隔離', fn: () => runSimulation('vlan') }
        ]);
        playSound('click');
      }
    } else if (hit.type === 'display') {
      if (hit.id === 'noc') {
        focusCamera(0, 1.32, 8.2, [0, 4.1, -6.5]);
        showSpeech('📊', 'NOC 網路戰情主螢幕', '即時全埠遙測', `目前背板吞吐量 ${state.telemetry.throughput.toFixed(1)} Gbps，平均轉發延遲僅 ${state.telemetry.latency.toFixed(1)} 微秒，24 個連接埠皆維持全雙工運作。`);
      } else if (hit.id === 'cam') {
        focusCamera(0.55, 1.25, 4.8, [-5.5, 2.0, -3.2]);
        switchTab('principle');
        openPanel(true);
      } else if (hit.id === 'thermal') {
        focusCamera(-0.55, 1.25, 4.8, [5.5, 2.0, -3.2]);
        showSpeech('🌡️', '溫控與風扇遙測屏', 'PWM 智慧散熱', `ASIC 晶片目前溫度 ${state.telemetry.temp.toFixed(1)}°C，三組軸流風扇以 ${Math.round(state.telemetry.rpm)} RPM 穩定排熱。`);
      }
      playSound('select');
    }
  }

  // ---------------------------------------------------------------------------
  // 13. UI：對話框、角色互動、拆解、元件選取、分頁、表格、測驗
  // ---------------------------------------------------------------------------
  function showSpeech(avatar, name, role, text, actions, voiceOpts) {
    $('speech-avatar').textContent = avatar;
    $('speech-name').textContent = name;
    $('speech-role').textContent = role;
    $('speech-text').textContent = text;
    const actEl = $('speech-actions');
    actEl.innerHTML = '';
    (actions || []).forEach((a) => {
      const btn = document.createElement('button');
      btn.className = 'chip chip-cyan px-2.5 py-1';
      btn.textContent = a.label;
      btn.addEventListener('click', a.fn);
      actEl.appendChild(btn);
    });
    $('speech-bubble').classList.remove('hidden');
    hideCaption();
    speakText(text, Object.assign({ label: `${name}語音對話`, captionLabel: name }, voiceOpts || {}));
  }

  function closeSpeech() {
    $('speech-bubble').classList.add('hidden');
  }

  function interactWithCharacter(id) {
    playSound('select');
    if (id === 'architect') {
      animatedActors.architect.waveTimer = 2.0;
      focusCamera(-0.42, 1.18, 6.2, [-2.5, 1.4, 2.5]);
      showSpeech('👨‍💻', '林工程師', '網路架構師',
        '嗨！交換器之所以能讓整個辦公室同時高速上網不打架，全靠內部的 Switching ASIC 晶片與 CAM 位址表。想直接看全拆解構造，還是看封包怎麼跑？',
        [
          { label: '全拆解看 ASIC', fn: () => { setExplode(100); selectPart('asicModule', true); } },
          { label: '演練單播轉發', fn: () => { switchTab('principle'); runSimulation('unicast'); } }
        ],
        { pitch: 0.95, label: '林工程師解說中' });
    } else if (id === 'technician') {
      state.techPatrol = !state.techPatrol;
      const pos = animatedActors.technician.group.position;
      focusCamera(0.35, 1.18, 6.5, [pos.x, 1.4, pos.z]);
      showSpeech('👩‍🔧', '陳技師', '機房維運巡檢員',
        state.techPatrol
          ? '好的，我繼續沿機櫃走道巡檢光纖模組與 PoE+ 供電狀態！隨時可以點擊我暫停回報。'
          : '我已暫停巡檢！剛檢查完 24 埠 RJ45 與 4 個 10G SFP+ 光纖埠，目前 CRC 錯誤封包數為 0，散熱風道非常順暢。',
        [
          { label: state.techPatrol ? '暫停巡檢' : '繼續巡檢', fn: () => interactWithCharacter('technician') },
          { label: '檢查散熱風扇', fn: () => selectPart('fanArray', true) }
        ],
        { pitch: 1.12, label: '陳技師回報中' });
    }
  }

  function interactWithRover() {
    playSound('select');
    state.roverActive = !state.roverActive;
    const pos = animatedActors.rover.group.position;
    focusCamera(0.6, 1.15, 5.2, [pos.x, 0.7, pos.z]);
    showSpeech('🤖', '熱像巡檢機器人 R-01', '自主紅外線監測',
      `紅外線掃描回報：交換器 ASIC 表面溫度 ${state.telemetry.temp.toFixed(1)}°C（正常範圍），電源模組 38.6°C。目前狀態：${state.roverActive ? '自主巡航中' : '已定點待命'}。`,
      [{ label: state.roverActive ? '定點待命' : '恢復巡航', fn: () => interactWithRover() }],
      { pitch: 1.22, rate: 1.08, label: '巡檢機器人語音回報', captionLabel: 'R-01' });
  }

  function setExplode(percent) {
    const clamped = Math.max(0, Math.min(100, percent));
    state.explodeTarget = clamped / 100;
    const slider = $('explode-slider');
    slider.value = clamped;
    slider.setAttribute('aria-valuetext', Math.round(clamped) + '%');
    $('explode-val').textContent = Math.round(clamped) + '%';
    playSound('servo');
  }

  const HIGHLIGHT = new THREE.Color(0x0ea5e9);
  const BLACK = new THREE.Color(0x000000);

  function selectPart(partId, moveCam, opts) {
    const part = PARTS_DATA.find((p) => p.id === partId);
    if (!part) return;
    state.selectedPartId = partId;
    const silent = (opts && opts.silent) || (player.active && !player.paused);

    if (!(opts && opts.quiet)) playSound('select');
    if (moveCam && state.explodeTarget < 0.45 && partId !== 'topCover' && partId !== 'frontPanel') setExplode(80);

    $('part-badge').textContent = part.badge;
    $('part-title').textContent = `${part.name} (${part.en})`;
    $('part-desc').textContent = part.desc;
    $('part-specs').innerHTML = part.specs
      .map(([k, v]) => `<div class="bg-slate-950/60 rounded-lg px-2 py-1 border border-slate-700/50"><span class="text-slate-400">${k}：</span><span class="text-sky-200 font-semibold">${v}</span></div>`)
      .join('');

    document.querySelectorAll('.part-list-btn').forEach((btn) => {
      const active = btn.dataset.partId === partId;
      btn.classList.toggle('border-cyan-400/80', active);
      btn.classList.toggle('bg-cyan-500/20', active);
      btn.setAttribute('aria-current', active ? 'true' : 'false');
    });

    Object.keys(switchParts).forEach((k) => {
      switchParts[k].mats.forEach((m) => {
        if (m === asicCoreGlowMat) return;
        if (k === partId) {
          m.emissive.copy(HIGHLIGHT);
          m.emissiveIntensity = 0.28;
        } else if (m.userData.baseEmissive !== undefined) {
          m.emissive.setHex(m.userData.baseEmissive);
          m.emissiveIntensity = m.userData.baseIntensity;
        } else {
          m.emissive.copy(BLACK);
          m.emissiveIntensity = 0;
        }
      });
    });

    if (moveCam) {
      const explode = Math.max(state.explodeTarget, partId === 'topCover' || partId === 'frontPanel' ? 0 : 0.45);
      const targetWorld = new THREE.Vector3(...part.offset).multiplyScalar(explode).add(switchRoot.position);
      const camVec = new THREE.Vector3(...part.camOffset);
      const radius = camVec.length();
      const theta = Math.atan2(camVec.x, camVec.z);
      const phi = Math.acos(Math.max(-1, Math.min(1, camVec.y / radius)));
      focusCamera(theta, phi, Math.max(4.5, radius * 0.92), [targetWorld.x, targetWorld.y, targetWorld.z]);
      if (!silent) speakText(`${part.name}。${part.desc}`, { label: `元件講解：${part.name}` });
    }
    switchTab('structure');
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isAct = btn.dataset.tab === tabName;
      btn.classList.toggle('tab-active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
    document.querySelectorAll('.tab-content').forEach((el) => {
      el.classList.toggle('hidden', el.id !== 'tab-' + tabName);
    });
    $('panel-body').scrollTop = 0;
  }

  function renderPartList() {
    const list = $('part-list');
    list.innerHTML = PARTS_DATA.map((p, idx) => `
      <button data-part-id="${p.id}" class="part-list-btn w-full text-left px-3 py-2 rounded-xl bg-slate-900/65 hover:bg-sky-500/20 border border-slate-700/60 transition flex items-center justify-between gap-2">
        <div>
          <div class="font-bold text-slate-100">${idx + 1}. ${p.name}</div>
          <div class="text-[10px] text-slate-400">${p.en}</div>
        </div>
        <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 shrink-0">${p.badge}</span>
      </button>`).join('');
    list.querySelectorAll('.part-list-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (player.active) pausePlayer();
        selectPart(btn.dataset.partId, true);
        if (ENV.mobile) openPanel(false);
      });
    });
  }

  function renderCamTable() {
    const tbody = $('cam-table-body');
    if (state.camTable.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="py-3 text-center text-amber-300">CAM 表目前為空，請觸發封包學習</td></tr>';
      return;
    }
    tbody.innerHTML = state.camTable.map((r) => `
      <tr class="text-slate-200">
        <td class="py-1.5 font-sans font-medium">${r.dev}</td>
        <td class="py-1.5 text-cyan-300">${r.mac}</td>
        <td class="py-1.5 font-bold text-emerald-300">P${r.port}</td>
        <td class="py-1.5"><span class="px-1.5 py-0.5 rounded ${r.vlan === 20 ? 'bg-amber-500/25 text-amber-200' : 'bg-sky-500/25 text-sky-200'}">V${r.vlan}</span></td>
      </tr>`).join('');
  }

  function renderQuiz() {
    const q = QUIZ_QUESTIONS[state.quizIndex];
    state.quizAnswered = false;
    $('quiz-score').textContent = state.quizScore;
    $('quiz-total').textContent = QUIZ_QUESTIONS.length;
    $('quiz-progress').textContent = `第 ${state.quizIndex + 1} 題 / 共 ${QUIZ_QUESTIONS.length} 題`;
    $('quiz-question').textContent = q.q;

    const fb = $('quiz-feedback');
    fb.classList.add('hidden');
    $('btn-quiz-next').classList.add('hidden');
    $('btn-quiz-restart').classList.add('hidden');

    const optsEl = $('quiz-options');
    optsEl.innerHTML = q.opts.map((opt, idx) => `
      <button data-idx="${idx}" class="quiz-opt-btn w-full text-left px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-sky-500/25 border border-slate-700 text-slate-100 transition">
        <span class="font-bold text-cyan-300 mr-1.5">${String.fromCharCode(65 + idx)}.</span>${opt}
      </button>`).join('');

    optsEl.querySelectorAll('.quiz-opt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.quizAnswered) return;
        state.quizAnswered = true;
        const chosen = Number(btn.dataset.idx);
        const isCorrect = chosen === q.ans;
        if (isCorrect) {
          state.quizScore++;
          $('quiz-score').textContent = state.quizScore;
          playSound('correct');
        } else {
          playSound('wrong');
        }
        optsEl.querySelectorAll('.quiz-opt-btn').forEach((b) => {
          const i = Number(b.dataset.idx);
          if (i === q.ans) b.className = 'quiz-opt-btn w-full text-left px-3 py-2 rounded-xl bg-emerald-500/30 border border-emerald-400 text-emerald-100';
          else if (i === chosen) b.className = 'quiz-opt-btn w-full text-left px-3 py-2 rounded-xl bg-rose-500/30 border border-rose-400 text-rose-100';
          else b.classList.add('opacity-50');
          b.disabled = true;
        });

        const last = state.quizIndex >= QUIZ_QUESTIONS.length - 1;
        const correctLetter = String.fromCharCode(65 + q.ans);
        fb.textContent = (isCorrect ? '✅ 答對了！' : `❌ 正確答案是 ${correctLetter}。`) + q.exp;
        let voiceText = (isCorrect ? '答對了！' : `再想想看，正確答案是 ${correctLetter}。`) + q.exp;
        if (last) voiceText += `測驗結束，你答對了 ${state.quizScore} 題，共 ${QUIZ_QUESTIONS.length} 題。` + (state.quizScore === QUIZ_QUESTIONS.length ? '太棒了，全部答對！' : '可以重新測驗再挑戰一次喔！');
        speakText(voiceText, { label: '測驗解析語音', captionLabel: '解析' });
        fb.className = `rounded-xl p-2.5 text-xs ${isCorrect ? 'bg-emerald-500/15 border border-emerald-400/40 text-emerald-200' : 'bg-rose-500/15 border border-rose-400/40 text-rose-200'}`;
        fb.classList.remove('hidden');
        $(last ? 'btn-quiz-restart' : 'btn-quiz-next').classList.remove('hidden');
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 14. 語音播放器引擎（完整課程 + 快速導覽 共用）
  // ---------------------------------------------------------------------------
  const player = {
    active: false,
    mode: null,        // 'lesson' | 'tour'
    items: [],
    index: 0,
    paused: false,
    finished: false,
    timers: [],
    advanceTimer: null,
    token: 0
  };

  function clearPlayerTimers() {
    player.timers.forEach(clearTimeout);
    player.timers = [];
    clearTimeout(player.advanceTimer);
  }

  function runPlayerAction(action) {
    const [kind, arg] = action.split(':');
    if (kind === 'sim') runSimulation(arg, { silent: true });
    else if (kind === 'part') selectPart(arg, true, { silent: true });
    else if (kind === 'explode') setExplode(Number(arg));
    else if (kind === 'flushCam') flushCam();
    else if (kind === 'resetCam') focusCamera(DEFAULT_CAM.theta, DEFAULT_CAM.phi, DEFAULT_CAM.radius, DEFAULT_CAM.target.toArray());
  }

  function updatePlayerUI() {
    const item = player.items[player.index];
    if (!item) return;
    const isLesson = player.mode === 'lesson';
    $('player-mode').textContent = isLesson ? '語音課程' : '快速導覽';
    $('player-mode').className = 'px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ' + (isLesson ? 'bg-amber-500/25 text-amber-200' : 'bg-violet-500/30 text-violet-200');
    $('player-step').textContent = `${player.index + 1} / ${player.items.length}`;
    $('player-title').textContent = item.title;
    $('player-goal').textContent = isLesson ? '🎯 ' + item.goal : item.narration;
    $('player-progress-bar').style.width = ((player.index + 1) / player.items.length) * 100 + '%';
    swapIcon('player-toggle-icon', player.paused ? 'play' : 'pause', '');
    $('btn-player-toggle').setAttribute('aria-label', player.paused ? '繼續' : '暫停');
    $('btn-player-toggle').title = player.paused ? '繼續 (空白鍵)' : '暫停 (空白鍵)';
    $('btn-lesson').classList.toggle('is-active', isLesson);
    $('btn-tour').classList.toggle('is-active', !isLesson);
    $('tour-btn-text').textContent = !isLesson ? '結束導覽' : '快速導覽';
    renderLessonList();
  }

  function playItem(idx) {
    clearPlayerTimers();
    clearPackets();
    closeSpeech();
    player.index = Math.max(0, Math.min(player.items.length - 1, idx));
    player.paused = false;
    player.finished = false;
    const token = ++player.token;
    const item = player.items[player.index];

    if (item.tab) switchTab(item.tab);
    if (typeof item.explode === 'number') setExplode(item.explode * 100);
    if (item.part) selectPart(item.part, true, { silent: true, quiet: true });
    if (item.cam) focusCamera(item.cam.theta, item.cam.phi, item.cam.radius, item.cam.target);
    (item.actions || []).forEach(([action, delay]) => {
      player.timers.push(setTimeout(() => {
        if (player.active && player.token === token) runPlayerAction(action);
      }, delay));
    });

    if (player.mode === 'lesson') {
      state.lessonProgress.last = player.index;
      saveLessonProgress();
    }
    updatePlayerUI();

    speakText(item.narration, {
      label: `${player.mode === 'lesson' ? '課程' : '導覽'}第 ${player.index + 1} 章：${item.title}`,
      captionLabel: player.mode === 'lesson' ? `第 ${player.index + 1} 章` : '導覽',
      force: true
    }).then((finished) => {
      if (!finished || !player.active || player.token !== token) return;
      player.finished = true;
      if (player.mode === 'lesson' && !state.lessonProgress.done.includes(player.index)) {
        state.lessonProgress.done.push(player.index);
        saveLessonProgress();
        renderLessonList();
      }
      if (player.index >= player.items.length - 1) {
        player.advanceTimer = setTimeout(() => {
          if (player.token !== token) return;
          const wasLesson = player.mode === 'lesson';
          stopPlayer(true);
          if (wasLesson) {
            switchTab('quiz');
            openPanel(true);
            toast('🎉 課程完成！試試看隨堂測驗吧。');
          }
        }, 1200);
      } else {
        player.advanceTimer = setTimeout(() => {
          if (player.active && player.token === token && !player.paused) playItem(player.index + 1);
        }, 1400);
      }
    });
  }

  function startPlayer(mode, startIdx) {
    firstInteraction();
    stopVoiceNarration();
    player.active = true;
    player.mode = mode;
    player.items = mode === 'lesson' ? LESSON_CHAPTERS : TOUR_STOPS;
    document.body.classList.add('player-on');
    $('player').classList.remove('hidden');
    // 手機直式：收合底部抽屜，讓 3D 畫面完整呈現（進度改由上方播放器顯示）
    if (ENV.mobile && !ENV.landscapePhone) openPanel(false);
    playItem(startIdx || 0);
    refreshViewGoalSoon();
  }

  function stopPlayer(silent) {
    if (!player.active) return;
    player.active = false;
    player.token++;
    clearPlayerTimers();
    stopVoiceNarration();
    document.body.classList.remove('player-on');
    $('player').classList.add('hidden');
    $('btn-lesson').classList.remove('is-active');
    $('btn-tour').classList.remove('is-active');
    $('tour-btn-text').textContent = '快速導覽';
    renderLessonList();
    if (!silent) playSound('click');
  }

  function pausePlayer() {
    if (!player.active || player.paused) return;
    player.paused = true;
    clearTimeout(player.advanceTimer);
    Voice.pause();
    updatePlayerUI();
  }

  function resumePlayer() {
    if (!player.active || !player.paused) return;
    player.paused = false;
    if (player.finished) {
      // 本章旁白已唸完、正在等待換章時被暫停：直接進入下一章
      if (player.index >= player.items.length - 1) stopPlayer(true);
      else playItem(player.index + 1);
    } else if (Voice.isPaused()) {
      Voice.resume();
      updatePlayerUI();
    } else {
      // 旁白已被其他語音（例如點擊元件解說）取代：重新播放本章
      playItem(player.index);
    }
  }

  function togglePlayerPause() {
    if (player.paused) resumePlayer();
    else pausePlayer();
  }

  // ---------------------------------------------------------------------------
  // 15. 語音課程分頁與設定介面
  // ---------------------------------------------------------------------------
  function renderLessonList() {
    const list = $('lesson-list');
    const doneSet = new Set(state.lessonProgress.done);
    list.innerHTML = LESSON_CHAPTERS.map((ch, i) => {
      const current = player.active && player.mode === 'lesson' && player.index === i;
      const secs = Voice.estimateSeconds(ch.narration);
      return `<li><button class="lesson-item${current ? ' is-current' : ''}${doneSet.has(i) ? ' is-done' : ''}" data-idx="${i}" ${current ? 'aria-current="step"' : ''}>
        <span class="lesson-num">${doneSet.has(i) ? '✓' : i + 1}</span>
        <span class="flex-1 min-w-0"><span class="block font-bold text-slate-100 truncate">${ch.title}</span><span class="block text-[10px] text-slate-400 truncate">${ch.goal}</span></span>
        <span class="text-[10px] text-slate-400 shrink-0">${current ? '▶ 播放中' : '約 ' + secs + ' 秒'}</span>
      </button></li>`;
    }).join('');
    list.querySelectorAll('.lesson-item').forEach((btn) => {
      btn.addEventListener('click', () => startPlayer('lesson', Number(btn.dataset.idx)));
    });

    const done = doneSet.size;
    $('lesson-done-text').textContent = `完成 ${done} / ${LESSON_CHAPTERS.length}`;
    $('lesson-done-bar').style.width = (done / LESSON_CHAPTERS.length) * 100 + '%';
    const resumeBtn = $('btn-lesson-resume');
    const last = state.lessonProgress.last || 0;
    resumeBtn.textContent = last > 0 ? `繼續第 ${last + 1} 章` : '繼續上次進度';
    resumeBtn.disabled = last === 0;
    resumeBtn.classList.toggle('opacity-50', last === 0);
  }

  function renderLessonMeta() {
    $('lesson-count').textContent = LESSON_CHAPTERS.length;
    const total = LESSON_CHAPTERS.reduce((s, ch) => s + Voice.estimateSeconds(ch.narration) + 2, 0);
    $('lesson-duration').textContent = Math.max(1, Math.round(total / 60));
  }

  function populateVoiceSelect() {
    const sel = $('set-voice');
    const current = Voice.settings.voiceURI;
    const voices = Voice.getVoices();
    sel.innerHTML = '<option value="">自動（優先台灣中文）</option>' +
      voices.map((v) => `<option value="${v.voiceURI.replace(/"/g, '&quot;')}">${v.name} (${v.lang})</option>`).join('');
    sel.value = voices.some((v) => v.voiceURI === current) ? current : '';
  }

  function initVoiceSettingsUI() {
    const s = Voice.settings;
    $('voice-unsupported').classList.toggle('hidden', Voice.supported);
    $('set-voice-enabled').checked = s.enabled;
    $('set-captions').checked = s.captions;
    $('set-rate').value = s.rate;
    $('set-rate-val').textContent = Number(s.rate).toFixed(1) + '×';
    $('set-pitch').value = s.pitch;
    $('set-pitch-val').textContent = Number(s.pitch).toFixed(2);
    populateVoiceSelect();
    Voice.on('voices', populateVoiceSelect);

    $('set-voice-enabled').addEventListener('change', (e) => {
      if (e.target.checked !== Voice.settings.enabled) toggleVoice();
    });
    $('set-captions').addEventListener('change', (e) => {
      Voice.setSetting('captions', e.target.checked);
      if (!e.target.checked) hideCaption();
    });
    $('set-rate').addEventListener('input', (e) => {
      Voice.setSetting('rate', Number(e.target.value));
      $('set-rate-val').textContent = Number(e.target.value).toFixed(1) + '×';
    });
    $('set-rate').addEventListener('change', () => { renderLessonMeta(); renderLessonList(); });
    $('set-pitch').addEventListener('input', (e) => {
      Voice.setSetting('pitch', Number(e.target.value));
      $('set-pitch-val').textContent = Number(e.target.value).toFixed(2);
    });
    $('set-voice').addEventListener('change', (e) => Voice.setSetting('voiceURI', e.target.value));
    $('btn-voice-test').addEventListener('click', () => {
      if (!Voice.settings.enabled) toggleVoice();
      speakText('你好，我是交換器實驗室的語音老師。目前語速 ' + Number(Voice.settings.rate).toFixed(1) + ' 倍。', { label: '試聽語音', captionLabel: '試聽' });
    });
  }

  // ---------------------------------------------------------------------------
  // 16. 版面：面板開關、尺寸量測、Toast
  // ---------------------------------------------------------------------------
  function openPanel(open) {
    state.panelOpen = open;
    document.body.classList.toggle('panel-open', open);
    $('btn-toggle-panel').setAttribute('aria-expanded', String(open));
    refreshViewGoalSoon();
  }

  function refreshViewGoalSoon() {
    // 等待 CSS transition 完成後再量測面板位置
    viewGoal = computeViewOffsetGoal();
    setTimeout(() => { viewGoal = computeViewOffsetGoal(); }, 380);
  }

  function measureLayout() {
    const root = document.documentElement;
    const header = $('app-header');
    const dock = $('dock');
    root.style.setProperty('--header-h', Math.round(header.getBoundingClientRect().height) + 'px');
    root.style.setProperty('--dock-h', Math.round(dock.firstElementChild.getBoundingClientRect().height) + 'px');
  }

  function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    measureLayout();
    refreshViewGoalSoon();
  }

  function toast(message, action) {
    const stack = $('toast-stack');
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    const span = document.createElement('span');
    span.textContent = message;
    el.appendChild(span);
    if (action) {
      const btn = document.createElement('button');
      btn.textContent = action.label;
      btn.addEventListener('click', () => { action.fn(); el.remove(); });
      el.appendChild(btn);
    }
    const x = document.createElement('button');
    x.className = 'toast-x';
    x.setAttribute('aria-label', '關閉');
    x.textContent = '✕';
    x.addEventListener('click', () => el.remove());
    el.appendChild(x);
    stack.appendChild(el);
    if (!action) setTimeout(() => el.remove(), 5000);
    return el;
  }

  // ---------------------------------------------------------------------------
  // 17. 事件綁定
  // ---------------------------------------------------------------------------
  function on(id, ev, fn) {
    const el = $(id);
    if (el) el.addEventListener(ev, fn);
  }

  function bindUIEvents() {
    on('btn-reset-view', 'click', () => { stopPlayer(true); resetCameraToPanorama(); });
    on('btn-lesson', 'click', () => {
      if (player.active && player.mode === 'lesson') stopPlayer();
      else startPlayer('lesson', 0);
    });
    on('btn-tour', 'click', () => {
      if (player.active && player.mode === 'tour') stopPlayer();
      else startPlayer('tour', 0);
      playSound('click');
    });
    on('btn-player-prev', 'click', () => playItem(player.index - 1));
    on('btn-player-next', 'click', () => playItem(player.index + 1));
    on('btn-player-toggle', 'click', togglePlayerPause);
    on('btn-player-stop', 'click', () => stopPlayer());

    on('btn-lesson-start', 'click', () => startPlayer('lesson', 0));
    on('btn-lesson-resume', 'click', () => startPlayer('lesson', state.lessonProgress.last || 0));
    on('btn-lesson-reset-progress', 'click', () => {
      state.lessonProgress = { last: 0, done: [] };
      saveLessonProgress();
      renderLessonList();
      toast('已清除課程進度');
    });

    on('btn-voice', 'click', toggleVoice);
    on('btn-speak-current', 'click', speakCurrentTab);
    on('btn-stop-speech', 'click', () => { if (player.active) pausePlayer(); else stopVoiceNarration(); });
    on('btn-voice-settings', 'click', () => {
      switchTab('lesson');
      openPanel(true);
      setTimeout(() => $('voice-settings').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    });
    on('btn-speak-role', 'click', () => { switchTab('role'); speakCurrentTab(); });
    on('btn-speak-part', 'click', () => {
      const p = PARTS_DATA.find((item) => item.id === state.selectedPartId) || PARTS_DATA[2];
      speakText(`${p.name}。${p.desc}`, { label: `講解：${p.name}` });
    });
    on('btn-speak-quiz', 'click', () => speakText(quizSpeech(QUIZ_QUESTIONS[state.quizIndex], state.quizIndex), { label: `朗讀第 ${state.quizIndex + 1} 題`, captionLabel: '題目' }));
    on('btn-audio', 'click', toggleAudio);

    on('btn-toggle-panel', 'click', () => { openPanel(!state.panelOpen); playSound('click'); });
    on('sheet-handle', 'click', () => openPanel(false));
    on('btn-close-speech', 'click', closeSpeech);

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => { switchTab(btn.dataset.tab); playSound('click'); });
    });

    on('explode-slider', 'input', (e) => setExplode(Number(e.target.value)));
    on('btn-assemble', 'click', () => setExplode(0));
    on('btn-half-explode', 'click', () => setExplode(50));
    on('btn-full-explode', 'click', () => setExplode(100));
    on('btn-part-explode-focus', 'click', () => setExplode(100));

    on('btn-send-packet', 'click', () => { switchTab('principle'); runSimulation('unicast'); });
    on('btn-sim-hub', 'click', () => runSimulation('hub'));
    on('btn-sim-switch', 'click', () => runSimulation('unicast'));
    on('btn-op-learn', 'click', () => runSimulation('learn'));
    on('btn-op-flood', 'click', () => runSimulation('flood'));
    on('btn-op-unicast', 'click', () => runSimulation('unicast'));
    on('btn-op-vlan', 'click', () => runSimulation('vlan'));
    on('btn-flush-cam', 'click', flushCam);

    on('btn-focus-architect', 'click', () => interactWithCharacter('architect'));
    on('btn-focus-tech', 'click', () => interactWithCharacter('technician'));
    on('btn-focus-rover', 'click', () => interactWithRover());

    on('btn-quiz-next', 'click', () => { state.quizIndex++; renderQuiz(); playSound('click'); });
    on('btn-quiz-restart', 'click', () => { state.quizIndex = 0; state.quizScore = 0; renderQuiz(); playSound('click'); });

    // 手機底部抽屜：向下滑動收合
    let sheetStartY = null;
    const handle = $('sheet-handle');
    handle.addEventListener('touchstart', (e) => { sheetStartY = e.touches[0].clientY; }, { passive: true });
    handle.addEventListener('touchend', (e) => {
      if (sheetStartY !== null && e.changedTouches[0].clientY - sheetStartY > 30) openPanel(false);
      sheetStartY = null;
    });

    // 鍵盤快捷鍵
    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const key = e.key;
      if (key === ' ' && player.active) { e.preventDefault(); togglePlayerPause(); }
      else if (key === 'Escape') { if (player.active) stopPlayer(); else closeSpeech(); }
      else if (key === 'ArrowRight') { if (player.active) playItem(player.index + 1); else orbit(-40, 0, 0.0065); }
      else if (key === 'ArrowLeft') { if (player.active) playItem(player.index - 1); else orbit(40, 0, 0.0065); }
      else if (key === 'ArrowUp') { e.preventDefault(); orbit(0, 30, 0.0065); }
      else if (key === 'ArrowDown') { e.preventDefault(); orbit(0, -30, 0.0065); }
      else if (key === '+' || key === '=') zoomBy(-1);
      else if (key === '-' || key === '_') zoomBy(1);
      else if (key === 'r' || key === 'R') resetCameraToPanorama();
      else if (key === 'p' || key === 'P') openPanel(!state.panelOpen);
    });

    window.addEventListener('resize', onResize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => { measureLayout(); refreshViewGoalSoon(); });
      ro.observe($('app-header'));
      ro.observe($('dock').firstElementChild);
    }

    // 分頁切到背景：停止渲染與環境音，節省電力
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        setAmbient(false);
        if (player.active && !player.paused) pausePlayer();
      } else {
        setAmbient(state.audioEnabled);
        clock.getDelta();
      }
    });

    // 第一次點擊任何地方時解鎖音效與 iOS 語音
    document.addEventListener('pointerdown', firstInteraction, { once: true, capture: true });
  }

  // ---------------------------------------------------------------------------
  // 18. 主動畫迴圈
  // ---------------------------------------------------------------------------
  const clock = new THREE.Clock();
  let lastTelemetryUpdate = 0;
  let lastDisplayRedraw = 0;
  let autoAmbientPacketTimer = 0;
  let firstFrame = true;

  function animate() {
    requestAnimationFrame(animate);
    if (document.hidden) return;

    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.getElapsedTime();

    updateCameraTransform();
    processHover();

    state.explodeCurrent += (state.explodeTarget - state.explodeCurrent) * (ENV.reducedMotion ? 0.3 : 0.09);
    Object.keys(switchParts).forEach((k) => {
      const p = switchParts[k];
      p.group.position.copy(p.offsetVec).multiplyScalar(state.explodeCurrent);
    });
    explodeGuideLines.forEach((g) => {
      g.line.visible = state.explodeCurrent > 0.04;
      g.line.scale.setScalar(Math.max(0.001, state.explodeCurrent));
    });

    const fanSpeed = (state.telemetry.rpm / 4000) * 10.5;
    fanBlades.forEach((hub) => { hub.rotation.z -= dt * fanSpeed; });

    for (let i = 0; i < rackLeds.length; i++) {
      const l = rackLeds[i];
      if (l.mesh.material === rackLeds.matOn || l.mesh.material === rackLeds.matOff) {
        const on = Math.sin(elapsed * l.speed + l.phase) > -0.2;
        if (on !== l.on) {
          l.on = on;
          l.mesh.material = on ? rackLeds.matOn : rackLeds.matOff;
        }
      }
    }
    portLedMats.forEach((pl) => {
      const blink = Math.sin(elapsed * 9 + pl.portIdx * 1.7) > 0;
      if (blink !== pl.on) {
        pl.on = blink;
        pl.mat.color.setHex(pl.portIdx === 17 ? (blink ? 0xfbbf24 : 0x78350f) : blink ? 0x34d399 : 0x065f46);
      }
    });

    const a = animatedActors.architect;
    if (a) {
      a.head.rotation.y = Math.sin(elapsed * 0.8) * 0.18;
      if (a.waveTimer > 0) {
        a.waveTimer -= dt;
        a.leftArm.rotation.z = -2.4 + Math.sin(elapsed * 14) * 0.35;
      } else {
        a.leftArm.rotation.z += (0 - a.leftArm.rotation.z) * 0.1;
      }
    }

    const tech = animatedActors.technician;
    if (tech) {
      if (state.techPatrol) {
        const angle = ((elapsed * 0.12) % 1) * Math.PI * 2;
        const nx = Math.cos(angle) * 5.6;
        const nz = -4.2 + Math.sin(angle) * 1.6;
        const dx = nx - tech.group.position.x;
        const dz = nz - tech.group.position.z;
        tech.group.position.set(nx, 0, nz);
        if (dx || dz) tech.group.rotation.y = Math.atan2(dx, dz);
        const walkSwing = Math.sin(elapsed * 6.5) * 0.45;
        tech.leftLeg.rotation.x = walkSwing;
        tech.rightLeg.rotation.x = -walkSwing;
        tech.leftArm.rotation.x = -walkSwing * 0.7;
      } else {
        tech.leftLeg.rotation.x *= 0.85;
        tech.rightLeg.rotation.x *= 0.85;
      }
    }

    const rv = animatedActors.rover;
    if (rv) {
      rv.lidarRing.rotation.z += dt * 4.5;
      if (state.roverActive) {
        rv.t += dt * 0.35;
        const rx = 6.2 + Math.sin(rv.t) * 1.1;
        const rz = Math.cos(rv.t * 0.7) * 3.4;
        const dx = rx - rv.group.position.x;
        const dz = rz - rv.group.position.z;
        rv.group.position.set(rx, 0, rz);
        if (dx || dz) rv.group.rotation.y = Math.atan2(dx, dz);
      }
    }

    for (let i = activePackets.length - 1; i >= 0; i--) {
      const p = activePackets[i];
      p.t += dt * p.speed * (p.reverse ? -1 : 1);
      p.mesh.rotation.y += dt * 5;
      if ((!p.reverse && p.t >= 1) || (p.reverse && p.t <= 0)) {
        scene.remove(p.mesh);
        p.mats.forEach((m) => m.dispose());
        activePackets.splice(i, 1);
        if (p.onComplete) p.onComplete();
      } else {
        p.mesh.position.copy(p.curve.getPointAt(Math.max(0, Math.min(1, p.t))));
      }
    }

    autoAmbientPacketTimer += dt;
    if (!ENV.reducedMotion && autoAmbientPacketTimer > 3.2 && activePackets.length === 0 && state.simMode === 'idle') {
      autoAmbientPacketTimer = 0;
      spawnPacketOnCurve('pcA', false, 0x38bdf8, () => spawnPacketOnCurve('srvC', true, 0x34d399));
    }

    if (elapsed - lastTelemetryUpdate > 0.8) {
      lastTelemetryUpdate = elapsed;
      const loadBoost = state.simMode === 'hub' ? 7.5 : activePackets.length * 1.8;
      const t = state.telemetry;
      t.throughput = Math.max(8.2, Math.min(26.4, 14.2 + Math.sin(elapsed * 0.7) * 2.1 + loadBoost));
      t.latency = state.simMode === 'hub' ? 18.5 + Math.random() * 6 : 2.1 + Math.random() * 0.6;
      t.temp = 43.2 + (t.throughput / 25) * 6.5 + Math.sin(elapsed * 0.3) * 0.5;
      t.rpm = 3800 + (t.temp - 40) * 180;
      t.poe = Math.round(138 + Math.sin(elapsed * 0.5) * 12);
      t.history.push(t.throughput);
      if (t.history.length > 16) t.history.shift();

      if (window.innerWidth >= 1024) {
        $('kpi-throughput').textContent = t.throughput.toFixed(1);
        $('kpi-latency').textContent = t.latency.toFixed(1);
        $('kpi-temp').textContent = t.temp.toFixed(1);
        $('kpi-rpm').textContent = Math.round(t.rpm);
        $('kpi-poe').textContent = t.poe;
        $('kpi-poe-bar').style.width = Math.round((t.poe / 370) * 100) + '%';
      }
    }

    if (elapsed - lastDisplayRedraw > (ENV.lowPower ? 0.4 : 0.25)) {
      lastDisplayRedraw = elapsed;
      redrawDynamicDisplays(elapsed);
    }

    renderer.render(scene, camera);

    if (firstFrame) {
      firstFrame = false;
      $('loader').classList.add('done');
      setTimeout(() => $('loader').remove(), 800);
    }
  }

  // ---------------------------------------------------------------------------
  // 19. 啟動
  // ---------------------------------------------------------------------------
  function boot() {
    refreshIcons();
    loaderText.textContent = '正在建構機房與交換器模型…';
    buildLabArchitecture();
    initDynamicDisplays();
    buildSwitchModel();
    buildConnectedDevices();
    buildActors();
    renderPartList();
    renderCamTable();
    renderQuiz();
    renderLessonMeta();
    renderLessonList();
    initVoiceSettingsUI();
    applyVoiceToggleUI();
    bindUIEvents();
    selectPart('asicModule', false, { quiet: true });

    // URL 參數：?tab=quiz、?lesson=1（PWA 捷徑使用）
    const params = new URLSearchParams(location.search);
    const tab = params.get('tab');
    switchTab(['lesson', 'role', 'structure', 'principle', 'quiz'].includes(tab) ? tab : 'lesson');
    openPanel(state.panelOpen || !!tab || params.has('lesson'));
    measureLayout();
    onResize();
    redrawDynamicDisplays(0);
    animate();

    if (params.has('lesson')) {
      toast('點擊「開始上課」即可播放語音課程', { label: '開始上課', fn: () => startPlayer('lesson', state.lessonProgress.last || 0) });
    }
    if (!Voice.supported) {
      setVoiceStatus('此瀏覽器不支援語音合成（課程以字幕播放）', 'idle');
    }
  }

  // 對外提供少量 API（pwa.js 用來顯示提示訊息）
  SL.app = { toast, startLesson: (i) => startPlayer('lesson', i || 0) };

  // 字型載入完成後再畫 Canvas 貼圖，中文字才不會是預設字型
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => redrawDynamicDisplays(0)).catch(() => {});
  }

  boot();
})();
