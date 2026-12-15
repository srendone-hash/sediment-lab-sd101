/*
 * SEDIMENT LAB — SD-101 · ar.js (Fase 06)
 * Realidad aumentada con marcador Hiro (AR.js 3.4.5, build A-Frame, sobre A-Frame 1.3.0).
 *
 * Reglas (§64–§67):
 *  - La cámara solo se solicita al pulsar «Activar cámara»; antes se verifica el contexto seguro.
 *  - El modelo usa el MISMO motor (physics.js) y el MISMO reloj (simulation.js) que el simulador 2D/3D.
 *  - El estado llega y vuelve por sessionStorage ('sd101-state-v1'): misma configuración y mismo t.
 *  - Si se pierde el marcador con la simulación en marcha: pausa y aviso; nunca se reanuda sola.
 *  - Al salir se detienen todas las pistas de la cámara (MediaStreamTrack.stop()).
 *  - Recursos de AR.js locales: patrón Hiro y parámetros de cámara desde vendor/ (sin baseURL remoto).
 */
(function () {
  'use strict';
  const SIM = window.SD101Simulation;
  const STORE_KEY = 'sd101-state-v1';
  const AR_DATA = 'vendor/arjs-3.4.5/data/data/';
  const $ = (s) => document.querySelector(s);

  /* ---------- Estado de simulación (único reloj) ---------- */
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null'); } catch (e) { saved = null; }
  const sim = SIM.createSimulation({ inputs: saved && saved.selected ? saved.selected : null });
  if (saved && saved.active) {
    sim.setSelected(saved.active);
    sim.reset();
    if (saved.tSim > 0) sim.seek(saved.tSim);
    if (saved.selected) sim.setSelected(saved.selected);
  }
  if (saved && saved.playback) sim.setPlayback(saved.playback);
  else sim.setPlayback(10);
  $('#speed').value = String(sim.snapshot().playback || 10);
  if (!$('#speed').value) $('#speed').value = '10';

  function saveState() {
    sessionStorage.setItem(STORE_KEY, JSON.stringify({ selected: sim.selected, active: sim.active, tSim: sim.tSim, status: sim.status, playback: sim.playback }));
  }

  /* ---------- Verificación del entorno (antes de pedir la cámara) ---------- */
  const env = {
    secure: window.isSecureContext === true,
    media: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
    webgl: (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (e) { return false; } })()
  };
  window.SD101AR = { env, sim, state: { camera: 'inactiva', marker: 'no detectado', pausedByLoss: false } };
  const msgs = [];
  if (!env.secure) msgs.push(['err', 'Esta página no se abrió en un contexto seguro. La cámara requiere HTTPS (GitHub Pages) o localhost.']);
  if (!env.media) msgs.push(['err', 'El navegador no ofrece acceso a la cámara (navigator.mediaDevices.getUserMedia no disponible).']);
  if (!env.webgl) msgs.push(['err', 'WebGL no está disponible en este dispositivo; no se puede dibujar el modelo 3D.']);
  if (!msgs.length) msgs.push(['ok', 'Contexto seguro, acceso a cámara y WebGL disponibles.']);
  $('#envMsgs').innerHTML = msgs.map(([c, t]) => `<div class="m ${c}">${t}</div>`).join('');
  $('#bActivate').disabled = !(env.secure && env.media && env.webgl);

  function setCam(s, cls) { window.SD101AR.state.camera = s; const p = $('#camState'); p.textContent = 'Cámara: ' + s; p.className = 'pill ' + (cls || ''); }
  function setMarker(found) {
    window.SD101AR.state.marker = found ? 'detectado' : 'no detectado';
    const p = $('#markState'); p.textContent = 'Marcador: ' + (found ? 'detectado' : 'no detectado'); p.className = 'pill ' + (found ? 'ok' : 'warn');
  }

  /* ---------- Activación explícita de la cámara ---------- */
  $('#bActivate').addEventListener('click', async () => {
    $('#bActivate').disabled = true;
    $('#envMsgs').innerHTML = '<div class="m">Solicitando permiso de cámara…</div>';
    try {
      // Comprobación del permiso con mensajes claros; la pista se libera de inmediato y AR.js abre la suya.
      const probe = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      probe.getTracks().forEach((t) => t.stop());
    } catch (e) {
      const why = e && e.name === 'NotAllowedError' ? 'Permiso denegado. Habilite la cámara para este sitio en la configuración del navegador y recargue.'
        : e && e.name === 'NotFoundError' ? 'No se encontró ninguna cámara en el dispositivo.'
          : e && e.name === 'NotReadableError' ? 'La cámara está en uso por otra aplicación.'
            : 'No fue posible abrir la cámara (' + (e && e.name ? e.name : 'error') + ').';
      $('#envMsgs').innerHTML = `<div class="m err">${why}</div>`;
      $('#bActivate').disabled = false;
      return;
    }
    buildScene();
  });

  /* ---------- Escena RA (se crea solo tras el permiso) ---------- */
  let modelEl = null, markerEl = null;
  function buildScene() {
    document.body.classList.remove('ar-idle'); document.body.classList.add('ar-on');
    $('#intro').hidden = true; $('#hud').hidden = false;
    setCam('iniciando…'); setMarker(false);
    const scale = Number($('#scale').value);
    $('#arRoot').innerHTML =
      `<a-scene embedded vr-mode-ui="enabled: false" renderer="logarithmicDepthBuffer: true; antialias: true; alpha: true; precision: medium"
         arjs="sourceType: webcam; debugUIEnabled: false; detectionMode: mono; cameraParametersUrl: ${AR_DATA}camera_para.dat; errorPopup: arErr">
         <a-marker id="marker" type="pattern" url="${AR_DATA}patt.hiro" emitevents="true" smooth="true" smoothCount="5" smoothTolerance="0.01" smoothThreshold="2">
           <a-entity id="arModel" sd101-model="ar: true; quality: bajo; mode: interior" scale="${scale} ${scale} ${scale}"></a-entity>
         </a-marker>
         <a-entity camera></a-entity>
       </a-scene>`;
    const sceneEl = $('#arRoot a-scene');
    modelEl = $('#arModel'); markerEl = $('#marker');
    const ready = () => {
      const m = modelEl.components['sd101-model'];
      m.attach(sim);
      m.setLayer('grid', false);
      m.setLayer('magnifier', false);
      applyLabels();
    };
    if (sceneEl.hasLoaded) ready(); else sceneEl.addEventListener('loaded', ready);
    // Estado real de la cámara: cuando AR.js tiene un <video> con datos
    const poll = setInterval(() => {
      const v = document.querySelector('video');
      if (v && v.readyState >= 2 && v.srcObject) { setCam('activa', 'ok'); clearInterval(poll); }
      const err = document.getElementById('arErr');
      if (err && err.textContent.trim()) { setCam('error: ' + err.textContent.trim(), 'err'); clearInterval(poll); }
    }, 300);
    markerEl.addEventListener('markerFound', () => {
      setMarker(true);
      $('#lostMsg').hidden = true;
      // No se reanuda automáticamente aunque la pausa la haya causado la pérdida del marcador.
    });
    markerEl.addEventListener('markerLost', () => {
      setMarker(false);
      if (sim.status === SIM.STATUS.RUNNING) {
        sim.pause();
        window.SD101AR.state.pausedByLoss = true;
        $('#lostMsg').hidden = false;
      }
    });
  }

  /* ---------- Controles superpuestos ---------- */
  $('#bStart').onclick = () => { if (sim.pendingChanges) sim.reset(); sim.start(); $('#lostMsg').hidden = true; };
  $('#bPause').onclick = () => sim.pause();
  $('#bResume').onclick = () => { sim.resume(); window.SD101AR.state.pausedByLoss = false; $('#lostMsg').hidden = true; };
  $('#bReset').onclick = () => { sim.reset(); $('#lostMsg').hidden = true; };
  $('#speed').onchange = (e) => sim.setPlayback(Number(e.target.value));
  function applyScale() {
    const s = Number($('#scale').value);
    $('#scaleVal').textContent = s.toFixed(1) + '×';
    if (modelEl) modelEl.setAttribute('scale', `${s} ${s} ${s}`);
  }
  $('#scale').oninput = applyScale; applyScale();
  function applyLabels() {
    const m = modelEl && modelEl.components['sd101-model'];
    if (!m) return;
    const on = $('#chkLabels').checked;
    ['zoneLabels', 'dims', 'ticks'].forEach((k) => m.setLayer(k, on));
  }
  $('#chkLabels').onchange = applyLabels;
  $('#bFold').onclick = () => {
    const on = $('#hud').classList.toggle('folded');
    $('#bFold').textContent = on ? 'Mostrar panel' : 'Ocultar panel';
    $('#bFold').setAttribute('aria-pressed', String(on));
  };

  function stopCamera() {
    document.querySelectorAll('video').forEach((v) => {
      const s = v.srcObject;
      if (s && s.getTracks) s.getTracks().forEach((t) => t.stop());
      v.srcObject = null;
    });
  }
  function exitAR() { // §72: exitAR()
    if (sim.status === SIM.STATUS.RUNNING) sim.pause();
    saveState(); stopCamera(); setCam('detenida');
    location.href = 'index.html';
  }
  window.SD101AR.exitAR = exitAR;
  $('#bExit').onclick = exitAR;
  $('#bBack0').addEventListener('click', () => { saveState(); });
  window.addEventListener('pagehide', () => { saveState(); stopCamera(); });

  /* ---------- Lecturas ---------- */
  const f = (x, n) => (Number.isFinite(x) ? x.toFixed(n) : '—');
  function renderParams(d) {
    const p = d.inputs;
    $('#params').innerHTML = [
      ['d<sub>p</sub>', f(p.dp * 1e6, 0) + ' µm'], ['ρ<sub>p</sub>', f(p.rhoP, 0) + ' kg/m³'], ['ρ<sub>f</sub>', f(p.rhoF, 0) + ' kg/m³'],
      ['μ', f(p.mu * 1e3, 3) + ' mPa·s'], ['α<sub>0</sub>', f(p.alpha0 * 100, 2) + ' %'], ['D × H<sub>0</sub>', `${f(p.D, 3)} × ${f(p.H0, 2)} m`],
      ['v<sub>t</sub>', f(d.terminal.v * 1e3, 4) + ' mm/s'], ['w', f(d.w * 1e3, 4) + ' mm/s']
    ].map(([k, v]) => `<span><i>${k}</i> ${v}</span>`).join('');
  }
  let lastRun = null;
  function loop() {
    sim.tick();
    const s = sim.snapshot();
    if (s.design && s.runId !== lastRun) { lastRun = s.runId; renderParams(s.design); }
    $('#simState').textContent = s.status + ' · ' + (s.playback || 1) + '×';
    $('#simState').className = 'pill ' + (s.status === 'EJECUTANDO' ? 'ok' : s.status === 'PAUSADO' ? 'warn' : '');
    $('#rT').textContent = f(s.t, 2) + ' s';
    if (s.design && s.design.times) $('#rTf').textContent = f(s.design.times.tf, 2) + ' s';
    if (s.state) { $('#rZi').textContent = f(s.state.zi * 100, 3) + ' cm'; $('#rF').textContent = f(s.state.F * 100, 1) + ' %'; }
    $('#progBar').style.width = ((s.progress || 0) * 100).toFixed(2) + '%';
    $('#bStart').disabled = s.status === 'EJECUTANDO';
    $('#bPause').disabled = s.status !== 'EJECUTANDO';
    $('#bResume').disabled = s.status !== 'PAUSADO' || !!s.pendingChanges;
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
