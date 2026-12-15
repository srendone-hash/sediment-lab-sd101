/*
 * SEDIMENT LAB — SD-101 · simulation.js
 * Fase 03: estado central, reloj físico único, estados de ejecución,
 * malla de 101 estados, trazadoras P1–P5 y partículas representativas.
 * Sin DOM. El reloj real se inyecta (performance.now en el navegador),
 * de modo que las pruebas pueden controlarlo.
 *
 * Coordenadas (§25): eje Y hacia arriba, origen en el fondo interior,
 * gravedad en −Y. Todo en SI.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./config.js'), require('./physics.js'));
  } else {
    root.SD101Simulation = factory(root.SD101Config, root.SD101Physics);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (CFG, P) {
  'use strict';

  const STATUS = Object.freeze({
    READY: 'LISTO', RUNNING: 'EJECUTANDO', PAUSED: 'PAUSADO',
    STOPPED: 'DETENIDO', FINISHED: 'FINALIZADO', ERROR: 'ERROR'
  });
  const PLAYBACK_FACTORS = Object.freeze([0.25, 0.5, 1, 2, 5, 10, 20, 50]);
  const TRACERS = Object.freeze([
    { id: 'P1', frac: 0.2 }, { id: 'P2', frac: 0.4 }, { id: 'P3', frac: 0.6 },
    { id: 'P4', frac: 0.8 }, { id: 'P5', frac: 1.0 }
  ]);

  /* Igualdad de configuraciones (claves de la selección; números comparados exactamente) */
  function sameInputs(sel, act) {
    if (!act) return false;
    return Object.keys(sel).every((k) => sel[k] === act[k] || (typeof sel[k] === 'number' && typeof act[k] === 'number' && Number.isNaN(sel[k]) && Number.isNaN(act[k])));
  }

  /* ---------------- PRNG reproducible (mulberry32) ---------------- */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Partículas representativas (§26, §28). Centros físicos dentro del
   * cilindro: r = Rmax·√u, θ = 2πq; alturas estratificadas en (0, H0].
   * visualMargin reduce el radio máximo para que la esfera gráfica no
   * atraviese la pared; no cambia ninguna trayectoria.
   */
  function generateParticles(design, count, seed, visualMargin) {
    const n = Math.max(1, Math.floor(count));
    const rnd = mulberry32(seed === undefined ? 101 : seed);
    const R = design.inputs.D / 2;
    const Rmax = Math.max(0, R - (visualMargin || 0));
    const H0 = design.inputs.H0;
    const x = new Float32Array(n), z = new Float32Array(n), y0 = new Float64Array(n);
    const order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    for (let i = n - 1; i > 0; i--) { // barajado reproducible de los estratos
      const j = Math.floor(rnd() * (i + 1));
      const t = order[i]; order[i] = order[j]; order[j] = t;
    }
    for (let i = 0; i < n; i++) {
      const r = Rmax * Math.sqrt(rnd());
      const th = 2 * Math.PI * rnd();
      x[i] = r * Math.cos(th);
      z[i] = r * Math.sin(th);
      const s = order[i];
      y0[i] = H0 * (s + rnd()) / n;        // estrato s, posición uniforme dentro del estrato
      if (y0[i] <= 0) y0[i] = H0 * 1e-9;  // el centro físico nunca en el fondo exacto
    }
    const N0 = design.particle ? design.particle.N0 : 0;
    return { count: n, x, z, y0, weight: N0 / n, seed: seed === undefined ? 101 : seed };
  }

  /** Alturas actuales (Y) de todas las representativas en el tiempo t, escritas en out. */
  function particleHeights(design, parts, t, out) {
    const w = design.w, vb = design.times.vb, tf = design.times.tf;
    const ts = Math.min(Math.max(t, 0), tf);
    const res = out || new Float64Array(parts.count);
    let deposited = 0;
    for (let i = 0; i < parts.count; i++) {
      const y0 = parts.y0[i];
      const ya = vb * y0 / (w + vb);
      const y = y0 - w * ts;
      if (y <= ya) { res[i] = ya; deposited++; } else res[i] = y;
    }
    return { heights: res, deposited };
  }

  /** Trazadoras P1–P5 (§29). */
  function tracerStates(design, t) {
    const H0 = design.inputs.H0;
    return TRACERS.map((tr) => {
      const y0 = tr.frac * H0;
      const pp = P.calculateParticlePosition(design, y0, t);
      return {
        id: tr.id, y0, y: pp.z, traveled: y0 - pp.z, speed: pp.deposited ? 0 : design.w,
        tDep: pp.tDep, yDep: pp.zDep, deposited: pp.deposited, dp: design.inputs.dp
      };
    });
  }

  /** Malla temporal del Excel (§55): ti = i·tobs/Nt; el último punto es tobs exacto. */
  function timeGrid(design) {
    const Nt = design.inputs.Nt || 100;
    const tobs = design.times.tf + (design.inputs.tAdd || 0);
    const dt = tobs / Nt;
    const out = [];
    for (let i = 0; i <= Nt; i++) {
      const t = i === Nt ? tobs : Math.min(tobs, i * dt);
      const st = P.calculateMassBalances(design, P.calculateStateAtTime(design, t));
      st.step = i;
      st.tracers = tracerStates(design, t);
      out.push(st);
    }
    return out;
  }

  /* ================================================================== */
  /* Motor de simulación: fuente única de estado y reloj único (§53, §73) */
  /* ================================================================== */
  function createSimulation(options) {
    const opt = Object.assign({ now: null, inputs: null }, options || {});
    const now = opt.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const listeners = new Set();

    const S = {
      nominal: P.makeInputs(),
      selected: P.makeInputs(opt.inputs || {}),
      designSelected: null,
      active: null,
      designActive: null,
      status: STATUS.READY,
      tSim: 0,
      playback: 1,
      lastReal: null,
      pendingChanges: false,
      autoPausedByVisibility: false,
      lastError: null,
      runId: 0
    };

    function emit(reason) { for (const fn of listeners) fn(reason, api); }
    function tObs() { return S.designActive.times.tf + (S.designActive.inputs.tAdd || 0); }

    function computeSelected() {
      S.designSelected = P.computeDesign(S.selected);
      return S.designSelected;
    }

    function loadActive() {
      S.active = Object.assign({}, S.selected);
      S.designActive = S.designSelected;
      S.tSim = 0;
      S.pendingChanges = false;
      S.runId++;
    }

    computeSelected();
    if (S.designSelected.canRun) loadActive();

    /** Avanza el reloj físico: Δtsim = factor·Δtreal (§53). */
    function tick() {
      if (S.status !== STATUS.RUNNING) return false;
      const t = now();
      const dReal = (t - S.lastReal) / 1000;
      S.lastReal = t;
      if (dReal > 0) S.tSim += S.playback * dReal;
      if (S.tSim >= tObs()) { S.tSim = tObs(); S.status = STATUS.FINISHED; emit('finished'); }
      else emit('tick');
      return true;
    }

    const api = {
      STATUS,
      get status() { return S.status; },
      get tSim() { return S.tSim; },
      get playback() { return S.playback; },
      get selected() { return Object.assign({}, S.selected); },
      get active() { return S.active ? Object.assign({}, S.active) : null; },
      get designSelected() { return S.designSelected; },
      get designActive() { return S.designActive; },
      get pendingChanges() { return S.pendingChanges; },
      get lastError() { return S.lastError; },
      get runId() { return S.runId; },
      tick,
      onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

      /** Cambia la configuración seleccionada (§52). No toca la corrida activa. */
      setSelected(changes) {
        Object.assign(S.selected, changes);
        computeSelected();
        if (S.status === STATUS.RUNNING) { tick(); S.status = STATUS.PAUSED; }
        // Solo hay cambios pendientes si la selección difiere de las entradas de la corrida activa
        S.pendingChanges = S.designActive !== null && S.status !== STATUS.READY && !sameInputs(S.selected, S.designActive.inputs);
        if (S.status === STATUS.READY || S.status === STATUS.ERROR) {
          if (S.designSelected.canRun) { loadActive(); S.status = STATUS.READY; S.lastError = null; }
        }
        emit('selected');
      },

      start() {
        if (!S.designSelected.canRun) {
          S.status = STATUS.ERROR;
          S.lastError = S.designSelected.errors.slice();
          emit('error');
          return false;
        }
        loadActive();
        S.lastError = null;
        S.status = STATUS.RUNNING;
        S.lastReal = now();
        emit('start');
        return true;
      },
      pause() {
        if (S.status !== STATUS.RUNNING) return false;
        tick();
        if (S.status === STATUS.RUNNING) S.status = STATUS.PAUSED;
        emit('pause');
        return true;
      },
      resume() {
        if (S.status !== STATUS.PAUSED || S.pendingChanges) return false;
        S.lastReal = now(); // sin saltos: el tiempo en pausa no cuenta
        S.status = STATUS.RUNNING;
        S.autoPausedByVisibility = false;
        emit('resume');
        return true;
      },
      stop() {
        if (S.status !== STATUS.RUNNING && S.status !== STATUS.PAUSED) return false;
        if (S.status === STATUS.RUNNING) tick();
        if (S.status !== STATUS.FINISHED) S.status = STATUS.STOPPED;
        emit('stop');
        return true;
      },
      reset() {
        computeSelected();
        if (S.designSelected.canRun) { loadActive(); S.status = STATUS.READY; S.lastError = null; }
        else { S.status = STATUS.ERROR; S.lastError = S.designSelected.errors.slice(); }
        emit('reset');
      },
      restoreNominal() {
        S.selected = P.makeInputs();
        api.reset();
        emit('nominal');
      },
      /** Avanza un paso (predeterminado tf/100) con la corrida en pausa, detenida o lista. */
      step(dt) {
        if (!S.designActive) return false;
        if (![STATUS.PAUSED, STATUS.STOPPED, STATUS.READY].includes(S.status) || S.pendingChanges) return false;
        const h = dt === undefined ? S.designActive.times.tf / 100 : dt;
        S.tSim = Math.min(tObs(), S.tSim + h);
        if (S.status === STATUS.READY) S.status = STATUS.PAUSED;
        if (S.tSim >= tObs()) S.status = STATUS.FINISHED;
        emit('step');
        return true;
      },
      /** Explorar el tiempo: evalúa la solución analítica en t (no invierte la gravedad). */
      seek(t) {
        if (!S.designActive || S.pendingChanges) return false;
        if (S.status === STATUS.RUNNING) S.status = STATUS.PAUSED;
        S.tSim = Math.min(Math.max(t, 0), tObs());
        if (S.status === STATUS.READY) S.status = STATUS.PAUSED;
        if (S.status === STATUS.FINISHED && S.tSim < tObs()) S.status = STATUS.PAUSED;
        if (S.tSim >= tObs() && S.status !== STATUS.STOPPED) S.status = STATUS.FINISHED;
        emit('seek');
        return true;
      },
      setPlayback(f) {
        if (!(f > 0)) return false;
        if (S.status === STATUS.RUNNING) tick();
        S.playback = f;
        emit('playback');
        return true;
      },
      /** Pestaña oculta: congela el reloj (§55). */
      setVisibility(hidden) {
        if (hidden && S.status === STATUS.RUNNING) { api.pause(); S.autoPausedByVisibility = true; }
        else if (!hidden && S.status === STATUS.RUNNING) S.lastReal = now();
      },

      /** Instantánea completa del estado físico en tSim (fuente única de estado). */
      snapshot() {
        const d = S.designActive;
        if (!d) return { status: S.status, t: 0, design: S.designSelected, state: null };
        const st = P.calculateMassBalances(d, P.calculateStateAtTime(d, S.tSim));
        return {
          status: S.status, t: S.tSim, tObs: tObs(), progress: Math.min(1, S.tSim / d.times.tf),
          design: d, state: st, tracers: tracerStates(d, S.tSim), playback: S.playback,
          pendingChanges: S.pendingChanges, preview: S.pendingChanges ? S.designSelected : null, runId: S.runId
        };
      },
      timeGrid() { return S.designActive ? timeGrid(S.designActive) : []; }
    };
    return api;
  }

  // generateTimeSeries (§72) es la misma función que timeGrid: una sola implementación.
  return Object.freeze({ STATUS, PLAYBACK_FACTORS, TRACERS, mulberry32, generateParticles, particleHeights,
    tracerStates, timeGrid, generateTimeSeries: timeGrid, createSimulation });
});
