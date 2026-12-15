/*
 * SEDIMENT LAB — SD-101 · validation.js
 * runValidationTests(): verificación matemática ejecutable en el navegador
 * (panel «Validación y control de calidad», §84) y en Node.
 * Los resultados esperados vienen del prompt §77/§78 y del Excel recalculado
 * (Fase 01); nunca se copian estados CORRECTO/REVISAR del Excel.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./config.js'), require('./physics.js'), require('./simulation.js'), require('./data/excel-states.js'));
  } else {
    root.SD101Validation = factory(root.SD101Config, root.SD101Physics, root.SD101Simulation, root.SD101ExcelStates);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (CFG, P, SIM, EX) {
  'use strict';
  const STATES = { OK: 'APROBADO', FAIL: 'FALLIDO', NA: 'NO APLICABLE', PEND: 'PENDIENTE' };

  function halfUlp(text) {
    const [mant, e] = text.toLowerCase().split('e');
    const dec = mant.includes('.') ? mant.split('.')[1].length : 0;
    return 0.5 * Math.pow(10, -dec + (e ? Number(e) : 0));
  }

  function runValidationTests() {
    const rows = [];
    const add = (r) => {
      const abs = r.obtained === null || r.expected === null ? null : Math.abs(r.obtained - r.expected);
      const rel = abs === null ? null : (r.expected !== 0 ? abs / Math.abs(r.expected) : abs);
      let state = r.state;
      if (!state) state = abs !== null && abs <= r.tol ? STATES.OK : STATES.FAIL;
      rows.push(Object.assign({ absErr: abs, relErr: rel, state }, r));
    };
    const d = P.computeDesign(P.makeInputs());
    const U = CFG.UNITS, REF = CFG.REFERENCE.values;
    const fin = d.final;
    const ref = (id, desc, key, val, unit) => {
      const t = REF[key];
      add({ id, category: 'Verificación matemática', desc: `${desc} [${unit}] (§77)`, expected: Number(t), obtained: val, tol: halfUlp(t) + 1e-12 * Math.abs(Number(t)), tolNote: '½ unidad de la última cifra publicada' });
    };
    ref('V-01', 'Área transversal', 'A', d.geometry.A, 'm²');
    ref('V-02', 'Volumen inicial', 'V0_L', d.geometry.V0 * U.M3_TO_L, 'L');
    ref('V-03', 'Masa inicial de sólidos', 'ms0_g', d.geometry.ms0 * U.KG_TO_G, 'g');
    ref('V-04', 'Masa inicial de líquido', 'ml0_kg', d.geometry.ml0, 'kg');
    ref('V-05', 'Número teórico de partículas', 'N0', d.particle.N0, '—');
    ref('V-06', 'Peso individual', 'Fg', d.forcesTerminal.Fg, 'N');
    ref('V-07', 'Empuje individual', 'Fb', d.forcesTerminal.Fb, 'N');
    ref('V-08', 'Arrastre terminal', 'FD', d.forcesTerminal.FD, 'N');
    ref('V-09', 'Aceleración inicial', 'a0', d.forcesInitial.accel, 'm/s²');
    ref('V-10', 'Velocidad de Stokes', 'vS_mms', d.stokes.vS * U.MS_TO_MMS, 'mm/s');
    ref('V-11', 'Reynolds de Stokes', 'ReS', d.stokes.ReS, '—');
    ref('V-12', 'Velocidad terminal corregida (SN)', 'vt_mms', d.terminal.v * U.MS_TO_MMS, 'mm/s');
    ref('V-13', 'Reynolds corregido', 'Re', d.terminal.Re, '—');
    ref('V-14', 'Coeficiente de arrastre', 'CD', d.terminal.CD, '—');
    ref('V-15', 'Iteraciones de punto fijo', 'iterations', d.terminal.iterations, '—');
    ref('V-16', 'Número de Arquímedes', 'Ar', d.archimedes, '—');
    ref('V-17', 'Exponente Richardson–Zaki', 'n', d.hindered.n, '—');
    ref('V-18', 'Velocidad obstaculizada', 'vh_mms', d.hindered.vh * U.MS_TO_MMS, 'mm/s');
    ref('V-19', 'Reducción por concentración', 'dh_pct', d.hindered.dh, '%');
    ref('V-20', 'Velocidad de crecimiento del lecho', 'vb', d.times.vb, 'm/s');
    ref('V-21', 'Tiempo libre', 'tlibre', d.times.tFree, 's');
    ref('V-22', 'Tiempo obstaculizado sin lecho', 'th', d.times.tHindered, 's');
    ref('V-23', 'Tiempo final corregido', 'tf', d.times.tf, 's');
    ref('V-24', 'Altura final del lecho', 'hbf_mm', d.times.hbf * 1e3, 'mm');
    ref('V-25', 'Volumen final del lecho', 'Vbf_mL', fin.Vb * U.M3_TO_ML, 'mL');
    ref('V-26', 'Volumen clarificado', 'Vcf_L', fin.Vc * U.M3_TO_L, 'L');
    ref('V-27', 'Masa de líquido retenida', 'mlb_g', fin.mlB * U.KG_TO_G, 'g');
    ref('V-28', 'Sedimento húmedo', 'mwet_g', fin.mWet * U.KG_TO_G, 'g');
    ref('V-29', 'Recuperación teórica de líquido', 'Rliq_pct', fin.Rliq, '%');
    ref('V-30', 'Tasa de acumulación', 'mdot_gs', d.massRate * U.KG_TO_G, 'g/s');
    ref('V-31', 'Constante de tiempo τp', 'taup_ms', d.acceleration.taup * 1e3, 'ms');
    ref('V-32', 't99 (Stokes)', 't99_ms', d.acceleration.tTarget * 1e3, 'ms');

    const T = CFG.TOLERANCES;
    add({ id: 'V-33', category: 'Verificación matemática', desc: 'Residuo relativo de Arquímedes |1 − CD·Re²/(4Ar/3)|', expected: 0, obtained: d.archimedesResidual, tol: T.archimedesRel });
    add({ id: 'V-34', category: 'Verificación matemática', desc: 'Equilibrio terminal |Fef − FD|/Fef', expected: 0, obtained: d.forceResidualRel, tol: T.forceBalanceRel, tolNote: 'Tolerancia adicional de la Fase 02' });
    const bi = P.solveTerminalVelocity(d.inputs, { method: 'bisection' });
    add({ id: 'V-35', category: 'Verificación matemática', desc: 'Punto fijo vs bisección de respaldo (dif. relativa)', expected: bi.v, obtained: d.terminal.v, tol: 1e-10 * bi.v, tolNote: 'Tolerancia adicional' });

    // 101 estados frente al Excel
    const grid = SIM.timeGrid(d);
    const cmp = [['t', 's', T.finalTime], ['zi', 'm', T.height], ['hc', 'm', T.height], ['hs', 'm', T.height], ['hb', 'm', T.height],
      ['F', '—', T.finalFraction], ['msB', 'kg', T.solids], ['msSu', 'kg', T.solids], ['mlC', 'kg', T.liquid], ['mlSu', 'kg', T.liquid], ['mlB', 'kg', T.liquid]];
    cmp.forEach(([k, u, tol], i) => {
      let worst = 0, at = 0;
      for (let j = 0; j < 101; j++) { const e = Math.abs(grid[j][k] - EX[k][j]); if (e > worst) { worst = e; at = j; } }
      add({ id: `E-${String(i + 1).padStart(2, '0')}`, category: 'Verificación matemática', desc: `101 estados: ${k} [${u}] — máx. |motor − Excel| (paso ${at})`,
        expected: 0, obtained: worst, tol });
    });
    // Balances en los 101 estados
    const res = { solids: 0, liquid: 0, volume: 0, height: 0, global: 0 };
    grid.forEach((g) => { for (const r in res) res[r] = Math.max(res[r], g.residuals[r]); });
    [['B-01', 'solids', 'Balance de sólidos', 'kg', T.solids], ['B-02', 'liquid', 'Balance de líquido', 'kg', T.liquid],
      ['B-03', 'volume', 'Balance de volumen', 'm³', T.volume], ['B-04', 'height', 'Balance de altura', 'm', T.height],
      ['B-05', 'global', 'Balance global', 'kg', T.global]].forEach(([id, k, desc, u, tol]) =>
      add({ id, category: 'Verificación matemática', desc: `${desc} máx. en 101 estados [${u}]`, expected: 0, obtained: res[k], tol }));
    const last = grid[100];
    add({ id: 'B-06', category: 'Verificación matemática', desc: 'Fracción sedimentada final', expected: 1, obtained: last.F, tol: T.finalFraction });
    add({ id: 'B-07', category: 'Verificación matemática', desc: 'Altura de suspensión final [m]', expected: 0, obtained: last.hs, tol: T.finalSuspension });
    add({ id: 'B-08', category: 'Verificación matemática', desc: 'Altura final del lecho [m]', expected: d.times.hbf, obtained: last.hb, tol: T.finalBed });
    // Estados §78
    [[25, '37.520833'], [50, '25.041667'], [75, '12.562500'], [100, '0.083333']].forEach(([k, zi], i) =>
      add({ id: `R-0${i + 1}`, category: 'Verificación matemática', desc: `Estado ${k} %: interfase desde el fondo [cm] (§78)`, expected: Number(zi), obtained: grid[k].zi * 100, tol: halfUlp(zi) }));
    // Casos límite
    const eq = P.computeDesign(P.makeInputs({ rhoP: 997 }), { enforceRanges: false });
    add({ id: 'L-01', category: 'Pruebas de integración', desc: 'Δρ = 0 bloquea la corrida sin dividir entre cero', expected: 1, obtained: (!eq.canRun && eq.terminal.v === 0) ? 1 : 0, tol: 0 });
    const fl = P.computeDesign(P.makeInputs({ rhoP: 900 }), { enforceRanges: false });
    add({ id: 'L-02', category: 'Pruebas de integración', desc: 'ρp < ρf: flotación fuera de alcance', expected: 1, obtained: !fl.canRun ? 1 : 0, tol: 0 });
    const hi = P.computeDesign(P.makeInputs({ alpha0: 0.6 }), { enforceRanges: false });
    add({ id: 'L-03', category: 'Pruebas de integración', desc: 'α₀ ≥ αb bloquea la corrida', expected: 1, obtained: !hi.canRun ? 1 : 0, tol: 0 });
    const big = P.computeDesign(P.makeInputs({ dp: 5e-3, D: 0.2 }), { enforceRanges: false });
    add({ id: 'L-04', category: 'Pruebas de integración', desc: 'Re ≥ 800 bloquea la corrida', expected: 1, obtained: !big.canRun ? 1 : 0, tol: 0 });

    // Categorías que no se pueden verificar automáticamente aquí
    add({ id: 'M-01', category: 'Pruebas manuales', desc: 'Detección estable del marcador Hiro impreso en un dispositivo real', expected: null, obtained: null, tol: null, state: STATES.PEND });
    add({ id: 'M-02', category: 'Pruebas manuales', desc: 'Permisos de cámara, pérdida/recuperación del marcador y liberación de la cámara', expected: null, obtained: null, tol: null, state: STATES.PEND });
    add({ id: 'M-03', category: 'Pruebas manuales', desc: 'Funcionamiento en GitHub Pages (HTTPS) y proyección por Video Beam', expected: null, obtained: null, tol: null, state: STATES.PEND });
    add({ id: 'X-01', category: 'Validación experimental', desc: 'Comparación con mediciones reales de una probeta de sedimentación', expected: null, obtained: null, tol: null, state: STATES.PEND });
    return rows;
  }

  return Object.freeze({ STATES, runValidationTests });
});
