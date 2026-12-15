/*
 * SEDIMENT LAB — SD-101 · ui.js
 * Fases 05 y 07: interfaz, instrumentación, reproducción, módulos,
 * comparador, gráficas, balances, validación, fundamentos y exportación.
 * Toda lectura numérica procede del motor (SD101Physics / SD101Simulation).
 */
(function () {
  'use strict';
  const CFG = window.SD101Config, P = window.SD101Physics, SIM = window.SD101Simulation;
  const EXP = window.SD101Export, VAL = window.SD101Validation, CH = window.SD101Charts;
  const U = CFG.UNITS;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const STORE_KEY = 'sd101-state-v1';

  /* ================= Utilidades de formato ================= */
  function f(v, d) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    return v.toFixed(d === undefined ? 3 : d);
  }
  function g(v, s) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    if (v === 0) return '0';
    const a = Math.abs(v);
    if (a >= 1e5 || a < 1e-3) return v.toExponential((s || 4) - 1);
    return Number(v.toPrecision(s || 6)).toString();
  }
  const sci = (v) => (Number.isFinite(v) ? v.toExponential(2) : '—');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function tex(s, display) { try { return katex.renderToString(s, { throwOnError: false, displayMode: !!display }); } catch (e) { return esc(s); } }
  function toast(msg, ms) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, ms || 2600); }
  function download(name, text, mime) {
    const blob = text instanceof Blob ? text : new Blob([text], { type: mime || 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function modal(html) { $('#modalBody').innerHTML = html; $('#modal').hidden = false; }
  $('#modalX').onclick = () => { $('#modal').hidden = true; };
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') $('#modal').hidden = true; });

  /* ================= Estado: simulación única ================= */
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null'); } catch (e) { saved = null; }
  const sim = SIM.createSimulation({ inputs: saved && saved.selected ? saved.selected : null });
  if (saved && saved.active) {
    // Restaurar el estado físico al volver de RA (§67): misma configuración y mismo tiempo; queda en pausa.
    sim.setSelected(saved.active);
    sim.reset();
    if (saved.tSim > 0) sim.seek(saved.tSim);
    if (saved.selected) sim.setSelected(saved.selected);
    if (saved.playback) sim.setPlayback(saved.playback);
  }
  sessionStorage.removeItem(STORE_KEY);
  function saveState() {
    sessionStorage.setItem(STORE_KEY, JSON.stringify({ selected: sim.selected, active: sim.active, tSim: sim.tSim, status: sim.status, playback: sim.playback }));
  }
  window.SD101App = { sim };

  /* ================= Definición de controles (§44) ================= */
  const SL = [
    { grp: 'Partículas', key: 'dp', name: 'Diámetro de partícula', sym: 'd_p', unit: 'µm', k: U.UM_TO_M, min: 10, max: 200, step: 1, info: 'Diámetro de la esfera de vidrio. Interviene al cuadrado en Stokes.' },
    { grp: 'Partículas', key: 'rhoP', name: 'Densidad del sólido', sym: '\\rho_p', unit: 'kg/m³', k: 1, min: 1100, max: 4000, step: 10, info: 'Densidad del sólido. Debe ser mayor que la del líquido para que haya sedimentación.' },
    { grp: 'Fluido', key: 'rhoF', name: 'Densidad del líquido', sym: '\\rho_f', unit: 'kg/m³', k: 1, min: 700, max: 1500, step: 1, info: 'En modo agua la fija la temperatura (25 °C → 997 kg/m³). Editable en modo personalizado.', custom: true },
    { grp: 'Fluido', key: 'mu', name: 'Viscosidad dinámica', sym: '\\mu', unit: 'mPa·s', k: U.MPAS_TO_PAS, min: 0.4, max: 5, step: 0.01, info: 'Al modificarla se pasa a fluido personalizado: con T fija, el agua solo tiene μ = 0.89 mPa·s.', custom: true },
    { grp: 'Fluido', key: 'drho', name: 'Diferencia de densidades', sym: '\\Delta\\rho', unit: 'kg/m³', k: 1, min: 100, max: 3000, step: 1, info: 'Δρ = ρp − ρf. Mueve ρp y mantiene fija ρf (§50).', derived: true },
    { grp: 'Suspensión', key: 'alpha0', name: 'Concentración volumétrica', sym: '\\alpha_0', unit: '%', k: U.PCT_TO_FRACTION, min: 0.01, max: 10, step: 0.01, info: 'Fracción volumétrica inicial de sólidos. 0.1 % es el caso nominal; 5 % y 10 % son escenarios didácticos.' },
    { grp: 'Suspensión', key: 'epsB', name: 'Porosidad del lecho', sym: '\\varepsilon_b', unit: '—', k: 1, min: 0.36, max: 0.50, step: 0.01, info: 'Hipótesis de diseño (no medida). Define αb = 1 − εb.' },
    { grp: 'Geometría', key: 'D', name: 'Diámetro interno', sym: 'D', unit: 'm', k: 1, min: 0.05, max: 0.20, step: 0.005, info: 'Cambia área e inventario, pero no vt ni tf en el modelo ideal sin pared.' },
    { grp: 'Geometría', key: 'H0', name: 'Altura inicial de suspensión', sym: 'H_0', unit: 'm', k: 1, min: 0.20, max: 1.00, step: 0.01, info: 'Altura de la suspensión al inicio (no es la altura estructural).' }
  ];

  function selValue(def) {
    const s = sim.selected;
    if (def.key === 'drho') return (s.rhoP - P.resolveFluidProperties(s).rhoF) / def.k;
    if (def.custom && s.fluidMode !== 'personalizado') {
      const fl = P.resolveFluidProperties(s);
      return (def.key === 'rhoF' ? fl.rhoF : fl.mu) / def.k;
    }
    return s[def.key] / def.k;
  }
  function decimals(step) { const t = String(step); return t.includes('.') ? t.split('.')[1].length : 0; }

  function buildSliders() {
    const box = $('#sliders'); box.innerHTML = '';
    const groups = {};
    for (const def of SL) {
      if (!groups[def.grp]) {
        const fs = document.createElement('fieldset'); fs.className = 'grp';
        fs.innerHTML = `<legend>${def.grp}</legend>`;
        if (def.grp === 'Partículas') fs.innerHTML += `<div class="fixed">Esfericidad ψ = 1 (hipótesis fija: esferas)</div>`;
        if (def.grp === 'Fluido') {
          fs.innerHTML += `<div class="field"><label>Tipo de fluido</label><select id="fluidSel"><option value="agua">Agua a 25 °C (Excel)</option><option value="personalizado">Fluido personalizado</option></select></div>
            <div class="fixed">Temperatura T = 25 °C (fija por decisión del proyecto; ρf y μ del agua a 25 °C del Excel)</div>`;
        }
        box.appendChild(fs); groups[def.grp] = fs;
      }
      const d = document.createElement('div'); d.className = 'sl'; d.dataset.key = def.key;
      d.innerHTML = `<div class="sl-top"><span class="name">${def.name} <span class="info" title="${esc(def.info)}">i</span></span><span class="val" data-val></span></div>
        <div class="sl-ctl"><input type="range" min="${def.min}" max="${def.max}" step="${def.step}" aria-label="${def.name}">
        <input type="number" min="${def.min}" max="${def.max}" step="${def.step}" aria-label="${def.name} (valor)"><span class="u">${def.unit}</span></div>
        <div class="sl-range"><span>${def.min}</span><span>rango permitido</span><span>${def.max}</span></div>`;
      groups[def.grp].appendChild(d);
      const [rng, numIn] = $$('input', d);
      const apply = (raw, fromNumber) => {
        const v = Number(raw);
        if (!Number.isFinite(v)) { showMsgs([{ cls: 'err', text: `${def.name}: valor no numérico.` }]); return; }
        if (fromNumber && (v < def.min || v > def.max)) {
          showMsgs([{ cls: 'err', text: `${def.name} = ${v} ${def.unit} está fuera del rango permitido [${def.min}, ${def.max}]. Se mantiene la última configuración válida.` }]);
          refreshSliders(); return;
        }
        const ch = {};
        if (def.key === 'drho') {
          const nr = P.applyDensityDifference(sim.selected, v * def.k); ch.rhoP = nr.rhoP;
        } else if (def.custom && sim.selected.fluidMode !== 'personalizado') {
          const fl = P.resolveFluidProperties(sim.selected);
          ch.fluidMode = 'personalizado'; ch.rhoF = fl.rhoF; ch.mu = fl.mu; ch[def.key] = v * def.k;
          toast('Fluido personalizado activado: con T fija, el agua a 25 °C no admite otra ' + (def.key === 'mu' ? 'viscosidad' : 'densidad') + '.', 3800);
        } else ch[def.key] = v * def.k;
        sim.setSelected(ch);
        $('#expSel').value = 'personalizada';
        afterSelectionChange();
      };
      rng.addEventListener('input', () => apply(rng.value, false));
      numIn.addEventListener('change', () => apply(numIn.value, true));
    }
    $('#fluidSel').addEventListener('change', (e) => {
      const mode = e.target.value;
      if (mode === 'agua') sim.setSelected({ fluidMode: 'agua', T: 25, rhoF: 997, mu: 0.00089 });
      else sim.setSelected({ fluidMode: 'personalizado' });
      afterSelectionChange();
    });
    refreshSliders();
  }
  function refreshSliders() {
    for (const def of SL) {
      const d = $(`.sl[data-key="${def.key}"]`); if (!d) continue;
      const v = selValue(def);
      const [rng, numIn] = $$('input', d);
      const dec = decimals(def.step);
      if (document.activeElement !== rng) rng.value = v;
      if (document.activeElement !== numIn) numIn.value = Number(v.toFixed(Math.max(dec, 2)));
      $('[data-val]', d).textContent = `${g(v, 5)} ${def.unit}`;
      d.classList.toggle('disabled', !!def.custom && sim.selected.fluidMode !== 'personalizado');
    }
    $('#fluidSel').value = sim.selected.fluidMode;
    $$('#modeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === sim.selected.settlingMode));
    $('#tagDp').textContent = `${g(sim.selected.dp * 1e6, 4)} µm`;
  }
  function showMsgs(list) {
    $('#cfgMsgs').innerHTML = list.map((m) => `<div class="m ${m.cls}">${esc(m.text)}</div>`).join('');
  }
  function selectionMsgs() {
    const d = sim.designSelected; const out = [];
    d.errors.forEach((e) => out.push({ cls: 'err', text: e.text }));
    d.warnings.forEach((e) => out.push({ cls: 'warn', text: e.text }));
    d.info.forEach((e) => out.push({ cls: 'inf', text: e.text }));
    if (!out.length) out.push({ cls: 'ok', text: 'Configuración válida: el modelo puede ejecutarse.' });
    showMsgs(out);
  }
  function afterSelectionChange() {
    refreshSliders(); selectionMsgs(); renderInstr(true); invalidateCharts();
  }
  $$('#modeSeg button').forEach((b) => b.addEventListener('click', () => { sim.setSelected({ settlingMode: b.dataset.mode }); afterSelectionChange(); }));

  /* ================= Experiencias (§56) ================= */
  const EXPS = [
    { id: 'libre', name: '1 · Sedimentación libre (0.01 %)', cfg: { settlingMode: 'libre', alpha0: 0.0001 }, note: 'Tipo I: w = vt. Aproximación de sedimentación libre; no implica ausencia absoluta de interacción.' },
    { id: 'nominal', name: '2 · Caso nominal SD-101', cfg: {}, note: 'Todas las condiciones originales del Excel corregido.' },
    { id: 'obs5', name: '3 · Obstaculizada al 5 %', cfg: { alpha0: 0.05 }, note: 'Escenario didáctico (extensión del modelo, no resultado experimental).' },
    { id: 'obs10', name: '4 · Obstaculizada al 10 %', cfg: { alpha0: 0.10 }, note: 'Escenario idealizado para visualizar las zonas y el efecto de concentración.' },
    { id: 'finas', name: '5 · Partículas finas (10 µm)', cfg: { dp: 10e-6 }, note: 'Velocidad muy baja: use 25× o 50×.' },
    { id: 'gruesas', name: '6 · Partículas de mayor tamaño (200 µm)', cfg: { dp: 200e-6 }, note: 'Re ≈ 5.5: fuera de Stokes; Schiller–Naumann dentro de su dominio.' },
    { id: 'visc', name: '7 · Fluido de mayor viscosidad (5 mPa·s)', cfg: { fluidMode: 'personalizado', rhoF: 997, mu: 0.005 }, note: 'Modo de fluido personalizado (ρf = 997 kg/m³).' },
    { id: 'drho', name: '8 · Diferencia de densidades (comparador)', cmp: [{}, { rhoP: 1500 }], note: 'Abre el comparador: Δρ = 1503 frente a Δρ = 503 kg/m³.' },
    { id: 'geo', name: '9 · Sensibilidad geométrica (comparador)', cmp: [{}, { D: 0.2, H0: 1.0 }], note: 'Abre el comparador: D y H₀ nominales frente a D = 0.2 m y H₀ = 1.0 m.' },
    { id: 'poro', name: '10 · Sensibilidad de porosidad (comparador)', cmp: [{ epsB: 0.36 }, { epsB: 0.50 }], note: 'Abre el comparador: εb = 0.36 frente a εb = 0.50.' },
    { id: 'personalizada', name: 'Personalizada (controles)', cfg: null, note: 'Configuración definida con los controles.' }
  ];
  $('#expSel').innerHTML = EXPS.map((e) => `<option value="${e.id}">${e.name}</option>`).join('');
  $('#expSel').value = 'nominal';
  $('#expSel').addEventListener('change', () => { const e = EXPS.find((x) => x.id === $('#expSel').value); $('#expNote').textContent = e ? e.note : ''; });
  $('#expNote').textContent = EXPS[1].note;
  function loadExperience(id) {
    const e = EXPS.find((x) => x.id === id); if (!e) return;
    if (e.cmp) { openModule('comparador'); Cmp.load(e.cmp[0], e.cmp[1], e.name); return; }
    if (!e.cfg) return;
    const base = P.makeInputs(e.cfg);
    sim.setSelected(base);
    sim.reset();
    afterSelectionChange();
    toast('Experiencia cargada: ' + e.name);
  }
  $('#btnLoadExp').onclick = () => loadExperience($('#expSel').value);
  $('#btnNominal').onclick = () => { sim.restoreNominal(); $('#expSel').value = 'nominal'; afterSelectionChange(); toast('Condiciones nominales del Excel restauradas.'); };
  $('#btnApply').onclick = () => {
    if (!sim.designSelected.canRun) { selectionMsgs(); toast('La configuración no es válida: revise los mensajes.'); return; }
    sim.reset(); afterSelectionChange(); toast('Configuración aplicada: nueva corrida lista en t = 0.');
  };
  $('#btnExportCfg').onclick = () => download('sd101_configuracion.json', EXP.configToJSON(sim.selected), 'application/json');
  $('#fileCfg').addEventListener('change', (e) => {
    const file = e.target.files[0]; if (!file) return;
    file.text().then((t) => {
      const r = EXP.configFromJSON(t);
      if (!r.ok) { showMsgs([{ cls: 'err', text: r.error }]); return; }
      sim.setSelected(r.inputs); sim.reset(); $('#expSel').value = 'personalizada'; afterSelectionChange(); toast('Configuración importada.');
    });
    e.target.value = '';
  });

  /* ================= Escena 3D ================= */
  const sceneEl = $('#scene');
  const modelEl = $('#model');
  let model = null, sciCam = null, orbit = null;
  function onSceneReady() {
    model = modelEl.components['sd101-model'];
    sciCam = modelEl.components['sd-sci-cam'];
    orbit = $('#cam').components['sd-orbit'];
    model.attach(sim);
    buildLayersPop();
  }
  // Diferido: si la escena ya cargó (caché caliente, regreso de RA), onSceneReady usa constantes definidas más abajo (LAYER_NAMES)
  if (sceneEl.hasLoaded) queueMicrotask(onSceneReady); else sceneEl.addEventListener('loaded', onSceneReady);

  $$('#viewMode button').forEach((b) => b.addEventListener('click', () => {
    $$('#viewMode button').forEach((x) => x.classList.toggle('on', x === b));
    modelEl.setAttribute('sd101-model', 'mode', b.dataset.vm);
  }));
  $('#qualSel').addEventListener('change', (e) => modelEl.setAttribute('sd101-model', 'quality', e.target.value));
  $('#btnTools').onclick = (e) => { e.stopPropagation(); $('#toolsPop').hidden = !$('#toolsPop').hidden; };
  document.addEventListener('click', (e) => { if (!e.target.closest('.menu')) $('#toolsPop').hidden = true; if (!e.target.closest('#layersPop') && !e.target.closest('[data-act="layers"]')) $('#layersPop').hidden = true; });
  const LAYER_NAMES = { particles: 'Partículas representativas', tracers: 'Partículas trazadoras', interface: 'Interfase superior', bed: 'Frontera del lecho',
    zoneLabels: 'Etiquetas de zonas', dims: 'Cotas', ticks: 'Graduaciones', vectors: 'Vectores de dirección', forces: 'Balance de fuerzas', grid: 'Cuadrícula espacial', magnifier: 'Cámara de ampliación' };
  function buildLayersPop() {
    $('#layersPop').innerHTML = '<b>Capas visuales</b><span class="hint">No modifican el estado físico.</span>' + Object.entries(LAYER_NAMES).map(([k, n]) =>
      `<label><input type="checkbox" data-layer="${k}" ${model.layers[k] ? 'checked' : ''}> ${n}</label>`).join('');
    $$('#layersPop input').forEach((i) => i.addEventListener('change', () => setLayer(i.dataset.layer, i.checked)));
  }
  function setLayer(k, on) {
    if (!model) return;
    model.setLayer(k, on);
    const cb = $(`#layersPop input[data-layer="${k}"]`); if (cb) cb.checked = on;
    if (k === 'magnifier') { $('#sciFrame').hidden = !on; $('#sciRestore').hidden = on; }
  }
  $('#toolsPop').addEventListener('click', (e) => {
    const a = e.target.dataset.act; if (!a || !orbit) return;
    const cam = $('#cam');
    switch (a) {
      case 'autorot': { const v = !cam.getAttribute('sd-orbit').autoRotate; cam.setAttribute('sd-orbit', 'autoRotate', v); e.target.classList.toggle('on', v); break; }
      case 'center': orbit.reset(); break;
      case 'zin': orbit.zoom(0.8); break;
      case 'zout': orbit.zoom(1.25); break;
      case 'frontal': case 'lateral': case 'superior': case 'isometrica': orbit.setView(a); break;
      case 'lupa': setLayer('magnifier', true); $('#sciTarget').value = 'lecho'; applySci(); break;
      case 'micro': openModule('fuerzas'); break;
      case 'forces': setLayer('forces', !model.layers.forces); e.target.classList.toggle('on', model.layers.forces); break;
      case 'dims': setLayer('dims', !model.layers.dims); break;
      case 'labels': setLayer('zoneLabels', !model.layers.zoneLabels); break;
      case 'layers': $('#layersPop').hidden = false; break;
      case 'full': { const v = $('#viewer'); if (document.fullscreenElement) document.exitFullscreen(); else if (v.requestFullscreen) v.requestFullscreen(); break; }
    }
    $('#toolsPop').hidden = true;
  });
  // Cámara científica
  function applySci() {
    modelEl.setAttribute('sd-sci-cam', { target: $('#sciTarget').value, mag: Number($('#sciMag').value) });
  }
  $('#sciTarget').addEventListener('change', applySci);
  $('#sciMag').addEventListener('change', applySci);
  $('#btnAutoZoom').onclick = () => { setLayer('magnifier', true); $('#sciTarget').value = 'interfase'; applySci(); toast('Cámara científica: seguimiento automático de la interfase.'); };
  $$('.sci-btns button').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.sci;
    if (a === 'close' || a === 'min') setLayer('magnifier', false);
    if (a === 'max') { $('#viewer').classList.toggle('sci-max'); modelEl.setAttribute('sd-sci-cam', 'rect', $('#viewer').classList.contains('sci-max') ? 'max' : 'auto'); }
  }));
  $('#sciRestore').onclick = () => setLayer('magnifier', true);
  function updateSciFrame() {
    const fr = $('#sciFrame');
    if (!sciCam || !sciCam.info || !model || !model.layers.magnifier) { fr.style.display = 'none'; return; }
    const i = sciCam.info, v = $('#viewer'), H = v.clientHeight;
    fr.style.display = 'block';
    fr.style.left = i.x + 'px'; fr.style.top = (H - i.yb - i.h) + 'px'; fr.style.width = i.w + 'px'; fr.style.height = i.h + 'px';
    $('#sciInfo').innerHTML = `${esc(i.label)} · z = ${f(i.yTarget * 100, 3)} cm<br>Región observada: ${f(i.regionH * 1000, 2)} mm de alto · Ampliación efectiva: ${f(i.mag, 1)}×` + (i.note ? `<br>${esc(i.note)}` : '');
  }

  /* ================= Reproducción (§47) ================= */
  $('#bStart').onclick = () => { if (!sim.start()) { selectionMsgs(); toast('No se puede iniciar: configuración inválida.'); } };
  $('#bPause').onclick = () => sim.pause();
  $('#bResume').onclick = () => { if (!sim.resume() && sim.pendingChanges) toast('Hay cambios pendientes: aplique la configuración para iniciar una nueva corrida.'); };
  $('#bStop').onclick = () => sim.stop();
  $('#bReset').onclick = () => { sim.reset(); afterSelectionChange(); };
  $('#bStep').onclick = () => { if (!sim.step()) toast('Avanzar un paso: disponible con la corrida en pausa, detenida o lista.'); };
  $('#pbSpeed').addEventListener('change', (e) => sim.setPlayback(Number(e.target.value)));
  $('#pbSeek').addEventListener('input', (e) => {
    const d = sim.designActive; if (!d) return;
    const tobs = d.times.tf + (d.inputs.tAdd || 0);
    sim.seek(Number(e.target.value) / 1000 * tobs);
  });
  $$('.quick button').forEach((b) => b.addEventListener('click', () => { const d = sim.designActive; if (d) sim.seek(Number(b.dataset.q) * d.times.tf); }));
  document.addEventListener('visibilitychange', () => sim.setVisibility(document.hidden));
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, select, textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); if (sim.status === 'EJECUTANDO') sim.pause(); else if (sim.status === 'PAUSADO') sim.resume(); else sim.start(); }
  });

  function updatePlaybar(snap) {
    const d = snap.design, st = snap.status;
    $('#statusPill').textContent = st; $('#statusPill').className = 'pill ' + st;
    $('#vtState').textContent = st;
    const tf = d && d.times ? d.times.tf : NaN;
    $('#pbT').textContent = f(snap.t, 2); $('#vtTime').textContent = `t = ${f(snap.t, 2)} s`;
    $('#pbTf').textContent = f(tf, 2);
    $('#pbRem').textContent = Number.isFinite(tf) ? f(Math.max(0, tf - snap.t), 2) : '—';
    $('#pbPct').textContent = snap.state ? f(snap.state.F * 100, 1) : '0.0';
    if (d && d.times && document.activeElement !== $('#pbSeek')) $('#pbSeek').value = Math.round(snap.t / (tf + (d.inputs.tAdd || 0)) * 1000);
    $('#bPause').disabled = st !== 'EJECUTANDO';
    $('#bResume').disabled = st !== 'PAUSADO' || snap.pendingChanges;
    $('#bStop').disabled = !(st === 'EJECUTANDO' || st === 'PAUSADO');
    $('#bStep').disabled = !(['PAUSADO', 'DETENIDO', 'LISTO'].includes(st)) || snap.pendingChanges;
    $('#pendingBanner').hidden = !snap.pendingChanges;
  }

  /* ================= Instrumentación (§46, §58) ================= */
  function kpi(l, v, u, tag, cls) { return `<div class="kpi ${cls || ''}"><span class="tag">${tag || ''}</span><div class="l">${l}</div><span class="v">${v}</span><span class="u">${u}</span></div>`; }
  let selTracer = null;
  function renderInstr(force) {
    const snap = sim.snapshot();
    const box = $('#instr');
    const d = snap.design;
    if (!d || !d.terminal || !snap.state) {
      const ds = sim.designSelected;
      box.innerHTML = '<div class="msgs">' + ds.errors.concat(ds.info).map((e) => `<div class="m err">${esc(e.text)}</div>`).join('') + '</div>' +
        (ds.terminal && ds.terminal.v !== null ? `<div class="kpis">${kpi('Velocidad terminal', f(ds.terminal.v * 1e3, 4), 'mm/s', 'constante')}${kpi('Reynolds', g(ds.terminal.Re, 4), '—', 'constante')}</div>` : '');
      return;
    }
    const st = snap.state, t = d.times, h = d.hindered;
    const pred = snap.preview;
    let html = `<div class="kpis">
      ${kpi('Velocidad terminal v<sub>t</sub>', f(d.terminal.v * 1e3, 5), 'mm/s', 'constante')}
      ${kpi('Velocidad efectiva w', f(d.w * 1e3, 5), 'mm/s', d.mode === 'libre' ? 'w = vt' : 'w = vh')}
      ${kpi('Reynolds Re<sub>p</sub>', g(d.terminal.Re, 5), '—', 'constante')}
      ${kpi('Tiempo final t<sub>f</sub>', f(t.tf, 2), 's', 'predicción')}
      ${kpi(st.status === 'FINALIZADO' ? 'Frontera líquido–lecho' : 'Altura de interfase z<sub>i</sub>', f(st.zi * 100, 4), 'cm', 'instantáneo')}
      ${kpi('Masa sedimentada', f(st.msB * 1e3, 4), 'g', 'instantáneo')}
    </div>`;
    if (pred && pred.terminal && pred.times) {
      html += `<h3>Predicción de la nueva configuración</h3><div class="kpis">
        ${kpi('v<sub>t</sub>', f(pred.terminal.v * 1e3, 5), 'mm/s', 'predicción', 'pred')}${kpi('w', f(pred.w * 1e3, 5), 'mm/s', 'predicción', 'pred')}
        ${kpi('t<sub>f</sub>', f(pred.times.tf, 2), 's', 'predicción', 'pred')}${kpi('h<sub>b,f</sub>', f(pred.times.hbf * 1e3, 4), 'mm', 'predicción', 'pred')}</div>`;
    } else if (pred) {
      html += `<div class="msgs"><div class="m err">La nueva configuración no es ejecutable: ${esc(pred.errors.map((e) => e.text).join(' '))}</div></div>`;
    }
    const pS = st.F * 100;
    html += `<h3>Balance de sólidos</h3><div class="balbar" title="sedimentado / suspendido"><div class="s" style="width:${pS}%"></div><div class="u" style="width:${100 - pS}%"></div></div>
      <div class="baltxt"><span>Sedimentado</span><span>${f(pS, 2)} % · ${f(st.msB * 1e3, 4)} g</span><span>Suspendido</span><span>${f(100 - pS, 2)} % · ${f(st.msSu * 1e3, 4)} g</span>
      <span>Total</span><span>${f((st.msB + st.msSu) * 1e3, 4)} g (inicial ${f(d.geometry.ms0 * 1e3, 4)} g)</span><span>Residuo R<sub>s</sub></span><span>${sci(st.residuals.solids)} kg</span></div>`;
    // Diagnóstico
    const res = st.residuals, TOL = CFG.TOLERANCES;
    const consOk = res.solids <= TOL.solids && res.liquid <= TOL.liquid && res.volume <= TOL.volume && res.height <= TOL.height && res.global <= TOL.global;
    const diag = [
      [d.terminal.converged ? 'ok' : 'err', `Convergencia: ${d.terminal.method}, ${d.terminal.iterations} iteraciones (er < 10⁻⁸); residuo de Arquímedes ${sci(d.archimedesResidual)}`],
      [d.terminal.inDomain ? 'ok' : 'err', `Schiller–Naumann aplicable: 0 < Re = ${g(d.terminal.Re, 4)} < 800`],
      [d.stokes.withinCriterion ? 'ok' : 'warn', d.stokes.withinCriterion ? `Stokes dentro del criterio del Excel (Re,S = ${g(d.stokes.ReS, 4)} ≤ 0.1)` : `${CFG.MODEL.STOKES_WARNING} (Re,S = ${g(d.stokes.ReS, 4)} > 0.1)`],
      ['inf', `Criterio de McCabe (ec. 7.45): K = ${g(d.mccabe.K, 4)} → ${d.mccabe.regime}`],
      [h.dh < 1 ? 'ok' : 'inf', `Concentración: δh = ${f(h.dh, 3)} % → ${h.classification.toLowerCase()} (n = ${g(h.n, 4)}, tramo ${h.segment})`],
      [d.acceleration.constantVelocityValid ? 'ok' : 'err', `Aceleración inicial despreciable: t99/tlibre = ${g(d.acceleration.RtPct, 3)} % < 1 %`],
      [consOk ? 'ok' : 'err', `Conservación de materia: Rs = ${sci(res.solids)} kg, Rl = ${sci(res.liquid)} kg, RV = ${sci(res.volume)} m³`],
      [d.geometry.lambda <= 0.01 ? 'ok' : 'warn', `Confinamiento λ = dp/D = ${sci(d.geometry.lambda)} (criterio preliminar ≤ 0.01; no garantiza ausencia de pared)`],
      ['inf', 'Hipótesis: esferas monodispersas, fluido newtoniano, sin floculación ni compresión, porosidad del lecho constante (supuesta), tres zonas idealizadas.']
    ];
    if (d.recommendHindered) diag.push(['warn', 'Modo libre con δh ≥ 1 %: se recomienda el modo obstaculizado.']);
    html += `<h3>Diagnóstico físico-matemático</h3><ul class="diag">${diag.map(([c, t2]) => `<li class="${c}">${t2}</li>`).join('')}</ul>`;
    // Trazadoras
    html += `<h3>Trazadoras P1–P5</h3><table class="t"><tr><th>ID</th><th>y₀ (cm)</th><th>y (cm)</th><th>recorrido (cm)</th><th>v (mm/s)</th><th>t dep. (s)</th><th>estado</th></tr>` +
      snap.tracers.map((tr) => `<tr data-tr="${tr.id}" class="${selTracer === tr.id ? 'sel' : ''}" style="cursor:pointer"><td>${tr.id}</td><td class="n">${f(tr.y0 * 100, 2)}</td><td class="n">${f(tr.y * 100, 3)}</td>
        <td class="n">${f(tr.traveled * 100, 3)}</td><td class="n">${f(tr.speed * 1e3, 4)}</td><td class="n">${f(tr.tDep, 2)}</td><td>${tr.deposited ? 'sedimentada' : 'suspendida'}</td></tr>`).join('') +
      `</table><p class="hint">dp = ${g(d.inputs.dp * 1e6, 4)} µm. Pulse una fila para seguirla con la cámara científica.</p>`;
    // Medición w = −Δzi/Δt
    html += `<h3>Regla científica: w = −Δz<sub>i</sub>/Δt</h3>
      <div class="row"><label class="hint">t₁ (s) <input id="mt1" type="number" value="${f(t.tf * 0.2, 2)}" style="width:80px"></label>
      <label class="hint">t₂ (s) <input id="mt2" type="number" value="${f(t.tf * 0.6, 2)}" style="width:80px"></label><button class="btn small" id="mtGo">Medir</button></div><div id="mtOut" class="hint"></div>`;
    // Más indicadores
    const G = d.geometry, fin = d.final, F = d.forcesTerminal;
    const row = (n, v, u) => `<tr><td>${n}</td><td class="n">${v}</td><td>${u}</td></tr>`;
    html += `<details class="more-ind"><summary>Más indicadores (todos los resultados del Excel)</summary>
      <table class="t"><tr><th colspan="3">Propiedades y arrastre (constantes)</th></tr>
      ${row('Δρ', g(G.drho), 'kg/m³')}${row('ν', sci(G.nu), 'm²/s')}${row('v<sub>t,S</sub> (Stokes)', f(d.stokes.vS * 1e3, 6), 'mm/s')}${row('v<sub>t</sub> (SN)', f(d.terminal.v * 1e3, 6), 'mm/s')}
      ${row('v<sub>h</sub>', f(h.vh * 1e3, 6), 'mm/s')}${row('w', f(d.w * 1e3, 6), 'mm/s')}${row('Re<sub>p</sub>', g(d.terminal.Re, 6), '—')}${row('C<sub>D</sub>', g(d.terminal.CD, 6), '—')}
      ${row('Ar', g(d.archimedes, 6), '—')}${row('n (RZ)', g(h.n, 5), '—')}${row('f<sub>h</sub>', g(h.fh, 6), '—')}${row('δh', f(h.dh, 4), '%')}${row('δv Stokes–SN', f(d.terminal.deltaVPct, 4), '%')}
      ${row('Iteraciones', d.terminal.iterations, '—')}${row('Error de convergencia', d.terminal.table.length ? sci(d.terminal.table[d.terminal.table.length - 1].err) : '—', '—')}
      <tr><th colspan="3">Geometría</th></tr>${row('D', f(d.inputs.D, 3), 'm')}${row('H₀', f(d.inputs.H0, 3), 'm')}${row('A', sci(G.A), 'm²')}${row('V₀', f(G.V0 * 1e3, 5), 'L')}
      ${row('H/D', g(G.HD, 4), '—')}${row('dp/D', sci(G.lambda), '—')}${row('N₀', sci(d.particle.N0), 'partículas')}
      <tr><th colspan="3">Dinámica (instantáneos)</th></tr>${row('t', f(snap.t, 3), 's')}${row('t<sub>f</sub>', f(t.tf, 3), 's')}${row('Restante', f(Math.max(0, t.tf - snap.t), 3), 's')}
      ${row('Progreso', f(st.F * 100, 2), '%')}${row('h<sub>c</sub>', f(st.hc * 100, 4), 'cm')}${row('h<sub>s</sub>', f(st.hs * 100, 4), 'cm')}${row('h<sub>b</sub>', f(st.hb * 1e3, 5), 'mm')}
      ${row('z<sub>i</sub>', f(st.zi * 100, 4), 'cm')}${row('dz<sub>i</sub>/dt', f(st.dziDt * 1e3, 5), 'mm/s')}${row('v<sub>b</sub>', sci(t.vb), 'm/s')}
      <tr><th colspan="3">Materia</th></tr>${row('m<sub>s,0</sub>', f(G.ms0 * 1e3, 5), 'g')}${row('m<sub>s,su</sub>', f(st.msSu * 1e3, 5), 'g')}${row('m<sub>s,b</sub>', f(st.msB * 1e3, 5), 'g')}
      ${row('m<sub>l,0</sub>', f(G.ml0, 6), 'kg')}${row('m<sub>l,c</sub>', f(st.mlC, 6), 'kg')}${row('m<sub>l,b</sub>', f(st.mlB * 1e3, 5), 'g')}${row('m<sub>b,húmedo</sub>', f(st.mWet * 1e3, 5), 'g')}
      ${row('V<sub>c</sub> / V<sub>su</sub> / V<sub>b</sub>', `${f(st.Vc * 1e3, 4)} / ${f(st.Vsu * 1e3, 4)} / ${f(st.Vb * 1e6, 4)}`, 'L / L / mL')}
      ${row('ṁ<sub>sed</sub>', f(st.mdot * 1e3, 6), 'g/s')}${row('R<sub>líq</sub>', f(st.Rliq, 5), '%')}
      ${row('Residuos R<sub>s</sub>, R<sub>l</sub>, R<sub>V</sub>, R<sub>H</sub>, R<sub>m</sub>', `${sci(res.solids)}, ${sci(res.liquid)}, ${sci(res.volume)}, ${sci(res.height)}, ${sci(res.global)}`, 'SI')}
      ${row('Peso / empuje / arrastre', `${sci(F.Fg)} / ${sci(F.Fb)} / ${sci(F.FD)}`, 'N')}</table></details>`;
    box.innerHTML = html;
    $$('#instr tr[data-tr]').forEach((tr) => tr.addEventListener('click', () => {
      selTracer = tr.dataset.tr; if (model) model.selectedTracer = selTracer;
      setLayer('magnifier', true); $('#sciTarget').value = selTracer; applySci(); renderInstr(true);
    }));
    $('#mtGo').onclick = () => {
      const t1 = Number($('#mt1').value), t2 = Number($('#mt2').value), dd = sim.designActive;
      const o = $('#mtOut');
      if (!(t2 > t1)) { o.innerHTML = '<span style="color:var(--err)">Use dos tiempos distintos con t₂ > t₁.</span>'; return; }
      if (t1 < 0 || t2 >= dd.times.tf) { o.innerHTML = '<span style="color:var(--err)">El intervalo debe estar dentro de la etapa lineal (0 ≤ t₁ < t₂ < tf).</span>'; return; }
      const z1 = P.calculateStateAtTime(dd, t1).zi, z2 = P.calculateStateAtTime(dd, t2).zi;
      const wm = -(z2 - z1) / (t2 - t1);
      o.innerHTML = `z<sub>i</sub>(t₁) = ${f(z1 * 100, 4)} cm · z<sub>i</sub>(t₂) = ${f(z2 * 100, 4)} cm<br>w medida = ${f(wm * 1e3, 6)} mm/s · w del modelo = ${f(dd.w * 1e3, 6)} mm/s · diferencia relativa ${sci(Math.abs(wm - dd.w) / dd.w)}`;
    };
  }

  /* ================= Bucle principal ================= */
  let lastUI = 0, lastCharts = 0;
  function loop(ts) {
    sim.tick();
    const snap = sim.snapshot();
    if (ts - lastUI > 120) { lastUI = ts; updatePlaybar(snap); updateSciFrame(); }
    if (ts - lastCharts > 400) {
      lastCharts = ts;
      if (!document.activeElement || !document.activeElement.closest || !document.activeElement.closest('#instr')) {
        if (snap.status === 'EJECUTANDO' || renderInstr.dirty !== snap.t + snap.status) { renderInstr(); renderInstr.dirty = snap.t + snap.status; }
      }
      Mod.tick(snap);
    }
    requestAnimationFrame(loop);
  }

  /* ================= Módulos ================= */
  const Mod = { current: 'simulacion', tick(snap) { if (this.current === 'graficas') Charts.tick(snap); if (this.current === 'balances') Bal.tick(snap); if (this.current === 'comparador') Cmp.tick(); } };
  function openModule(name) {
    Mod.current = name;
    document.body.dataset.module = name;
    $$('.modules button').forEach((b) => b.classList.toggle('on', b.dataset.go === name));
    const pane = $('#modulePane');
    if (name === 'simulacion') { pane.hidden = true; pane.innerHTML = ''; Cmp.stop(); return; }
    pane.hidden = false;
    if (name !== 'comparador') Cmp.stop();
    ({ diseno: renderDesign, comparador: () => Cmp.render(), graficas: () => Charts.render(), balances: () => Bal.render(), fuerzas: renderForces,
      validacion: renderValidation, fundamentos: renderFundamentos, qr: renderQR })[name]();
    pane.scrollTop = 0;
  }
  $$('.modules button').forEach((b) => b.addEventListener('click', () => openModule(b.dataset.go)));

  /* ---------- Diseño del equipo (§62) ---------- */
  function renderDesign() {
    const d = sim.designSelected, p = d.inputs;
    if (!d.times) { $('#modulePane').innerHTML = '<h1>Diseño del equipo</h1><div class="m err">Configuración no ejecutable.</div>'; return; }
    const G = d.geometry, fin = d.final;
    const Ds = [0.05, 0.075, 0.10, 0.125, 0.15, 0.175, 0.20];
    const rows = Ds.map((D) => { const q = P.computeDesign(Object.assign({}, p, { D }), { enforceRanges: false });
      return `<tr class="${D === p.D ? 'sel' : ''}"><td class="n">${f(D, 3)}</td><td class="n">${sci(q.geometry.A)}</td><td class="n">${f(q.geometry.V0 * 1e3, 4)}</td><td class="n">${f(q.geometry.ms0 * 1e3, 4)}</td>
        <td class="n">${f(q.geometry.m0, 4)}</td><td class="n">${f(q.massRate * 1e3, 5)}</td><td class="n">${f(q.terminal.v * 1e3, 6)}</td><td class="n">${f(q.times.tf, 3)}</td></tr>`; }).join('');
    const H = 260, sc = H / (p.H0 * 1.12), Wd = p.D * sc;
    const svg = `<svg viewBox="0 0 320 330" width="320" height="330" role="img" aria-label="Esquema con cotas">
      <rect x="${160 - Wd / 2}" y="${30}" width="${Wd}" height="${p.H0 * 1.12 * sc}" fill="none" stroke="#BFE6F2" stroke-width="2"/>
      <rect x="${160 - Wd / 2}" y="${30 + 0.12 * p.H0 * sc}" width="${Wd}" height="${p.H0 * sc}" fill="#D5AF78" fill-opacity="0.25"/>
      <rect x="${160 - Wd / 2 - 20}" y="${30 + 1.12 * p.H0 * sc}" width="${Wd + 40}" height="10" fill="#8C99A6"/>
      <line x1="${160 - Wd / 2 - 30}" y1="${30 + 0.12 * p.H0 * sc}" x2="${160 - Wd / 2 - 30}" y2="${30 + 1.12 * p.H0 * sc}" stroke="#83D4E5"/>
      <text x="${160 - Wd / 2 - 36}" y="${30 + 0.62 * p.H0 * sc}" fill="#83D4E5" font-size="12" text-anchor="end">H₀ = ${f(p.H0 * 1000, 0)} mm</text>
      <line x1="${160 - Wd / 2}" y1="20" x2="${160 + Wd / 2}" y2="20" stroke="#83D4E5"/><text x="160" y="14" fill="#83D4E5" font-size="12" text-anchor="middle">D = ${f(p.D * 1000, 0)} mm</text>
      <text x="160" y="322" fill="#9FB3C2" font-size="10" text-anchor="middle">Altura libre y base: solo visuales (no verificadas)</text></svg>`;
    $('#modulePane').innerHTML = `<h1>Diseño del equipo — ficha técnica SD-101</h1><p class="sub">Configuración seleccionada. Sedimentador gravitacional cilíndrico, discontinuo, de fondo plano y sección constante.</p>
      <div class="cards"><div class="card"><h3>Descripción y geometría</h3>${svg}
        <table class="t"><tr><td>Diámetro interno D</td><td class="n">${f(p.D, 3)} m</td></tr><tr><td>Altura inicial de suspensión H₀</td><td class="n">${f(p.H0, 3)} m</td></tr>
        <tr><td>H₀/D</td><td class="n">${g(G.HD, 4)}</td></tr><tr><td>Área transversal</td><td class="n">${sci(G.A)} m²</td></tr><tr><td>Volumen útil V₀</td><td class="n">${f(G.V0 * 1e3, 5)} L</td></tr></table></div>
      <div class="card"><h3>Inventarios iniciales y propiedades</h3><table class="t">
        <tr><td>Sólidos m<sub>s,0</sub></td><td class="n">${f(G.ms0 * 1e3, 5)} g</td></tr><tr><td>Líquido m<sub>l,0</sub></td><td class="n">${f(G.ml0, 6)} kg</td></tr><tr><td>Total m₀</td><td class="n">${f(G.m0, 6)} kg</td></tr>
        <tr><td>Partículas N₀</td><td class="n">${sci(d.particle.N0)}</td></tr><tr><td>ρf / μ</td><td class="n">${g(p.rhoF)} kg/m³ / ${g(p.mu * 1e3, 4)} mPa·s</td></tr>
        <tr><td>ρp / dp</td><td class="n">${g(p.rhoP)} kg/m³ / ${g(p.dp * 1e6, 4)} µm</td></tr><tr><td>α₀ / εb (hipótesis)</td><td class="n">${g(p.alpha0 * 100, 4)} % / ${g(p.epsB, 3)}</td></tr></table>
        <h3>Resultados</h3><table class="t"><tr><td>v<sub>t</sub> / w</td><td class="n">${f(d.terminal.v * 1e3, 5)} / ${f(d.w * 1e3, 5)} mm/s</td></tr><tr><td>t<sub>f</sub></td><td class="n">${f(d.times.tf, 3)} s</td></tr>
        <tr><td>h<sub>b,f</sub> / V<sub>b,f</sub></td><td class="n">${f(d.times.hbf * 1e3, 4)} mm / ${f(fin.Vb * 1e6, 4)} mL</td></tr><tr><td>R<sub>líq</sub></td><td class="n">${f(fin.Rliq, 4)} %</td></tr></table></div>
      <div class="card"><h3>Hipótesis y limitaciones</h3><ul class="hint"><li>Esferas monodispersas (ψ = 1), fluido newtoniano, propiedades constantes.</li><li>Sin floculación, compresión ni resuspensión; porosidad del lecho constante (supuesta).</li>
        <li>Tres zonas idealizadas; en el caso nominal diluido son una idealización.</li><li>Efectos de pared despreciados con el criterio preliminar dp/D ≤ 0.01.</li>
        <li>El 100 % de sedimentación es un resultado teórico, no una eficiencia medida.</li><li>Modelo macroscópico: no es CFD, DEM ni DNS.</li></ul></div></div>
      <div class="card" style="margin-top:12px"><h3>Efecto de cambiar solo el diámetro del recipiente (modelo ideal sin pared)</h3>
        <table class="t"><tr><th>D (m)</th><th>A (m²)</th><th>V₀ (L)</th><th>m<sub>s,0</sub> (g)</th><th>m₀ (kg)</th><th>ṁ (g/s)</th><th>v<sub>t</sub> (mm/s)</th><th>t<sub>f</sub> (s)</th></tr>${rows}</table>
        <p class="hint">Cambian área, volumen, inventario, masa total y tasa total de acumulación; v<sub>t</sub> y t<sub>f</sub> no cambian si se conserva H₀ y las demás condiciones.</p></div>
      <div class="card" style="margin-top:12px"><h3>Aplicación industrial y diferencia con un espesador continuo</h3><p class="hint">La sedimentación gravitacional se usa para clarificar agua, recuperar sólidos y espesar lodos. El SD-101 es una columna discontinua de laboratorio: no tiene alimentación, rebose ni descarga. Diseñar un sedimentador o espesador continuo requiere datos hidráulicos, balances de corrientes, flux de sólidos y criterios adicionales (p. ej., McCabe, cap. 29). Por eso aquí no se usan caudal de alimentación, tiempo de residencia hidráulico ni carga superficial.</p></div>`;
  }

  /* ---------- Gráficas (§59–61) ---------- */
  const Charts = {
    cat: 'din', which: 'zi', chart: null, key: null,
    DYN: [['zi', 'Altura de interfase'], ['hc', 'Altura clarificada'], ['hs', 'Altura de suspensión'], ['hb', 'Altura del lecho (mm)'], ['vol', 'Volúmenes de las tres zonas'],
      ['msb', 'Masa sedimentada'], ['msu', 'Masa suspendida'], ['mtot', 'Masa total de sólidos'], ['pct', 'Porcentaje sedimentado'], ['rliq', 'Recuperación de líquido'],
      ['traj', 'Trayectorias P1–P5'], ['res', 'Residuos de balances']],
    SENS: [['vt_dp', 'Velocidad terminal vs diámetro'], ['re_dp', 'Reynolds vs diámetro'], ['cd_re', 'C_D vs Reynolds'], ['st_sn', 'Stokes vs Schiller–Naumann'],
      ['v_drho', 'Velocidad vs Δρ'], ['v_mu', 'Velocidad vs viscosidad'], ['vh_a', 'v_h vs concentración'], ['ratio_a', 'v_h/v_t vs concentración'],
      ['tf_dp', 't_f vs diámetro'], ['tf_a', 't_f vs concentración'], ['tf_h', 't_f vs altura inicial'], ['hb_eps', 'h_b,f vs porosidad'], ['vb_eps', 'V_b,f vs porosidad'],
      ['conv', 'Convergencia numérica'], ['trans', 'Respuesta transitoria (Stokes)']],
    render() {
      const list = this.cat === 'din' ? this.DYN : this.SENS;
      if (!list.find((x) => x[0] === this.which)) this.which = list[0][0];
      $('#modulePane').innerHTML = `<h1>Gráficas</h1><p class="sub">Todas las curvas se generan con el motor matemático. Dinámicas: curva predictiva completa (discontinua) y historia recorrida (continua) con marcador temporal sincronizado. Arrastre para ampliar; doble clic para restablecer; pulse la leyenda para ocultar curvas.</p>
        <div class="tabs"><button data-cat="din" class="${this.cat === 'din' ? 'on' : ''}">Dinámicas</button><button data-cat="sens" class="${this.cat === 'sens' ? 'on' : ''}">Sensibilidad</button></div>
        <div class="tabs" id="chList">${list.map(([k, n]) => `<button data-ch="${k}" class="${k === this.which ? 'on' : ''}">${n}</button>`).join('')}</div>
        <div class="card"><div class="chart-box" style="height:420px"><canvas id="chMain"></canvas></div>
        <div class="chart-tools"><button class="btn small" id="chPng">Exportar PNG</button><button class="btn small" id="chCsv">Exportar CSV</button><button class="btn small" id="chReset">Restablecer zoom</button><span class="hint" id="chNote"></span></div></div>`;
      $$('[data-cat]').forEach((b) => b.onclick = () => { this.cat = b.dataset.cat; this.which = null; this.render(); });
      $$('#chList button').forEach((b) => b.onclick = () => { this.which = b.dataset.ch; this.render(); });
      this.chart = new CH.Chart($('#chMain'), {});
      this.key = null; this.build();
      $('#chPng').onclick = () => { const a = document.createElement('a'); a.href = this.chart.toPNG(); a.download = `sd101_${this.which}.png`; a.click(); };
      $('#chCsv').onclick = () => download(`sd101_${this.which}.csv`, '\uFEFF' + this.chart.toCSV(';', ','));
      $('#chReset').onclick = () => this.chart.resetZoom();
    },
    build() {
      const isDyn = this.cat === 'din';
      const d = isDyn ? (sim.designActive || sim.designSelected) : sim.designSelected;
      const c = this.chart; if (!c || !d || !d.times) return;
      c.view = null; c.hidden.clear();
      const set = (o, s) => { Object.assign(c.o, { logX: false, logY: false, yZero: false, note: '', marker: null, historyX: null }, o); c.setSeries(s); };
      if (isDyn) {
        const tobs = d.times.tf + (d.inputs.tAdd || 0), N = 240, ts = [];
        for (let i = 0; i <= N; i++) ts.push(tobs * i / N);
        ts.push(d.times.tf); ts.sort((a, b) => a - b);
        const S = ts.map((t) => P.calculateMassBalances(d, P.calculateStateAtTime(d, t)));
        const ser = (name, fn) => ({ name, data: S.map((s) => [s.t, fn(s)]) });
        const ms0 = d.geometry.ms0;
        const defs = {
          zi: [{ title: 'Altura de la interfase superior desde el fondo', xLabel: 't (s)', yLabel: 'zᵢ (cm)', yZero: true }, [ser('zᵢ (interfase / frontera final)', (s) => s.zi * 100)]],
          hc: [{ title: 'Altura clarificada', xLabel: 't (s)', yLabel: 'h_c (cm)' }, [ser('h_c', (s) => s.hc * 100)]],
          hs: [{ title: 'Altura de suspensión', xLabel: 't (s)', yLabel: 'h_s (cm)' }, [ser('h_s', (s) => s.hs * 100)]],
          hb: [{ title: 'Altura del lecho', xLabel: 't (s)', yLabel: 'h_b (mm)' }, [ser('h_b', (s) => s.hb * 1000)]],
          vol: [{ title: 'Volúmenes de las zonas', xLabel: 't (s)', yLabel: 'V (L)' }, [ser('V_c clarificado', (s) => s.Vc * 1e3), ser('V_su suspensión', (s) => s.Vsu * 1e3), ser('V_b lecho', (s) => s.Vb * 1e3)]],
          msb: [{ title: 'Masa sedimentada', xLabel: 't (s)', yLabel: 'm_s,b (g)' }, [ser('m_s,b', (s) => s.msB * 1e3)]],
          msu: [{ title: 'Masa suspendida', xLabel: 't (s)', yLabel: 'm_s,su (g)' }, [ser('m_s,su', (s) => s.msSu * 1e3)]],
          mtot: [{ title: 'Masa total de sólidos (conservación)', xLabel: 't (s)', yLabel: 'm_s (g)' }, [ser('m_s,b + m_s,su', (s) => (s.msB + s.msSu) * 1e3), { name: 'm_s,0', data: [[0, ms0 * 1e3], [tobs, ms0 * 1e3]], dashed: true, history: false }]],
          pct: [{ title: 'Porcentaje sedimentado', xLabel: 't (s)', yLabel: 'P_sed (%)' }, [ser('P_sed', (s) => s.Psed)]],
          rliq: [{ title: 'Recuperación teórica de líquido', xLabel: 't (s)', yLabel: 'R_líq (%)' }, [ser('R_líq', (s) => s.Rliq)]],
          traj: [{ title: 'Trayectorias de las trazadoras P1–P5', xLabel: 't (s)', yLabel: 'y (cm)' }, SIM.TRACERS.map((tr) => ({ name: tr.id, data: ts.map((t) => [t, P.calculateParticlePosition(d, tr.frac * d.inputs.H0, t).z * 100]) }))],
          res: [{ title: 'Residuos de los balances (escala log.)', xLabel: 't (s)', yLabel: 'residuo absoluto (SI)', logY: true, note: 'Los ceros exactos no se pueden dibujar en escala logarítmica.' },
            [ser('R_s (kg)', (s) => s.residuals.solids), ser('R_l (kg)', (s) => s.residuals.liquid), ser('R_V (m³)', (s) => s.residuals.volume), ser('R_m (kg)', (s) => s.residuals.global)]]
        };
        const [o, s] = defs[this.which];
        set(o, s);
        this.tick(sim.snapshot(), true);
        $('#chNote').textContent = `Corrida activa: ${d.mode}, α₀ = ${g(d.inputs.alpha0 * 100, 3)} %, tf = ${f(d.times.tf, 2)} s.`;
        return;
      }
      const base = d.inputs;
      const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
      const curve = (key, vals, opts) => P.generateSensitivityCurves(base, key, vals, opts);
      const cur = (x, y) => ({ name: 'Configuración seleccionada', data: [[x, y]], points: true, history: false });
      const note = 'Las demás variables se mantienen en la configuración seleccionada; los puntos no ejecutables (fuera de dominio) se omiten.';
      const ys = (cv, fn) => cv.map((r) => [r.x, r.canRun || r.vt ? fn(r) : NaN]);
      const W = (k, vals, fx) => curve(k, vals).map((r, i) => Object.assign(r, { x: fx ? fx(vals[i]) : vals[i] }));
      let o, s;
      switch (this.which) {
        case 'vt_dp': { const c2 = W('dp', lin(10e-6, 200e-6, 60), (v) => v * 1e6); o = { title: 'Velocidad terminal frente al diámetro', xLabel: 'd_p (µm)', yLabel: 'v_t (mm/s)' }; s = [{ name: 'v_t (Schiller–Naumann)', data: ys(c2, (r) => r.vt * 1e3) }, cur(base.dp * 1e6, d.terminal.v * 1e3)]; break; }
        case 're_dp': { const c2 = W('dp', lin(10e-6, 200e-6, 60), (v) => v * 1e6); o = { title: 'Reynolds de partícula frente al diámetro', xLabel: 'd_p (µm)', yLabel: 'Re_p (—)' }; s = [{ name: 'Re_p', data: ys(c2, (r) => r.Re) }, { name: 'Criterio Stokes del Excel (0.1)', data: [[10, 0.1], [200, 0.1]], dashed: true }, cur(base.dp * 1e6, d.terminal.Re)]; break; }
        case 'cd_re': { const re = []; for (let e = -3; e <= Math.log10(799); e += 0.05) re.push(Math.pow(10, e)); o = { title: 'Coeficiente de arrastre frente a Reynolds', xLabel: 'Re_p (—)', yLabel: 'C_D (—)', logX: true, logY: true, note: 'Dominio adoptado de Schiller–Naumann: 0 < Re < 800.' }; s = [{ name: 'Schiller–Naumann', data: re.map((r) => [r, P.dragCoefficientSN(r)]) }, { name: 'Stokes 24/Re', data: re.map((r) => [r, 24 / r]), dashed: true }, cur(d.terminal.Re, d.terminal.CD)]; break; }
        case 'st_sn': { const c2 = W('dp', lin(10e-6, 200e-6, 60), (v) => v * 1e6); o = { title: 'Comparación Stokes y Schiller–Naumann', xLabel: 'd_p (µm)', yLabel: 'velocidad (mm/s)' }; s = [{ name: 'v_t,S (Stokes)', data: ys(c2, (r) => r.vS * 1e3), dashed: true }, { name: 'v_t (Schiller–Naumann)', data: ys(c2, (r) => r.vt * 1e3) }]; break; }
        case 'v_drho': { const rf = base.rhoF; const vals = lin(100, 3000, 50); const c2 = curve('rhoP', vals.map((x) => rf + x)).map((r, i) => Object.assign(r, { x: vals[i] })); o = { title: 'Velocidad frente a la diferencia de densidades', xLabel: 'Δρ (kg/m³)', yLabel: 'v (mm/s)' }; s = [{ name: 'v_t', data: ys(c2, (r) => r.vt * 1e3) }, { name: 'w', data: ys(c2, (r) => r.w * 1e3) }]; break; }
        case 'v_mu': { const vals = lin(0.4e-3, 5e-3, 50); const c2 = P.generateSensitivityCurves(Object.assign({}, base, { fluidMode: 'personalizado' }), 'mu', vals).map((r, i) => Object.assign(r, { x: vals[i] * 1e3 })); o = { title: 'Velocidad frente a la viscosidad (fluido personalizado, ρf fija)', xLabel: 'μ (mPa·s)', yLabel: 'v (mm/s)' }; s = [{ name: 'v_t', data: ys(c2, (r) => r.vt * 1e3) }, { name: 'w', data: ys(c2, (r) => r.w * 1e3) }]; break; }
        case 'vh_a': { const c2 = W('alpha0', lin(0.0001, 0.10, 60), (v) => v * 100); o = { title: 'Velocidad obstaculizada frente a la concentración', xLabel: 'α₀ (%)', yLabel: 'v_h (mm/s)' }; s = [{ name: 'v_h', data: ys(c2, (r) => r.vh * 1e3) }, { name: 'v_t', data: ys(c2, (r) => r.vt * 1e3), dashed: true }]; break; }
        case 'ratio_a': { const c2 = W('alpha0', lin(0.0001, 0.10, 60), (v) => v * 100); o = { title: 'Factor de sedimentación obstaculizada', xLabel: 'α₀ (%)', yLabel: 'v_h/v_t (—)' }; s = [{ name: 'v_h/v_t = (1−α₀)ⁿ', data: ys(c2, (r) => r.vh / r.vt) }]; break; }
        case 'tf_dp': { const c2 = W('dp', lin(10e-6, 200e-6, 60), (v) => v * 1e6); o = { title: 'Tiempo final frente al diámetro', xLabel: 'd_p (µm)', yLabel: 't_f (s)', logY: true }; s = [{ name: 't_f', data: ys(c2, (r) => r.tf) }, cur(base.dp * 1e6, d.times.tf)]; break; }
        case 'tf_a': { const c2 = W('alpha0', lin(0.0001, 0.10, 60), (v) => v * 100); o = { title: 'Tiempo final frente a la concentración', xLabel: 'α₀ (%)', yLabel: 't_f (s)', note: 't_f también depende de h_b,f: no se supone monotonía fuera del rango analizado.' }; s = [{ name: 't_f', data: ys(c2, (r) => r.tf) }]; break; }
        case 'tf_h': { const c2 = W('H0', lin(0.2, 1, 40)); o = { title: 'Tiempo final frente a la altura inicial', xLabel: 'H₀ (m)', yLabel: 't_f (s)' }; s = [{ name: 't_f', data: ys(c2, (r) => r.tf) }]; break; }
        case 'hb_eps': { const c2 = W('epsB', lin(0.36, 0.5, 30)); o = { title: 'Altura final del lecho frente a la porosidad', xLabel: 'ε_b (—)', yLabel: 'h_b,f (mm)' }; s = [{ name: 'h_b,f', data: ys(c2, (r) => r.hbf * 1e3) }]; break; }
        case 'vb_eps': { const vals = lin(0.36, 0.5, 30); const A = d.geometry.A; const c2 = W('epsB', vals); o = { title: 'Volumen final del lecho frente a la porosidad', xLabel: 'ε_b (—)', yLabel: 'V_b,f (mL)' }; s = [{ name: 'V_b,f', data: ys(c2, (r) => r.hbf * A * 1e6) }]; break; }
        case 'conv': { const tb = d.terminal.table; o = { title: 'Convergencia del punto fijo (Schiller–Naumann)', xLabel: 'iteración k', yLabel: 'error relativo', logY: true, note: `Tolerancia 1e-8; ${tb.length} iteraciones.` }; s = [{ name: 'e_r', data: tb.map((r) => [r.k, r.err]), points: true, line: true }, { name: 'tolerancia 1e-8', data: [[1, 1e-8], [Math.max(2, tb.length), 1e-8]], dashed: true }]; break; }
        case 'trans': { const tau = d.acceleration.taup, N2 = 120; const pts = []; for (let i = 0; i <= N2; i++) { const t = 6 * tau * i / N2; pts.push([t * 1e3, P.stokesVelocityAtTime(base, t) * 1e3]); }
          o = { title: 'Respuesta transitoria aproximada de una partícula aislada (Stokes)', xLabel: 't (ms) — escala temporal microscópica independiente', yLabel: 'v (mm/s)', note: `τp = ${f(tau * 1e3, 4)} ms; t99 = ${f(d.acceleration.tTarget * 1e3, 4)} ms. Aproximación de Stokes; no es la solución exacta con Schiller–Naumann.` };
          s = [{ name: 'v(t) = v_t,S(1 − e^(−t/τp))', data: pts }, { name: 'v_t,S', data: [[0, d.stokes.vS * 1e3], [6 * tau * 1e3, d.stokes.vS * 1e3]], dashed: true }]; break; }
      }
      if (!o.note) o.note = note;
      set(o, s);
      $('#chNote').textContent = '';
    },
    tick(snap, force) {
      if (!this.chart || this.cat !== 'din') return;
      if (sim.runId !== this.key && !force) { this.key = sim.runId; this.build(); return; }
      this.key = sim.runId;
      this.chart.o.historyX = snap.t; this.chart.setMarker(snap.t);
    }
  };
  function invalidateCharts() { if (Mod.current === 'graficas') Charts.build(); if (Mod.current === 'diseno') renderDesign(); }

  /* ---------- Balances y exportación (§23, §24, §85) ---------- */
  const Bal = {
    fmt: 'es',
    render() {
      $('#modulePane').innerHTML = `<h1>Balances de materia y exportación</h1><p class="sub">Valores en el tiempo físico actual de la corrida activa. Los residuos se muestran sin redondear, en notación científica.</p>
        <div class="cards"><div class="card" id="balNow"></div><div class="card"><h3>Exportar (CSV compatible con Excel)</h3>
        <label class="hint">Formato: <select id="csvFmt"><option value="es">Excel en español — columnas «;», decimales «,»</option><option value="int">Internacional — columnas «,», decimales «.»</option></select></label>
        <div class="btn-row">${[['in', 'Datos de entrada'], ['res', 'Resultados calculados'], ['ser', 'Serie predictiva (101 estados)'], ['run', 'Serie recorrida hasta t actual'], ['trc', 'Trayectorias P1–P5'],
          ['cnv', 'Tabla de convergencia'], ['sen', 'Sensibilidad (diámetro)'], ['val', 'Reporte de validación'], ['json', 'Configuración JSON']].map(([k, n]) => `<button class="btn small" data-exp="${k}">${n}</button>`).join('')}</div>
        <p class="hint">Todos los CSV incluyen símbolos, nombres y unidades en los encabezados, y un BOM UTF-8. Los datos predictivos completos se distinguen de la serie recorrida durante la corrida. No se guardan imágenes de la cámara.</p>
        <h3>Tabla de resultados (copiable)</h3><textarea id="copyTab" rows="10" style="width:100%;background:#10202E;color:var(--text);border:1px solid var(--line);font-family:var(--mono);font-size:11px"></textarea>
        <button class="btn small" id="copyBtn">Copiar al portapapeles</button></div></div>`;
      $('#csvFmt').value = this.fmt; $('#csvFmt').onchange = (e) => { this.fmt = e.target.value; };
      const d = () => sim.designActive || sim.designSelected;
      $$('[data-exp]').forEach((b) => b.onclick = () => {
        const k = b.dataset.exp, F = this.fmt, D = d();
        if (!D.times) { toast('Configuración no ejecutable.'); return; }
        if (k === 'in') download('sd101_datos_entrada.csv', EXP.inputsCSV(D, F));
        if (k === 'res') download('sd101_resultados.csv', EXP.resultsCSV(D, F));
        if (k === 'ser') download('sd101_serie_101_estados.csv', EXP.seriesCSV(D, F));
        if (k === 'run') download('sd101_serie_recorrida.csv', EXP.seriesCSV(D, F, sim.tSim));
        if (k === 'trc') download('sd101_trayectorias_P1_P5.csv', EXP.tracersCSV(D, F));
        if (k === 'cnv') download('sd101_convergencia.csv', EXP.convergenceCSV(D, F));
        if (k === 'sen') { const v = []; for (let um = 10; um <= 200; um += 5) v.push(um * 1e-6); download('sd101_sensibilidad_diametro.csv', EXP.sensitivityCSV(D.inputs, 'dp', v, F, 'm')); }
        if (k === 'val') download('sd101_validacion.csv', EXP.validationCSV(VAL.runValidationTests(), F));
        if (k === 'json') download('sd101_configuracion.json', EXP.configToJSON(D.inputs), 'application/json');
      });
      const D0 = d();
      if (D0.times) $('#copyTab').value = EXP.resultRows(D0).map((r) => `${r[0]}\t${r[1]}\t${r[2]}\t${r[3]}`).join('\n');
      $('#copyBtn').onclick = () => { $('#copyTab').select(); (navigator.clipboard ? navigator.clipboard.writeText($('#copyTab').value) : Promise.resolve(document.execCommand('copy'))).then(() => toast('Tabla copiada.')); };
      this.tick(sim.snapshot());
    },
    tick(snap) {
      const box = $('#balNow'); if (!box || !snap.state) return;
      const s = snap.state, d = snap.design, G = d.geometry, T = CFG.TOLERANCES, r = s.residuals;
      const st = (v, tol) => `<span class="${v <= tol ? 'st-APROBADO' : 'st-FALLIDO'}">${v <= tol ? 'cumple' : 'NO cumple'}</span>`;
      const na = (v, u) => (v === null ? '<span class="hint">no aplica (zona inexistente)</span>' : `${g(v, 5)} ${u}`);
      box.innerHTML = `<h3>Estado en t = ${f(snap.t, 3)} s (${snap.status})</h3><table class="t">
        <tr><th>Zona</th><th>Altura</th><th>Volumen</th><th>Sólidos</th><th>Líquido</th><th>Concentración de sólidos</th></tr>
        <tr><td>A · clarificado</td><td class="n">${f(s.hc * 100, 4)} cm</td><td class="n">${f(s.Vc * 1e3, 5)} L</td><td class="n">0 g</td><td class="n">${f(s.mlC, 6)} kg</td><td>0 kg/m³</td></tr>
        <tr><td>B · suspensión</td><td class="n">${f(s.hs * 100, 4)} cm</td><td class="n">${f(s.Vsu * 1e3, 5)} L</td><td class="n">${f(s.msSu * 1e3, 5)} g</td><td class="n">${f(s.mlSu, 6)} kg</td><td>${na(s.CsSusp, 'kg/m³')}</td></tr>
        <tr><td>D · lecho</td><td class="n">${f(s.hb * 1e3, 5)} mm</td><td class="n">${f(s.Vb * 1e6, 5)} mL</td><td class="n">${f(s.msB * 1e3, 5)} g</td><td class="n">${f(s.mlB * 1e3, 5)} g</td><td>${na(s.CsBed, 'kg/m³')}</td></tr></table>
        <p class="hint">Convención: concentración «no aplica» cuando la zona no existe. Densidad aparente del lecho ρb = ${g(s.rhoBed, 5)} kg/m³. Sedimento húmedo ${f(s.mWet * 1e3, 5)} g. R<sub>líq</sub> = ${f(s.Rliq, 5)} % · P<sub>sed</sub> = ${f(s.Psed, 4)} % (magnitudes diferentes).</p>
        <h3>Residuos de conservación</h3><table class="t"><tr><th>Balance</th><th>Residuo</th><th>Tolerancia</th><th>Estado</th></tr>
        <tr><td>Sólidos |m<sub>s,b</sub> + m<sub>s,su</sub> − m<sub>s,0</sub>|</td><td class="n">${sci(r.solids)} kg</td><td class="n">1e-10 kg</td><td>${st(r.solids, T.solids)}</td></tr>
        <tr><td>Líquido</td><td class="n">${sci(r.liquid)} kg</td><td class="n">1e-8 kg</td><td>${st(r.liquid, T.liquid)}</td></tr>
        <tr><td>Volumen</td><td class="n">${sci(r.volume)} m³</td><td class="n">1e-10 m³</td><td>${st(r.volume, T.volume)}</td></tr>
        <tr><td>Altura</td><td class="n">${sci(r.height)} m</td><td class="n">1e-10 m</td><td>${st(r.height, T.height)}</td></tr>
        <tr><td>Global</td><td class="n">${sci(r.global)} kg</td><td class="n">1e-8 kg</td><td>${st(r.global, T.global)}</td></tr></table>
        <p class="hint">Comprobación: m<sub>s,b</sub> = m<sub>s,0</sub>·F<sub>sed</sub> → ${f(s.msB * 1e3, 6)} g = ${f(s.msB_expected * 1e3, 6)} g. Tasa de acumulación ${f(s.mdot * 1e3, 6)} g/s (${s.mdot === 0 ? 'cero: proceso finalizado' : 'ms0/tf = ρp·αb·A·vb'}).</p>`;
      void G;
    }
  };

  /* ---------- Microlaboratorio de fuerzas (§39) ---------- */
  function renderForces() {
    const d = sim.designActive || sim.designSelected;
    if (!d.forcesTerminal) { $('#modulePane').innerHTML = '<h1>Microlaboratorio de fuerzas</h1><div class="m err">Sin solución terminal para esta configuración.</div>'; return; }
    const F = d.forcesTerminal, F0 = d.forcesInitial, Pp = d.particle;
    $('#modulePane').innerHTML = `<h1>Microlaboratorio de fuerzas — partícula aislada</h1><p class="sub">Balance sobre una esfera de d<sub>p</sub> = ${g(d.inputs.dp * 1e6, 4)} µm. Las fuerzas corresponden a una partícula aislada (v<sub>t</sub>), no a la velocidad colectiva obstaculizada.</p>
      <div class="cards"><div class="card"><h3>Vectores a escala común</h3><canvas id="fcv" width="420" height="380" style="width:100%;max-width:420px;background:#122737;border-radius:8px"></canvas>
        <div class="seg" id="fstate"><button data-fs="0">Reposo (t = 0)</button><button data-fs="1" class="on">Equilibrio terminal</button></div>
        <p class="hint" id="fscale"></p></div>
      <div class="card"><h3>Valores</h3><table class="t">
        <tr><td>Masa individual m<sub>p</sub></td><td class="n">${sci(Pp.mp)} kg</td></tr><tr><td>Diámetro d<sub>p</sub></td><td class="n">${sci(d.inputs.dp)} m</td></tr>
        <tr><td>Peso F<sub>g</sub> (rojo, ↓)</td><td class="n">${sci(F.Fg)} N</td></tr><tr><td>Empuje F<sub>b</sub> (azul, ↑)</td><td class="n">${sci(F.Fb)} N</td></tr>
        <tr><td>Peso efectivo F<sub>ef</sub></td><td class="n">${sci(F.Fef)} N</td></tr><tr><td>Arrastre terminal F<sub>D</sub> (verde, ↑)</td><td class="n">${sci(F.FD)} N</td></tr>
        <tr><td>Fuerza resultante en equilibrio</td><td class="n">${sci(F.Fnet)} N</td></tr><tr><td>Aceleración inicial a<sub>0</sub></td><td class="n">${f(F0.accel, 6)} m/s²</td></tr>
        <tr><td>Reynolds terminal</td><td class="n">${g(d.terminal.Re, 6)}</td></tr><tr><td>Velocidad terminal</td><td class="n">${f(d.terminal.v * 1e3, 6)} mm/s</td></tr>
        <tr><td>Tiempo de respuesta τ<sub>p</sub> (Stokes)</td><td class="n">${f(d.acceleration.taup * 1e3, 5)} ms</td></tr></table>
        <div class="eqbox">${tex('F_g = F_b + F_D \\;\\Rightarrow\\; ' + g(F.Fg, 6) + ' \\approx ' + g(F.Fb, 6) + ' + ' + g(F.FD, 6) + '\\ \\mathrm{N}', true)}</div>
        <p class="hint">Desde el reposo, F<sub>D</sub> = 0 y la partícula acelera con a<sub>0</sub> = g(ρp − ρf)/ρp. Al crecer la velocidad aumenta el arrastre hasta equilibrar el peso efectivo: la aceleración se anula y se alcanza v<sub>t</sub>. Con el modelo de Stokes, el 99 % de v<sub>t,S</sub> se alcanza en ${f(d.acceleration.tTarget * 1e3, 3)} ms, despreciable frente a t<sub>f</sub> = ${f(d.times ? d.times.tf : NaN, 1)} s.</p></div>
      <div class="card"><h3>Aceleración frente a la velocidad (Schiller–Naumann)</h3><div class="chart-box"><canvas id="fch"></canvas></div></div>
      <div class="card"><h3>Respuesta transitoria aproximada (Stokes) — escala temporal independiente</h3><div class="chart-box"><canvas id="fch2"></canvas></div></div></div>`;
    let stIdx = 1;
    const draw = () => {
      const c = $('#fcv'), ctx = c.getContext('2d'); ctx.clearRect(0, 0, c.width, c.height);
      const k = 140 / F.Fg; // escala común: Fg ↦ 140 px
      $('#fscale').textContent = `Escala gráfica común: ${sci(1 / k)} N por píxel (Fg ↦ 140 px). La esfera no está a escala.`;
      const cx = 210, cy = 190;
      ctx.fillStyle = '#D5AF78'; ctx.beginPath(); ctx.arc(cx, cy, 34, 0, 2 * Math.PI); ctx.fill();
      const arr = (x, y, dy, col, lab) => { if (Math.abs(dy) < 1) return; ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + dy); ctx.stroke();
        const s2 = Math.sign(dy); ctx.beginPath(); ctx.moveTo(x - 8, y + dy - s2 * 12); ctx.lineTo(x + 8, y + dy - s2 * 12); ctx.lineTo(x, y + dy); ctx.fill(); ctx.font = '13px sans-serif'; ctx.fillText(lab, x + 10, y + dy / 2); };
      arr(cx, cy + 34, F.Fg * k, '#FF5A5A', `F_g = ${sci(F.Fg)} N`);
      arr(cx - 44, cy - 34, -F.Fb * k, '#5AA0FF', `F_b`);
      const FD = stIdx ? F.FD : 0;
      arr(cx + 44, cy - 34, -FD * k, '#5AD27A', `F_D = ${sci(FD)} N`);
      ctx.fillStyle = '#EAF5FA'; ctx.font = '13px sans-serif';
      ctx.fillText(stIdx ? 'Equilibrio terminal: F_g = F_b + F_D, a = 0' : `Reposo: F_D = 0, a₀ = ${f(F0.accel, 3)} m/s² (↓)`, 14, 22);
      ctx.fillText('Movimiento relativo ↓ · arrastre opuesto ↑', 14, 368);
    };
    draw();
    $$('#fstate button').forEach((b) => b.onclick = () => { stIdx = Number(b.dataset.fs); $$('#fstate button').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
    const ch = new CH.Chart($('#fch'), { title: 'a = (F_g − F_b − F_D(v))/m_p', xLabel: 'v/v_t (—)', yLabel: 'a (m/s²)' });
    const pts = []; for (let i = 0; i <= 40; i++) { const fr = i / 40; pts.push([fr, P.calculateForces(d.inputs, fr * d.terminal.v).accel]); }
    ch.setSeries([{ name: 'aceleración', data: pts }]);
    const ch2 = new CH.Chart($('#fch2'), { title: 'v(t) = v_t,S[1 − exp(−t/τp)]', xLabel: 't (ms)', yLabel: 'v (mm/s)', note: 'Aproximación de Stokes, separada del modelo principal.' });
    const tau = d.acceleration.taup; const p2 = []; for (let i = 0; i <= 100; i++) { const t = 6 * tau * i / 100; p2.push([t * 1e3, P.stokesVelocityAtTime(d.inputs, t) * 1e3]); }
    ch2.setSeries([{ name: 'v(t)', data: p2 }, { name: '0.99·v_t,S', data: [[0, 0.99 * d.stokes.vS * 1e3], [6 * tau * 1e3, 0.99 * d.stokes.vS * 1e3]], dashed: true }]);
  }

  /* ---------- Validación (§84) ---------- */
  function renderValidation() {
    const rows = VAL.runValidationTests();
    const cnt = {}; rows.forEach((r) => { cnt[r.state] = (cnt[r.state] || 0) + 1; });
    const cats = [...new Set(rows.map((r) => r.category))];
    $('#modulePane').innerHTML = `<h1>Validación y control de calidad</h1><p class="sub">Pruebas ejecutadas ahora en este navegador con el motor actual (caso nominal). Aprobadas: ${cnt.APROBADO || 0} · Fallidas: ${cnt.FALLIDO || 0} · Pendientes: ${cnt.PENDIENTE || 0}.
      La verificación numérica no demuestra exactitud experimental: la validación experimental sigue pendiente.</p>
      <div class="tabs" id="vCats"><button data-c="" class="on">Todas</button>${cats.map((c) => `<button data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="btn-row"><button class="btn small" id="vRerun">Ejecutar de nuevo</button><button class="btn small" id="vCsv">Exportar reporte CSV</button></div>
      <div class="card"><table class="t" id="vTab"></table></div>
      <p class="hint">La suite completa sin DOM (Node) está en <code>tests/run-tests.js</code>; sus resultados ejecutados se guardan en <code>tests/RESULTADOS_PRUEBAS.json</code>.</p>`;
    const draw = (cat) => {
      $('#vTab').innerHTML = '<tr><th>ID</th><th>Categoría</th><th>Descripción</th><th>Esperado</th><th>Obtenido</th><th>Error abs.</th><th>Error rel.</th><th>Tolerancia</th><th>Estado</th></tr>' +
        rows.filter((r) => !cat || r.category === cat).map((r) => `<tr><td>${r.id}</td><td>${esc(r.category)}</td><td>${esc(r.desc)}</td><td class="n">${r.expected === null ? '—' : g(r.expected, 10)}</td>
        <td class="n">${r.obtained === null ? '—' : g(r.obtained, 10)}</td><td class="n">${r.absErr === null ? '—' : sci(r.absErr)}</td><td class="n">${r.relErr === null ? '—' : sci(r.relErr)}</td>
        <td class="n">${r.tol === null ? '—' : sci(r.tol)}</td><td class="st-${r.state.split(' ')[0]}">${r.state}</td></tr>`).join('');
    };
    draw('');
    $$('#vCats button').forEach((b) => b.onclick = () => { $$('#vCats button').forEach((x) => x.classList.toggle('on', x === b)); draw(b.dataset.c); });
    $('#vRerun').onclick = renderValidation;
    $('#vCsv').onclick = () => download('sd101_validacion.csv', EXP.validationCSV(rows, Bal.fmt));
  }

  /* ---------- Fundamentos (§63) ---------- */
  function renderFundamentos() {
    const d = sim.designSelected.terminal ? sim.designSelected : P.computeDesign(P.makeInputs());
    const p = d.inputs;
    const sec = (title, body) => `<h3>${title}</h3>${body}`;
    const eq = (t, vars, cond, ref, subs) => `<div class="eqbox">${tex(t, true)}<div class="hint">${vars}</div>${subs ? `<div class="hint">Sustitución actual: ${subs}</div>` : ''}<div class="hint">Aplicación: ${cond}</div><div class="ref">Referencia: ${ref}</div></div>`;
    const MC = 'McCabe, Smith y Harriott, <i>Operaciones unitarias en ingeniería química</i>, 7.ª ed., cap. 7';
    $('#modulePane').innerHTML = `<div class="prose"><h1>Fundamento científico</h1><p class="sub">Cada ecuación indica variables y unidades SI, condiciones de aplicación, referencia y, cuando corresponde, la sustitución con la configuración seleccionada.</p>
    ${sec('1. Principio de sedimentación', '<p>Una partícula más densa que el líquido desciende por gravedad. En una columna discontinua se forman una zona de líquido clarificado (A), una suspensión de concentración uniforme (B) y un lecho de sedimento (D). En otros sistemas aparecen una zona de transición (C) y compresión, que aquí no se modelan.</p>')}
    ${sec('2. Balance de fuerzas, gravedad y empuje', eq('m_p\\frac{dv}{dt}=F_g-F_b-F_D,\\quad F_g=\\rho_p V_p g,\\quad F_b=\\rho_f V_p g', 'm<sub>p</sub> [kg], V<sub>p</sub> = πd<sub>p</sub>³/6 [m³], g [m/s²], ρ [kg/m³], F [N]. Positivo hacia abajo.', 'Partícula esférica aislada. Se omiten la masa añadida y la fuerza de historia (Basset).', MC + ', ec. 7.30, p. 179.', `F<sub>g</sub> = ${sci(d.forcesTerminal.Fg)} N; F<sub>b</sub> = ${sci(d.forcesTerminal.Fb)} N`))}
    ${sec('3. Arrastre y condición terminal', eq('F_D=\\tfrac12 C_D\\rho_f A_p v^2,\\qquad v_t=\\sqrt{\\frac{4 g d_p(\\rho_p-\\rho_f)}{3 C_D \\rho_f}}', 'A<sub>p</sub> = πd<sub>p</sub>²/4 [m²], C<sub>D</sub> [—], v<sub>t</sub> [m/s]', 'Condición terminal dv/dt = 0.', MC + ', ec. 7.37, p. 182.', `v<sub>t</sub> = ${f(d.terminal.v * 1e3, 6)} mm/s`))}
    ${sec('4. Ley de Stokes y número de Reynolds', eq('v_{t,S}=\\frac{g d_p^2(\\rho_p-\\rho_f)}{18\\mu},\\qquad Re_p=\\frac{\\rho_f v d_p}{\\mu},\\qquad C_{D,S}=\\frac{24}{Re}', 'μ [Pa·s]', 'Régimen de Stokes. Criterio conservador adoptado por el Excel: Re,S ≤ 0.1 (no es una frontera universal). McCabe: K = d<sub>p</sub>[gρ<sub>f</sub>(ρ<sub>p</sub>−ρ<sub>f</sub>)/μ²]<sup>1/3</sup> < 2.6.', MC + ', ec. 7.40 y 7.45, pp. 183–184.', `v<sub>t,S</sub> = ${f(d.stokes.vS * 1e3, 6)} mm/s; Re,S = ${g(d.stokes.ReS, 5)}; K = ${g(d.mccabe.K, 4)}`))}
    ${sec('5. Correlación de Schiller–Naumann (régimen intermedio)', eq('C_D=\\frac{24}{Re_p}\\left(1+0.15\\,Re_p^{0.687}\\right),\\qquad v^{(k+1)}=\\frac{v_{t,S}}{1+0.15\\,(Re^{(k)})^{0.687}}', 'Punto fijo desde v<sup>(0)</sup> = v<sub>t,S</sub>, error relativo < 10⁻⁸, máximo 100 iteraciones; bisección de respaldo en (0, v<sub>t,S</sub>].', 'Dominio adoptado por el Excel: 0 < Re < 800.', 'Correlación adoptada en el Excel del proyecto. <span class="tag-v no">artículo original no consultado</span>', `Re = ${g(d.terminal.Re, 6)}, C<sub>D</sub> = ${g(d.terminal.CD, 6)}, ${d.terminal.iterations} iteraciones`))}
    ${sec('6. Número de Arquímedes (comprobación)', eq('Ar=\\frac{g d_p^3 \\rho_f(\\rho_p-\\rho_f)}{\\mu^2},\\qquad C_D Re_p^2=\\frac{4}{3}Ar', '[—]', 'Equilibrio terminal; residuo relativo < 10⁻⁷.', 'Derivada de ' + MC + ', ec. 7.37.', `Ar = ${g(d.archimedes, 6)}; residuo ${sci(d.archimedesResidual)}`))}
    ${sec('7. Sedimentación obstaculizada: Richardson–Zaki (variante del Excel)', eq('v_h=v_t(1-\\alpha_0)^n,\\quad n=\\begin{cases}4.65 & Re<0.2\\\\ 4.4Re^{-0.03} & 0.2\\le Re<1\\\\ 4.4Re^{-0.1} & 1\\le Re<500\\\\ 2.4 & Re\\ge500\\end{cases}', 'α<sub>0</sub> [—], n [—]', 'Variante empírica por tramos, sin corrección de pared, con saltos en Re = 0.2 (4.65 → 4.618) y Re = 500 (2.364 → 2.4). El 1 % de reducción es un criterio didáctico, no un límite de validez.', 'Excel del proyecto. Forma u<sub>s</sub> = u<sub>t</sub>εⁿ: ' + MC + ', ec. 7.46 (Maude y Whitmore) y Fig. 7.8, pp. 185–186. <span class="tag-v no">Richardson y Zaki (1954) no consultado</span>', `n = ${g(d.hindered.n, 5)}, v<sub>h</sub> = ${f(d.hindered.vh * 1e3, 6)} mm/s, δh = ${f(d.hindered.dh, 4)} %`))}
    ${sec('8. Sedimentación discreta y obstaculizada', '<p>Tipo I (libre): partículas que sedimentan individualmente en una suspensión muy diluida; w = v<sub>t</sub>. Tipo III (obstaculizada o zonal): la presencia de otras partículas y el flujo ascendente del líquido desplazado reducen la velocidad; w = v<sub>h</sub>. Tipo II (floculante) y tipo IV (compresión) solo se describen: requerirían datos de agregación o relaciones constitutivas de compresión que el Excel no proporciona.</p>')}
    ${sec('9. Formación de zonas, descenso de la interfase y crecimiento del lecho', eq('z_i(t)=H_0-w\\,t,\\qquad h_b(t)=v_b t,\\qquad v_b=\\frac{\\alpha_0 w}{\\alpha_b-\\alpha_0},\\qquad t_f=\\frac{H_0}{w+v_b}=\\frac{H_0-h_{b,f}}{w}', 'α<sub>b</sub> = 1 − ε<sub>b</sub>; h<sub>b,f</sub> = H<sub>0</sub>α<sub>0</sub>/α<sub>b</sub>', 'Balance de sólidos en la frontera del lecho: α<sub>0</sub>(w + v<sub>b</sub>) = α<sub>b</sub>v<sub>b</sub>. Etapa lineal hasta t<sub>f</sub>; después, estado final constante.', 'Modelo dinámico del Excel; descripción cualitativa de zonas en McCabe, cap. 29.', d.times ? `v<sub>b</sub> = ${sci(d.times.vb)} m/s; t<sub>f</sub> = ${f(d.times.tf, 3)} s; h<sub>b,f</sub> = ${f(d.times.hbf * 1e3, 4)} mm` : ''))}
    ${sec('10. Balances de materia', eq('m_{s,0}=m_{s,su}+m_{s,b},\\quad m_{s,su}=\\rho_p\\alpha_0 A h_s,\\quad m_{s,b}=\\rho_p\\alpha_b A h_b,\\quad m_{l,0}=\\rho_f(A h_c+(1-\\alpha_0)A h_s+\\varepsilon_b A h_b)', 'A [m²], h [m], m [kg]', 'Se verifican cinco residuos (sólidos, líquido, volumen, altura, global) con las tolerancias del Excel.', 'Definición de balance por zonas.', ''))}
    ${sec('11. Período de aceleración (aproximación de Stokes)', eq('\\tau_p=\\frac{\\rho_p d_p^2}{18\\mu},\\qquad v(t)=v_{t,S}\\left[1-e^{-t/\\tau_p}\\right],\\qquad t(f)=-\\tau_p\\ln(1-f)', 'τ<sub>p</sub> [s]', 'Justifica la velocidad constante si t<sub>99</sub>/t<sub>libre</sub> < 1 %. No es la solución transitoria exacta con Schiller–Naumann.', 'Integración de ' + MC + ', ec. 7.30 con C<sub>D</sub> = 24/Re.', `τ<sub>p</sub> = ${f(d.acceleration.taup * 1e3, 5)} ms; t<sub>99</sub> = ${f(d.acceleration.tTarget * 1e3, 5)} ms`))}
    ${sec('12. Métodos numéricos', '<p>La velocidad terminal se obtiene por iteración de punto fijo; si no converge, por bisección. La evolución temporal es analítica: el estado se calcula directamente en cada t, así que no depende de los fotogramas ni de la velocidad de reproducción.</p>')}
    ${sec('13. Limitaciones', '<ul><li>Modelo macroscópico ideal: esferas monodispersas, sin floculación, compresión ni resuspensión.</li><li>Porosidad del lecho supuesta (0.40).</li><li>Efectos de pared despreciados (criterio preliminar dp/D ≤ 0.01).</li><li>Las partículas visibles son representativas y están ampliadas.</li><li>La coincidencia con el Excel es una verificación numérica, no una validación experimental.</li></ul>')}
    ${sec('14. Aplicaciones industriales', '<p>Clarificación de aguas, recuperación de sólidos, espesamiento de lodos y pruebas de laboratorio previas al diseño de espesadores. El diseño de equipos continuos necesita datos y balances adicionales (McCabe, cap. 29).</p>')}
    ${sec('15. Bibliografía', `<ul class="ref">
      <li>McCabe, W. L.; Smith, J. C.; Harriott, P. <i>Operaciones unitarias en ingeniería química</i>, 7.ª ed. (español). Cap. 7: ec. 7.30, 7.37, 7.40, 7.45, 7.46, Fig. 7.8 (pp. 179–186); cap. 29: sedimentación. <span class="tag-v ok">consultado</span></li>
      <li>Orozco Cury, P. I. Guía de proyecto final de aula, Mecánica de Fluidos II, Universidad del Atlántico, 2026-2. <span class="tag-v ok">consultado</span></li>
      <li>Orozco Cury, P. I. Sedimentación (material de clase). <span class="tag-v ok">consultado (sin ecuaciones)</span></li>
      <li>Sedimentador_SD101_corregido.xlsx (equipo del proyecto). <span class="tag-v ok">auditado</span></li>
      <li>Schiller, L.; Naumann, A. (1933). Correlación de arrastre. <span class="tag-v no">no consultado directamente</span></li>
      <li>Richardson, J. F.; Zaki, W. N. (1954). Sedimentation and fluidisation: Part I. <span class="tag-v no">no consultado directamente</span></li>
      <li>Kynch, G. J. (1952). A theory of sedimentation. <span class="tag-v no">no consultado directamente</span></li>
      <li>Geankoplis, C. J. Procesos de transporte y principios de procesos de separación. <span class="tag-v no">no disponible</span></li>
      <li>IAPWS-95 (ρ) y IAPWS 2008 (μ) del agua, evaluadas con el paquete Python «iapws»: diferencias con el Excel a 25 °C de 4.8×10⁻⁵ y 2.5×10⁻⁵ relativas. <span class="tag-v ok">contrastado numéricamente</span></li>
      <li>Documentación oficial de A-Frame 1.3.0, AR.js 3.4.5 y Three.js. <span class="tag-v ok">versiones fijadas</span></li></ul>`)}
    </div>`;
    void p;
  }

  /* ---------- Acceso QR y marcador Hiro (§68, §86) ---------- */
  function renderQR() {
    $('#modulePane').innerHTML = `<div class="prose"><h1>Acceso móvil, marcador Hiro y código QR</h1>
      <p class="sub">El marcador Hiro y el código QR son cosas distintas: Hiro ancla el modelo 3D en realidad aumentada; el QR solo abre la dirección pública del simulador.</p>
      <div class="cards"><div class="card hiro"><h3>Marcador Hiro oficial (AR.js 3.4.5)</h3>
        <img src="vendor/arjs-3.4.5/data/images/hiro.png" alt="Marcador Hiro oficial de AR.js">
        <p><a href="vendor/arjs-3.4.5/data/images/hiro.png" download="marcador_hiro_oficial.png">Descargar el marcador (PNG)</a> · archivo original del repositorio AR-js-org/AR.js, etiqueta 3.4.5.</p>
        <ul class="hint"><li>Imprimir en blanco y negro, sin escalar la proporción, de 8 a 12 cm de lado.</li><li>Dejar un borde blanco amplio alrededor del cuadro negro y no añadir otros elementos cerca.</li>
        <li>Iluminación uniforme, sin reflejos ni sombras sobre el papel; papel mate y plano.</li><li>Mantener el marcador completo dentro de la imagen de la cámara, a 20–60 cm, con inclinación moderada.</li></ul></div>
      <div class="card"><h3>Código QR de la URL pública</h3>
        <p id="qrStatus" class="qr-status">URL pública pendiente de configuración</p>
        <p class="hint">El QR solo debe generarse con la URL real publicada en GitHub Pages. Este simulador no inventa direcciones: escriba la URL cuando la publicación exista y confírmela.</p>
        <input id="qrUrl" type="url" placeholder="https://usuario.github.io/repositorio/" style="width:100%;padding:6px;background:#10202E;border:1px solid var(--line);border-radius:5px">
        <div id="qrHere"></div>
        <label class="hint"><input type="checkbox" id="qrOk"> Confirmo que es la URL real y funcional del simulador publicado</label>
        <div class="btn-row"><button class="btn small accent" id="qrGo">Generar QR</button><button class="btn small" id="qrCopy">Copiar URL</button>
          <button class="btn small" id="qrDl" disabled>Descargar QR (PNG)</button><button class="btn small" id="qrPrint" disabled>Imprimir QR</button></div><div id="qrOut"></div></div>
      <div class="card"><h3>Centro de acceso móvil</h3><ul class="hint"><li>La cámara solo funciona con HTTPS (GitHub Pages) o en localhost.</li><li>En el celular: abra la URL, pulse «RA Hiro», luego «Activar cámara», acepte el permiso y apunte al marcador impreso.</li>
        <li>Si el permiso se negó: en Chrome Android, candado de la barra de direcciones → Permisos → Cámara → Permitir; en Safari iOS, «aA» → Configuración del sitio web → Cámara.</li>
        <li>Para la sustentación por Video Beam: use el modo «Sustentación» y comparta la pantalla del dispositivo.</li>
        <li>Las pruebas en dispositivo real (permisos, detección, pérdida y recuperación del marcador) deben hacerse y registrarse manualmente.</li></ul>
        <h3>Compatibilidad</h3><ul class="hint" id="compat"></ul>
        <p class="hint">Navegadores objetivo: Chrome/Edge recientes en Android y escritorio, Safari iOS 15 o posterior. Compatibilidad declarada por las bibliotecas; la verificación en cada teléfono queda pendiente.</p></div></div></div>`;
    const here = location.href.replace(/[#?].*$/, '').replace(/index\.html$/, '');
    if (location.protocol === 'https:' && !/^(localhost|127\.)/.test(location.hostname)) {
      $('#qrHere').innerHTML = `<p class="hint">Dirección actual: <code>${esc(here)}</code> <button class="btn small" id="qrUseHere">Usar esta URL</button></p>`;
      $('#qrUseHere').onclick = () => { $('#qrUrl').value = here; };
    }
    const cap = [
      ['Contexto seguro (HTTPS o localhost)', window.isSecureContext === true],
      ['Acceso a cámara (getUserMedia)', !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)],
      ['WebGL', (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (e) { return false; } })()],
      ['Portapapeles', !!(navigator.clipboard && navigator.clipboard.writeText)]];
    $('#compat').innerHTML = cap.map(([n, ok]) => `<li>${ok ? '✓' : '×'} ${n} <span class="hint">(en este navegador)</span></li>`).join('');
    let qrCanvas = null;
    $('#qrCopy').onclick = async () => {
      const u = $('#qrUrl').value.trim();
      if (!u) { toast('URL pública pendiente de configuración.'); return; }
      try { await navigator.clipboard.writeText(u); toast('URL copiada.'); } catch (e) { toast('No fue posible copiar; seleccione y copie la URL manualmente.'); }
    };
    $('#qrGo').onclick = () => {
      const u = $('#qrUrl').value.trim();
      if (!/^https:\/\/[^\s]+$/.test(u)) { toast('Escriba una URL https válida.'); return; }
      if (!$('#qrOk').checked) { toast('Confirme que la URL es la real publicada.'); return; }
      const q = qrcode(0, 'M'); q.addData(u); q.make();
      const n = q.getModuleCount(), cell = 8, margin = 4 * cell; // zona silenciosa de 4 módulos
      qrCanvas = document.createElement('canvas'); qrCanvas.width = qrCanvas.height = n * cell + 2 * margin;
      const c = qrCanvas.getContext('2d'); c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, qrCanvas.width, qrCanvas.height); c.fillStyle = '#000000';
      for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) c.fillRect(margin + k * cell, margin + r * cell, cell, cell);
      $('#qrOut').innerHTML = `<img alt="Código QR de ${esc(u)}" src="${qrCanvas.toDataURL('image/png')}" style="max-width:220px;background:#fff"><p class="hint">${esc(u)}</p>`;
      $('#qrStatus').textContent = 'URL configurada por el usuario: ' + u;
      $('#qrDl').disabled = false; $('#qrPrint').disabled = false;
    };
    $('#qrDl').onclick = () => { if (!qrCanvas) return; const a = document.createElement('a'); a.href = qrCanvas.toDataURL('image/png'); a.download = 'sd101_qr.png'; a.click(); };
    $('#qrPrint').onclick = () => {
      if (!qrCanvas) return;
      const w = window.open('', '_blank');
      if (!w) { toast('El navegador bloqueó la ventana de impresión.'); return; }
      w.document.write(`<!DOCTYPE html><title>SD-101 · QR</title><body style="text-align:center;font-family:sans-serif"><h2>SEDIMENT LAB — SD-101</h2><img src="${qrCanvas.toDataURL('image/png')}" style="width:8cm"><p>${esc($('#qrUrl').value.trim())}</p><script>onload=()=>print()<\/script></body>`);
      w.document.close();
    };
  }

  /* ---------- Comparador (§57) ---------- */
  const Cmp = {
    A: null, B: null, t: 0, run: false, last: 0, speed: 10, title: '',
    OPTS: [['actual', 'Configuración seleccionada'], ['nominal', 'Nominal SD-101'], ['libre', 'Libre 0.01 %'], ['obs5', 'Obstaculizada 5 %'], ['obs10', 'Obstaculizada 10 %'],
      ['finas', 'Partículas finas 10 µm'], ['gruesas', 'Partículas 200 µm'], ['visc', 'Viscosidad 5 mPa·s'], ['rho15', 'ρp = 1500 kg/m³'], ['h1', 'H₀ = 1.0 m'], ['d02', 'D = 0.20 m'], ['e36', 'εb = 0.36'], ['e50', 'εb = 0.50']],
    cfg(id) {
      const m = { nominal: {}, libre: { settlingMode: 'libre', alpha0: 0.0001 }, obs5: { alpha0: 0.05 }, obs10: { alpha0: 0.1 }, finas: { dp: 10e-6 }, gruesas: { dp: 200e-6 },
        visc: { fluidMode: 'personalizado', rhoF: 997, mu: 0.005 }, rho15: { rhoP: 1500 }, h1: { H0: 1.0 }, d02: { D: 0.2 }, e36: { epsB: 0.36 }, e50: { epsB: 0.5 } };
      return id === 'actual' ? Object.assign({}, sim.selected) : P.makeInputs(m[id]);
    },
    load(a, b, title) { this.A = P.computeDesign(P.makeInputs(a)); this.B = P.computeDesign(P.makeInputs(b)); this.t = 0; this.title = title || ''; this.render(); },
    render() {
      if (!this.A) { this.A = P.computeDesign(P.makeInputs()); this.B = P.computeDesign(P.makeInputs({ alpha0: 0.05 })); }
      const sel = (id) => `<select id="${id}">${this.OPTS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>`;
      $('#modulePane').innerHTML = `<h1>Comparador simultáneo</h1><p class="sub">${esc(this.title)} Dos experiencias del mismo SD-101 con un <b>reloj físico común</b> (sin normalizar tiempos). Si una termina antes, conserva su estado final.</p>
        <div class="btn-row"><label class="hint">A: ${sel('cA')}</label><label class="hint">B: ${sel('cB')}</label><button class="btn small" id="cLoad">Cargar</button>
        <button class="btn small accent" id="cPlay">Iniciar / pausar</button><button class="btn small" id="cReset">t = 0</button>
        <label class="hint">Velocidad <select id="cSpd"><option>1</option><option>5</option><option selected>10</option><option>25</option><option>50</option></select>×</label><b class="num" id="cT"></b></div>
        <div class="cmp-views"><canvas id="cvA"></canvas><canvas id="cvB"></canvas></div>
        <div class="cards" style="margin-top:10px"><div class="card"><h3>Resultados (variables que cambian en amarillo)</h3><table class="t" id="cTab"></table>
        <p class="hint">Una diferencia de espesor del lecho no se debe solo a la velocidad: también depende del inventario inicial de sólidos y de la porosidad.</p></div>
        <div class="card"><div class="chart-box"><canvas id="cCh"></canvas></div></div><div class="card"><div class="chart-box"><canvas id="cCh2"></canvas></div></div></div>`;
      $('#cLoad').onclick = () => { this.A = P.computeDesign(this.cfg($('#cA').value)); this.B = P.computeDesign(this.cfg($('#cB').value)); this.t = 0; this.title = ''; this.render(); };
      $('#cPlay').onclick = () => { this.run = !this.run; this.last = performance.now(); };
      $('#cReset').onclick = () => { this.t = 0; this.draw(); };
      $('#cSpd').onchange = (e) => { this.speed = Number(e.target.value); };
      $('#cSpd').value = String(this.speed);
      this.parts = [this.A, this.B].map((d) => (d.times ? SIM.generateParticles(d, 500, 9, 0) : null));
      this.table(); this.charts(); this.draw();
    },
    table() {
      const A = this.A, B = this.B, rows = [];
      const keys = [['dp', 'd_p', 1e6, 'µm'], ['rhoP', 'ρp', 1, 'kg/m³'], ['rhoF', 'ρf', 1, 'kg/m³'], ['mu', 'μ', 1e3, 'mPa·s'], ['alpha0', 'α₀', 100, '%'], ['epsB', 'εb', 1, '—'], ['D', 'D', 1, 'm'], ['H0', 'H₀', 1, 'm'], ['settlingMode', 'modo', null, '']];
      keys.forEach(([k, n, s, u]) => { const a = A.inputs[k], b = B.inputs[k]; rows.push(`<tr class="${a !== b ? 'chg' : ''}"><td>${n}</td><td class="n">${s ? g(a * s, 5) : a}</td><td class="n">${s ? g(b * s, 5) : b}</td><td>${u}</td></tr>`); });
      const r = (n, fa, u) => rows.push(`<tr><td>${n}</td><td class="n">${A.times ? fa(A) : '—'}</td><td class="n">${B.times ? fa(B) : '—'}</td><td>${u}</td></tr>`);
      r('v<sub>t</sub>', (d) => f(d.terminal.v * 1e3, 5), 'mm/s'); r('w', (d) => f(d.w * 1e3, 5), 'mm/s'); r('Re<sub>p</sub>', (d) => g(d.terminal.Re, 5), '—');
      r('t<sub>f</sub>', (d) => f(d.times.tf, 2), 's'); r('h<sub>b,f</sub>', (d) => f(d.times.hbf * 1e3, 4), 'mm'); r('m<sub>s,0</sub>', (d) => f(d.geometry.ms0 * 1e3, 4), 'g');
      rows.push('<tr><th colspan="4">En el tiempo común actual</th></tr>');
      r('z<sub>i</sub>', (d) => f(P.calculateStateAtTime(d, this.t).zi * 100, 3), 'cm');
      r('m<sub>s,b</sub>', (d) => f(P.calculateMassBalances(d, P.calculateStateAtTime(d, this.t)).msB * 1e3, 4), 'g');
      r('Sedimentado', (d) => f(P.calculateStateAtTime(d, this.t).F * 100, 2), '%');
      r('Lecho', (d) => f(P.calculateStateAtTime(d, this.t).hb * 1e3, 4), 'mm');
      $('#cTab').innerHTML = `<tr><th>Variable</th><th>A</th><th>B</th><th>unidad</th></tr>` + rows.join('');
    },
    charts() {
      const mk = (id, title, yl, fn) => {
        const c = new CH.Chart($('#' + id), { title, xLabel: 't (s) — tiempo físico común', yLabel: yl });
        const tmax = Math.max(this.A.times ? this.A.times.tf : 0, this.B.times ? this.B.times.tf : 0) * 1.05;
        const ser = (d, name) => { const pts = []; if (!d.times) return { name, data: [] }; for (let i = 0; i <= 200; i++) { const t = tmax * i / 200; pts.push([t, fn(d, t)]); } return { name, data: pts }; };
        c.setSeries([ser(this.A, 'A'), ser(this.B, 'B')]); return c;
      };
      this.c1 = mk('cCh', 'Altura de interfase', 'zᵢ (cm)', (d, t) => P.calculateStateAtTime(d, t).zi * 100);
      this.c2 = mk('cCh2', 'Porcentaje sedimentado', 'P_sed (%)', (d, t) => P.calculateStateAtTime(d, t).F * 100);
    },
    drawOne(cv, d, parts, label) {
      const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      cv.width = r.width * dpr; cv.height = r.height * dpr;
      const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#122737'; ctx.fillRect(0, 0, r.width, r.height);
      if (!d.times) { ctx.fillStyle = '#FF8A8A'; ctx.fillText('Configuración no ejecutable', 20, 30); return; }
      const Hmax = Math.max(this.A.inputs.H0, this.B.inputs.H0), Dmax = Math.max(this.A.inputs.D, this.B.inputs.D);
      const sc = Math.min((r.height - 60) / Hmax, (r.width * 0.5) / Dmax); // escala común a ambas vistas
      const W = d.inputs.D * sc, x0 = r.width / 2 - W / 2, yb = r.height - 24, st = P.calculateStateAtTime(d, this.t);
      const Y = (y) => yb - y * sc;
      ctx.fillStyle = 'rgba(159,216,234,0.10)'; ctx.fillRect(x0, Y(d.inputs.H0), W, (d.inputs.H0 - st.zi) * sc);
      ctx.fillStyle = 'rgba(201,167,116,0.30)'; ctx.fillRect(x0, Y(st.zi), W, st.hs * sc);
      ctx.fillStyle = '#B98A4E'; ctx.fillRect(x0, Y(st.hb), W, Math.max(st.hb * sc, st.hb > 0 ? 1 : 0));
      if (parts) { const H = SIM.particleHeights(d, parts, this.t).heights; ctx.fillStyle = '#D5AF78';
        for (let i = 0; i < parts.count; i++) { const y = H[i]; const ya = d.times.vb * parts.y0[i] / (d.w + d.times.vb); if (y <= ya + 1e-15 && this.t > 0) continue; ctx.fillRect(x0 + (parts.x[i] / d.inputs.D + 0.5) * W - 1, Y(y) - 1, 2, 2); } }
      ctx.strokeStyle = '#83D4E5'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 - 6, Y(st.zi)); ctx.lineTo(x0 + W + 6, Y(st.zi)); ctx.stroke();
      ctx.strokeStyle = '#F2A33A'; ctx.beginPath(); ctx.moveTo(x0 - 6, Y(st.hb)); ctx.lineTo(x0 + W + 6, Y(st.hb)); ctx.stroke();
      ctx.strokeStyle = '#BFE6F2'; ctx.lineWidth = 1.5; ctx.strokeRect(x0, Y(d.inputs.H0 * 1.08), W, d.inputs.H0 * 1.08 * sc);
      ctx.fillStyle = '#EAF5FA'; ctx.font = '13px sans-serif';
      ctx.fillText(`${label} · ${st.status}`, 10, 18); ctx.fillText(`zᵢ = ${f(st.zi * 100, 3)} cm · lecho ${f(st.hb * 1e3, 3)} mm · ${f(st.F * 100, 1)} %`, 10, 36);
      ctx.fillStyle = '#9FB3C2'; ctx.fillText('Sección científica sincronizada (escala común)', 10, r.height - 6);
    },
    draw() {
      if (!$('#cvA')) return;
      this.drawOne($('#cvA'), this.A, this.parts[0], 'A'); this.drawOne($('#cvB'), this.B, this.parts[1], 'B');
      $('#cT').textContent = `t = ${f(this.t, 2)} s`;
      if (this.c1) { this.c1.setMarker(this.t); this.c2.setMarker(this.t); }
    },
    tick() {
      if (!$('#cvA')) return;
      const now = performance.now();
      if (this.run) {
        this.t += (now - this.last) / 1000 * this.speed;
        const tmax = Math.max(this.A.times ? this.A.times.tf : 0, this.B.times ? this.B.times.tf : 0);
        if (this.t >= tmax) { this.t = tmax; this.run = false; }
      }
      this.last = now;
      this.draw(); this.table();
    },
    stop() { this.run = false; }
  };

  /* ================= Fichas de ecuaciones (§48) ================= */
  const EQ = {
    stokes: (d) => ({ t: 'Ley de Stokes', e: 'v_{t,S}=\\dfrac{g\\,d_p^{2}\\,(\\rho_p-\\rho_f)}{18\\,\\mu}', sym: 'g: gravedad [m/s²]; d<sub>p</sub>: diámetro de partícula [m]; ρ<sub>p</sub>, ρ<sub>f</sub>: densidades [kg/m³]; μ: viscosidad dinámica [Pa·s]; v<sub>t,S</sub> [m/s].',
      sub: `v_{t,S}=\\dfrac{${g(d.inputs.g)}\\times(${sci(d.inputs.dp)})^2\\times${g(d.geometry.drho)}}{18\\times${g(d.inputs.mu)}}`, res: `${f(d.stokes.vS * 1e3, 6)} mm/s (Re,S = ${g(d.stokes.ReS, 5)})`,
      int: d.stokes.withinCriterion ? 'Dentro del criterio conservador del Excel.' : 'Re,S > 0.1: el Excel exige un modelo de arrastre corregido (Schiller–Naumann). Según McCabe (K < 2.6) el régimen sería de Stokes; la diferencia entre ambos modelos es ' + f(d.terminal.deltaVPct, 3) + ' %.',
      ref: 'McCabe 7.ª ed., ec. 7.40, p. 183.' }),
    sn: (d) => ({ t: 'Schiller–Naumann', e: 'C_D=\\dfrac{24}{Re_p}\\left(1+0.15\\,Re_p^{0.687}\\right)', sym: 'Re<sub>p</sub> = ρ<sub>f</sub>v d<sub>p</sub>/μ [—]; C<sub>D</sub> [—].',
      sub: `C_D=\\dfrac{24}{${g(d.terminal.Re, 6)}}\\left(1+0.15\\times${g(d.terminal.Re, 6)}^{0.687}\\right)`, res: `C<sub>D</sub> = ${g(d.terminal.CD, 6)}; v<sub>t</sub> = ${f(d.terminal.v * 1e3, 6)} mm/s (${d.terminal.iterations} iteraciones)`,
      int: 'Corrige el arrastre de Stokes por efectos inerciales; v<sub>t</sub> < v<sub>t,S</sub>.', ref: 'Correlación adoptada por el Excel; artículo original no consultado.' }),
    rz: (d) => ({ t: 'Richardson–Zaki (variante del Excel)', e: 'v_h=v_t\\,(1-\\alpha_0)^{n}', sym: 'α<sub>0</sub>: fracción volumétrica de sólidos [—]; n: exponente por tramos de Re<sub>p</sub> [—].',
      sub: `v_h=${f(d.terminal.v * 1e3, 6)}\\times(1-${g(d.inputs.alpha0)})^{${g(d.hindered.n, 5)}}\\ \\mathrm{mm/s}`, res: `${f(d.hindered.vh * 1e3, 6)} mm/s; reducción ${f(d.hindered.dh, 4)} %`,
      int: d.hindered.classification + '. El 1 % es un criterio didáctico, no un límite de validez.', ref: 'Excel del proyecto; forma u<sub>s</sub> = u<sub>t</sub>εⁿ en McCabe ec. 7.46 (p. 185).' }),
    bal: (d) => { const s = sim.snapshot().state || d.final; return { t: 'Balance de sólidos', e: 'm_{s,0}=m_{s,su}+m_{s,b}', sym: 'm<sub>s,0</sub>: sólidos iniciales; m<sub>s,su</sub>: en suspensión; m<sub>s,b</sub>: en el lecho [kg].',
      sub: `${f(d.geometry.ms0 * 1e3, 6)}\\ \\mathrm{g}=${f(s.msSu * 1e3, 6)}+${f(s.msB * 1e3, 6)}\\ \\mathrm{g}`, res: `Residuo R<sub>s</sub> = ${sci(s.residuals.solids)} kg (tolerancia 1e-10 kg)`,
      int: 'La masa de sólidos se conserva en todo instante: lo que sale de la suspensión entra al lecho.', ref: 'Balance de materia por zonas (modelo del Excel).' }; },
    tf: (d) => ({ t: 'Tiempo final corregido', e: 't_f=\\dfrac{H_0}{w+v_b},\\quad v_b=\\dfrac{\\alpha_0 w}{\\alpha_b-\\alpha_0}', sym: 'H<sub>0</sub> [m]; w: velocidad efectiva [m/s]; v<sub>b</sub>: ascenso del lecho [m/s]; α<sub>b</sub> = 1 − ε<sub>b</sub>.',
      sub: `t_f=\\dfrac{${g(d.inputs.H0)}}{${sci(d.w)}+${sci(d.times.vb)}}`, res: `${f(d.times.tf, 4)} s (${f(d.times.tf / 60, 4)} min)`, int: 'La interfase que baja y el lecho que sube se encuentran en t<sub>f</sub>; después la zona B desaparece.', ref: 'Modelo dinámico del Excel.' })
  };
  $$('#eqstrip [data-tex]').forEach((s) => { s.innerHTML = tex(s.dataset.tex); });
  $$('#eqstrip .eq').forEach((b) => b.addEventListener('click', () => {
    const d = sim.designActive || sim.designSelected; if (!d.times) { toast('Configuración no ejecutable.'); return; }
    const c = EQ[b.dataset.eq](d);
    modal(`<h3 style="color:var(--cyan)">${c.t}</h3><div class="eqbox">${tex(c.e, true)}</div><p><b>Símbolos y unidades:</b> ${c.sym}</p>
      <p><b>Sustitución (valores actuales, SI):</b></p><div class="eqbox">${tex(c.sub, true)}</div><p><b>Resultado:</b> ${c.res}</p><p><b>Interpretación:</b> ${c.int}</p><p class="ref"><b>Referencia:</b> ${c.ref}</p>`);
  }));

  /* ================= Sustentación y recorrido guiado (§70) ================= */
  const TOUR = [
    ['Presentación del SD-101', 'Columna cilíndrica discontinua de 100 mm de diámetro con 0.50 m de suspensión de esferas de vidrio en agua (0.1 % en volumen).', () => { sim.restoreNominal(); afterSelectionChange(); orbit && orbit.setView('interior'); }],
    ['Caracterización de partículas y fluido', 'dp = 50 µm, ρp = 2500 kg/m³, ρf = 997 kg/m³, μ = 0.89 mPa·s. El panel derecho muestra vt, Re y el diagnóstico.', () => { document.body.classList.remove('right-collapsed'); }],
    ['Balance de fuerzas', 'Peso, empuje y arrastre: en el equilibrio terminal Fg = Fb + FD.', () => { setLayer('forces', true); }],
    ['Inicio de la sedimentación', 'Se inicia la corrida a 10×. Las partículas descienden verticalmente con la velocidad del modelo.', () => { setLayer('forces', false); sim.setPlayback(10); $('#pbSpeed').value = '10'; sim.start(); }],
    ['Formación del clarificado', 'La región superior queda libre de partículas; la cámara científica sigue la interfase.', () => { setLayer('magnifier', true); $('#sciTarget').value = 'interfase'; applySci(); }],
    ['Descenso de la interfase', 'La interfase A–B baja con velocidad constante w = vh. Puede pausar y medir w con la regla científica.', () => { sim.seek(sim.designActive.times.tf * 0.5); }],
    ['Comparación libre y obstaculizada', 'El comparador usa un reloj común: libre (0.01 %) frente a obstaculizada al 5 %.', () => { openModule('comparador'); Cmp.load({ settlingMode: 'libre', alpha0: 0.0001 }, { alpha0: 0.05 }, 'Libre frente a obstaculizada.'); }],
    ['Formación del lecho', 'El lecho crece desde el fondo con vb; en el caso nominal mide solo 0.83 mm (ver lupa del lecho).', () => { openModule('simulacion'); $('#sciTarget').value = 'lecho'; applySci(); sim.seek(sim.designActive.times.tf * 0.9); }],
    ['Conservación de materia', 'Los cinco residuos de balance se mantienen por debajo de sus tolerancias en todo instante.', () => { openModule('balances'); sim.seek(sim.designActive.times.tf); }],
    ['Validación de resultados', 'El motor reproduce los valores de referencia del Excel corregido; la validación experimental queda pendiente.', () => { openModule('validacion'); }]
  ];
  let tourI = -1;
  function showTour(i) {
    tourI = i; const t = $('#tour');
    if (i < 0 || i >= TOUR.length) { t.hidden = true; tourI = -1; return; }
    const [h, txt, act] = TOUR[i];
    t.hidden = false;
    t.innerHTML = `<h3>${i + 1}/${TOUR.length} · ${h}</h3><p>${txt}</p><div class="btn-row"><button class="btn small" id="tPrev" ${i === 0 ? 'disabled' : ''}>Anterior</button>
      <button class="btn small accent" id="tNext">${i === TOUR.length - 1 ? 'Terminar' : 'Siguiente'}</button><button class="btn small" id="tPause">Pausar aquí</button><button class="btn small" id="tExit">Salir del recorrido</button></div>`;
    try { act(); } catch (e) { /* el paso es opcional */ }
    $('#tPrev').onclick = () => showTour(i - 1); $('#tNext').onclick = () => showTour(i + 1); $('#tExit').onclick = () => showTour(-1); $('#tPause').onclick = () => sim.pause();
  }
  $('#btnSust').onclick = () => {
    const on = document.body.classList.toggle('sust');
    $('#btnSust').classList.toggle('accent', on);
    if (on) { openModule('simulacion'); setLayer('magnifier', true); modal(`<h3>Modo sustentación</h3><p>Equipo maximizado, etiquetas grandes, variables esenciales, cronómetro y pausa siempre visibles. Puede girar y ampliar el equipo y activar capas.</p><div class="btn-row"><button class="btn accent" id="startTour">Iniciar experiencia guiada (opcional)</button></div>`);
      $('#startTour').onclick = () => { $('#modal').hidden = true; showTour(0); }; }
    else showTour(-1);
    setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
  };

  /* ================= Ayuda, paneles, pestañas móviles ================= */
  $('#btnHelp').onclick = () => modal(`<h3>Ayuda rápida</h3><ul class="hint">
    <li><b>Configuración:</b> cada control recalcula el modelo. Si hay una corrida en curso, se pausa y se muestran las predicciones aparte; «Aplicar configuración» inicia una corrida nueva desde t = 0.</li>
    <li><b>Visor 3D:</b> arrastre para girar la cámara (el equipo no gira), rueda o pellizco para acercar, clic derecho o Mayús+arrastre para subir o bajar el foco.</li>
    <li><b>Cámara científica:</b> sigue la interfase, una trazadora o el lecho; muestra la región física observada y la ampliación efectiva.</li>
    <li><b>Reproducción:</b> el tiempo físico avanza como factor × tiempo real. La barra temporal y los accesos 0–100 % evalúan la solución matemática. Barra espaciadora: iniciar/pausar/reanudar.</li>
    <li><b>Escalas:</b> las partículas visibles son representativas y están ampliadas; las dimensiones estructurales (pared, altura libre, base) son solo visuales.</li></ul>`);
  $$('.collapse').forEach((b) => b.addEventListener('click', () => { document.body.classList.toggle(b.dataset.collapse + '-collapsed'); setTimeout(() => window.dispatchEvent(new Event('resize')), 30); }));
  $$('.mtabs button').forEach((b) => b.addEventListener('click', () => {
    document.body.dataset.tab = b.dataset.tab;
    $$('.mtabs button').forEach((x) => x.classList.toggle('on', x === b));
    if (b.dataset.tab === 'graficas') openModule('graficas');
    else if (b.dataset.tab === 'mas') { openModule('balances'); }
    else openModule('simulacion');
    setTimeout(() => window.dispatchEvent(new Event('resize')), 30);
  }));
  window.addEventListener('resize', () => { if (Charts.chart && $('#chMain')) Charts.chart.resize(); });

  /* ================= Realidad aumentada ================= */
  function goAR() { if (sim.status === 'EJECUTANDO') sim.pause(); saveState(); location.href = 'ar.html'; }
  $('#btnAR').onclick = goAR; $('#btnAR2').onclick = goAR;

  /* ================= Arranque ================= */
  buildSliders(); selectionMsgs(); renderInstr(true);
  requestAnimationFrame(loop);
  window.SD101App.openModule = openModule;
  window.SD101App.runValidationTests = VAL.runValidationTests;
  /* API con los nombres de §72: alias de las implementaciones existentes (no duplican lógica). */
  const CSV_KINDS = {
    entradas: (f) => EXP.inputsCSV(sim.designActive, f), resultados: (f) => EXP.resultsCSV(sim.designActive, f),
    serie: (f) => EXP.seriesCSV(sim.designActive, f), recorrida: (f) => EXP.seriesCSV(sim.designActive, f, sim.tSim),
    trazadoras: (f) => EXP.tracersCSV(sim.designActive, f), convergencia: (f) => EXP.convergenceCSV(sim.designActive, f),
    validacion: (f) => EXP.validationCSV(VAL.runValidationTests(), f)
  };
  Object.assign(window.SD101App, {
    generateTimeSeries: () => SIM.generateTimeSeries(sim.designActive),
    updateScene: () => { if (model) model.tick(); },
    updateInterfaceTracking: () => { updateSciFrame(); return sciCam ? sciCam.info : null; },
    updateParticleTracking: () => sim.snapshot().tracers,
    updateIndicators: () => renderInstr(true),
    updateCharts: () => Mod.tick(sim.snapshot()),
    startSimulation: () => sim.start(), pauseSimulation: () => sim.pause(), resumeSimulation: () => sim.resume(),
    stopSimulation: () => sim.stop(), resetSimulation: () => sim.reset(),
    enterAR: goAR,
    /** exportCSV(tipo, formato) → texto CSV; tipos: entradas, resultados, serie, recorrida, trazadoras, convergencia, validacion */
    exportCSV: (kind, fmt) => (CSV_KINDS[kind] || CSV_KINDS.resultados)(fmt || 'es'),
    // Acceso de solo lectura para pruebas automatizadas (§56, §57)
    experiences: EXPS, loadExperience, Cmp
  });
})();
