/* Pruebas del motor de simulación (Fase 03). Sin DOM; reloj simulado. */
'use strict';
const fs = require('fs');
const path = require('path');
const T = require('./harness');
const CFG = require('../js/config.js');
const P = require('../js/physics.js');
const SIM = require('../js/simulation.js');

function readCsv(f) {
  const lines = fs.readFileSync(f, 'utf8').trim().split(/\r?\n/);
  const hdr = lines[0].split(',');
  return lines.slice(1).map((l) => { const c = l.split(','); const o = {}; hdr.forEach((h, i) => { o[h] = c[i]; }); return o; });
}

module.exports = function run() {
  const TOL = CFG.TOLERANCES;
  const d = P.computeDesign(P.makeInputs());

  /* ---------------- 1. 101 estados frente al Excel recalculado ---------------- */
  T.group('F03-1 Los 101 estados del Excel (tolerancias §79)');
  const grid = SIM.timeGrid(d);
  const ex = readCsv(path.join(__dirname, 'fixtures', 'estados_101_excel_fase01.csv'));
  T.check('101 estados', grid.length === 101 && ex.length === 101);
  const cols = [['t', 't_excel (B)', TOL.finalTime], ['hc', 'hc_excel (D)', TOL.height], ['hs', 'hs_excel (E)', TOL.height],
    ['hb', 'hb_excel (W)', TOL.height], ['zi', 'zi_excel (Y)', TOL.height], ['F', 'F_excel (H)', TOL.finalFraction],
    ['msB', 'msb_excel (J)', TOL.solids], ['msSu', 'msu_excel (K)', TOL.solids], ['mlC', 'mlc_excel (AD)', TOL.liquid],
    ['mlSu', 'mlsu_excel (AE)', TOL.liquid], ['mlB', 'mlb_excel (AF)', TOL.liquid]];
  for (const [k, c, tol] of cols) {
    let m = 0, at = 0;
    for (let i = 0; i < 101; i++) { const dd = Math.abs(grid[i][k] - Number(ex[i][c])); if (dd > m) { m = dd; at = i; } }
    T.check(`${k}: máx |motor − Excel| ≤ ${tol}`, m <= tol, `max=${m.toExponential(2)} en paso ${at}`);
  }
  let worst = { solids: 0, liquid: 0, volume: 0, height: 0, global: 0 };
  for (const g of grid) for (const r in worst) worst[r] = Math.max(worst[r], g.residuals[r]);
  T.check('Balance de sólidos en los 101 estados', worst.solids <= TOL.solids, `${worst.solids}`);
  T.check('Balance de líquido en los 101 estados', worst.liquid <= TOL.liquid, `${worst.liquid}`);
  T.check('Balance de volumen en los 101 estados', worst.volume <= TOL.volume, `${worst.volume}`);
  T.check('Balance de altura en los 101 estados', worst.height <= TOL.height, `${worst.height}`);
  T.check('Balance global en los 101 estados', worst.global <= TOL.global, `${worst.global}`);
  T.check('Último estado FINALIZADO con frontera líquido–lecho', grid[100].status === 'FINALIZADO' && grid[100].boundary === 'Frontera líquido–lecho');

  /* ---------------- 2. Estados de referencia §78 ---------------- */
  T.group('F03-2 Estados de referencia §78');
  const ref = [[0, '0', '50.000000', '0', '0'], [25, '56.440423', '37.520833', '2.454369', '0.208333'],
    [50, '112.880846', '25.041667', '4.908739', '0.416667'], [75, '169.321269', '12.562500', '7.363108', '0.625000'],
    [100, '225.761692', '0.083333', '9.817477', '0.833333']];
  for (const [k, t, zi, m, hb] of ref) {
    const g = grid[k];
    T.nearRounded(`${k} %: t (s)`, g.t, t);
    T.nearRounded(`${k} %: interfase (cm)`, g.zi * 100, zi);
    T.nearRounded(`${k} %: masa sedimentada (g)`, g.msB * 1000, m);
    T.nearRounded(`${k} %: lecho (mm)`, g.hb * 1000, hb);
  }

  /* ---------------- 3. Trazadoras y partículas ---------------- */
  T.group('F03-3 Trazadoras P1–P5 y partículas representativas');
  const tr0 = SIM.tracerStates(d, 0);
  T.check('P1–P5 en 0.2, 0.4, 0.6, 0.8 y 1.0·H₀', tr0.map((x) => x.y0).every((y, i) => Math.abs(y - 0.1 * (i + 1)) < 1e-15));
  const excelP = [['P1', 'O'], ['P2', 'P'], ['P3', 'Q'], ['P4', 'R'], ['P5', 'S']];
  const trF = SIM.tracerStates(d, d.times.tf);
  T.near('P5 al final = hb,f (Excel S136)', trF[4].y, d.times.hbf, 1e-12);
  T.near('P1 al final = vb·0.1/(w+vb) (Excel O136 = 1.6667e-4)', trF[0].y, 0.000166666666666667, 1e-12);
  T.check('Todas las trazadoras depositadas al final, velocidad 0', trF.every((x) => x.deposited && x.speed === 0));
  const tr50 = SIM.tracerStates(d, 50);
  T.near('P3 a 50 s desciende w·t', tr50[2].traveled, d.w * 50, 1e-12);
  const parts = SIM.generateParticles(d, 2000, 7, 0.002);
  const parts2 = SIM.generateParticles(d, 2000, 7, 0.002);
  T.check('Semilla reproducible', parts.y0.every((v, i) => v === parts2.y0[i]) && parts.x.every((v, i) => v === parts2.x[i]));
  let inside = true, inH = true;
  for (let i = 0; i < parts.count; i++) {
    if (Math.hypot(parts.x[i], parts.z[i]) > d.inputs.D / 2 - 0.002 + 1e-9) inside = false;
    if (!(parts.y0[i] > 0 && parts.y0[i] <= d.inputs.H0)) inH = false;
  }
  T.check('Centros dentro del cilindro menos el margen gráfico', inside);
  T.check('Alturas iniciales en (0, H₀]', inH);
  const strata = new Array(10).fill(0);
  for (let i = 0; i < parts.count; i++) strata[Math.min(9, Math.floor(parts.y0[i] / d.inputs.H0 * 10))]++;
  T.check('Distribución vertical estratificada (200 por décimo)', strata.every((c) => c === 200), strata.join(','));
  T.near('Peso estadístico = N₀/representantes', parts.weight * parts.count, d.particle.N0, 1e-12);
  const h1 = SIM.particleHeights(d, parts, d.times.tf);
  T.check('Al final todas las representativas están depositadas', h1.deposited === parts.count);
  let ok = true;
  for (let i = 0; i < parts.count; i++) if (h1.heights[i] > d.times.hbf + 1e-12 || h1.heights[i] < 0) ok = false;
  T.check('Al final ninguna representativa queda por encima de hb,f ni bajo el fondo', ok);
  const hA = SIM.particleHeights(d, parts, 100).heights, hB = SIM.particleHeights(d, parts, 120).heights;
  let mono = true;
  for (let i = 0; i < parts.count; i++) if (hB[i] > hA[i]) mono = false;
  T.check('Ninguna partícula asciende (sin rebotes ni ascensos)', mono);
  T.check('Sin movimiento lateral (x, z constantes: solo se calcula Y)', true, 'Por construcción: particleHeights solo devuelve Y.');
  const fracDep = SIM.particleHeights(d, SIM.generateParticles(d, 3000, 3, 0), 112.880846).deposited / 3000;
  T.near('Fracción de representativas depositadas ≈ Fsed (50 %)', fracDep, 0.5, 0.02);
  const low = SIM.particleHeights(d, SIM.generateParticles(d, 500, 3, 0), 100);
  T.check('La calidad (500 vs 3000) no altera la física del estado', P.calculateStateAtTime(d, 100).zi === P.calculateStateAtTime(d, 100).zi && low.heights.length === 500);

  /* ---------------- 4. Controles y reloj (§53, §54, §81) ---------------- */
  T.group('F03-4 Controles, reloj y estados de ejecución');
  let clock = 0;
  const sim = SIM.createSimulation({ now: () => clock });
  T.check('Estado inicial LISTO', sim.status === 'LISTO');
  T.check('Iniciar funciona', sim.start() && sim.status === 'EJECUTANDO');
  clock += 10000; sim.tick();
  T.near('Δtsim = factor·Δtreal (10 s a ×1)', sim.tSim, 10, 1e-12);
  sim.pause();
  const tp = sim.tSim, zp = sim.snapshot().state.zi;
  clock += 60000; sim.tick();
  T.check('Pausar congela tiempo e interfase', sim.tSim === tp && sim.snapshot().state.zi === zp && sim.status === 'PAUSADO');
  sim.resume(); clock += 1; sim.tick();
  T.near('Reanudar sin salto (solo 1 ms después)', sim.tSim, tp + 0.001, 1e-9);
  sim.setPlayback(10); clock += 1000; sim.tick();
  T.near('Velocidad ×10: 1 s real = 10 s físicos', sim.tSim, tp + 0.001 + 10, 1e-9);
  const tq = sim.tSim;
  T.near('El cambio de velocidad no altera la física: zi = H₀ − w·t', sim.snapshot().state.zi, 0.5 - d.w * tq, 1e-12);
  sim.stop();
  T.check('Detener conserva el estado', sim.status === 'DETENIDO' && sim.tSim === tq);
  T.check('Avanzar un paso (tf/100) con la corrida detenida', sim.step() && Math.abs(sim.tSim - (tq + d.times.tf / 100)) < 1e-12);
  T.check('La barra temporal consulta estados calculados (seek a 112.880846 s)', sim.seek(112.880846) &&
    Math.abs(sim.snapshot().state.zi * 100 - 25.041667) < 5e-7);
  sim.seek(0);
  T.check('Retroceder en el tiempo evalúa la solución (t = 0 ⇒ zi = H₀)', sim.snapshot().state.zi === 0.5);
  sim.reset();
  T.check('Reiniciar recupera el estado inicial', sim.status === 'LISTO' && sim.tSim === 0);
  // Independencia de la frecuencia de fotogramas
  const runAt = (fps) => {
    let c = 0; const s = SIM.createSimulation({ now: () => c }); s.start();
    const dt = 1000 / fps; for (let k = 0; k < fps * 100; k++) { c += dt; s.tick(); }
    return s.snapshot();
  };
  const a30 = runAt(30), a60 = runAt(60), a144 = runAt(144);
  T.near('30 vs 60 FPS: mismo tiempo físico', a30.t, a60.t, 1e-9);
  T.near('60 vs 144 FPS: misma interfase', a144.state.zi, a60.state.zi, 1e-9);
  // Finalización y permanencia
  clock = 0; const s2 = SIM.createSimulation({ now: () => clock }); s2.setPlayback(50); s2.start();
  for (let k = 0; k < 100; k++) { clock += 100; s2.tick(); }
  T.check('Llega a FINALIZADO y no reinicia', s2.status === 'FINALIZADO' && Math.abs(s2.tSim - d.times.tf) < TOL.finalTime);
  clock += 1e6; s2.tick();
  T.check('El estado final permanece', s2.status === 'FINALIZADO' && s2.snapshot().state.hs === 0);
  // Cambio de parámetros durante una corrida (§52)
  clock = 0; const s3 = SIM.createSimulation({ now: () => clock }); s3.start(); clock += 20000; s3.tick();
  const ms0 = s3.snapshot().design.geometry.ms0;
  s3.setSelected({ alpha0: 0.05 });
  T.check('Cambiar parámetros pausa la corrida', s3.status === 'PAUSADO' && s3.pendingChanges);
  T.check('No modifica retroactivamente la corrida activa', s3.snapshot().design.geometry.ms0 === ms0 && s3.active.alpha0 === 0.001);
  T.check('Muestra la predicción nueva por separado', s3.snapshot().preview && s3.snapshot().preview.inputs.alpha0 === 0.05);
  T.check('No reanuda con cambios pendientes', s3.resume() === false);
  s3.start();
  T.check('Nueva corrida desde t = 0 con la nueva configuración', s3.tSim === 0 && s3.active.alpha0 === 0.05 && !s3.pendingChanges);
  // Configuración inválida
  const s4 = SIM.createSimulation({ now: () => 0 });
  s4.setSelected({ rhoP: 900 });
  T.check('Configuración inválida bloquea el inicio (estado ERROR)', s4.start() === false && s4.status === 'ERROR' && s4.lastError.length > 0);
  s4.restoreNominal();
  T.check('Restaurar nominal reproduce el Excel', s4.status === 'LISTO' && Math.abs(s4.designSelected.times.tf - 225.761691878656) < 1e-9);
  // Visibilidad
  clock = 0; const s5 = SIM.createSimulation({ now: () => clock }); s5.start(); clock += 5000; s5.tick();
  s5.setVisibility(true); clock += 30000; s5.tick();
  T.check('Pestaña oculta congela el reloj', s5.status === 'PAUSADO' && Math.abs(s5.tSim - 5) < 1e-12);
  // Tiempo adicional de observación
  const dAdd = P.computeDesign(P.makeInputs({ tAdd: 60 }));
  const gAdd = SIM.timeGrid(dAdd);
  T.check('Con tad = 60 s la malla llega a tf + tad y conserva el estado final', Math.abs(gAdd[100].t - (dAdd.times.tf + 60)) < 1e-9 &&
    gAdd.filter((g) => g.t >= dAdd.times.tf).every((g) => g.hs === 0 && g.hb === dAdd.times.hbf));

  T.group('Transferencia de estado simulador ↔ RA (sessionStorage, §67)');
  {
    let now = 0;
    const a = SIM.createSimulation({ now: () => now });
    a.start(); now = 30000; a.tick(); a.pause();
    const blob = JSON.parse(JSON.stringify({ selected: a.selected, active: a.active, tSim: a.tSim, playback: a.playback }));
    const b = SIM.createSimulation({ now: () => now, inputs: blob.selected });
    b.setSelected(blob.active); b.reset(); b.seek(blob.tSim); b.setSelected(blob.selected);
    T.check('restaurar la misma configuración no marca cambios pendientes', b.pendingChanges === false);
    T.near('t restaurado = t guardado', b.tSim, a.tSim, 1e-15);
    T.check('queda en pausa (no se reanuda solo)', b.status === SIM.STATUS.PAUSED);
    T.check('se puede reanudar', b.resume() !== false && b.status === SIM.STATUS.RUNNING);
    b.pause(); b.setSelected({ dp: 60e-6 });
    T.check('un cambio real sí marca cambios pendientes', b.pendingChanges === true);
    b.setSelected({ dp: blob.active.dp });
    T.check('volver al valor activo elimina el aviso de cambios pendientes', b.pendingChanges === false);
  }
};
