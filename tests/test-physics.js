/* Pruebas del motor matemático (Fase 02). Sin DOM. */
'use strict';
const path = require('path');
const fs = require('fs');
const T = require('./harness');
const CFG = require('../js/config.js');
const P = require('../js/physics.js');

const IND = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'referencias_independientes_fase01.json'), 'utf8')).valores;
const ind = (k) => Number(IND[k]);
const U = CFG.UNITS;
const REF = CFG.REFERENCE.values;

module.exports = function run() {
  const nom = P.makeInputs();
  const d = P.computeDesign(nom);

  /* ---------------- 1. Caso nominal frente al §77 (cifras publicadas) ---------------- */
  T.group('F02-1 Referencias §77 (½ unidad de la última cifra publicada)');
  T.check('Caso nominal ejecutable', d.canRun, JSON.stringify(d.errors));
  const G = d.geometry, Pp = d.particle, F = d.forcesTerminal, fin = d.final;
  const pairs = [
    ['A', G.A], ['V0', G.V0], ['V0_L', G.V0 * U.M3_TO_L], ['Vs0_mL', G.Vs0 * U.M3_TO_ML],
    ['ms0_g', G.ms0 * U.KG_TO_G], ['ml0_kg', G.ml0], ['m0_kg', G.m0], ['N0', Pp.N0], ['drho', G.drho],
    ['Fg', F.Fg], ['Fb', F.Fb], ['Fef', F.Fef], ['FD', F.FD], ['a0', d.forcesInitial.accel],
    ['vS_mms', d.stokes.vS * U.MS_TO_MMS], ['ReS', d.stokes.ReS], ['vt_mms', d.terminal.v * U.MS_TO_MMS],
    ['Re', d.terminal.Re], ['CD', d.terminal.CD], ['iterations', d.terminal.iterations], ['Ar', d.archimedes],
    ['n', d.hindered.n], ['vh_mms', d.hindered.vh * U.MS_TO_MMS], ['dh_pct', d.hindered.dh],
    ['vb', d.times.vb], ['tlibre', d.times.tFree], ['th', d.times.tHindered], ['tf', d.times.tf],
    ['tf_min', d.times.tf * U.S_TO_MIN], ['hbf_mm', d.times.hbf * 1e3], ['Vbf_mL', fin.Vb * U.M3_TO_ML],
    ['Vcf_L', fin.Vc * U.M3_TO_L], ['msb_g', fin.msB * U.KG_TO_G], ['mlb_g', fin.mlB * U.KG_TO_G],
    ['mwet_g', fin.mWet * U.KG_TO_G], ['Rliq_pct', fin.Rliq], ['Psed_pct', fin.Psed], ['mdot_gs', d.massRate * U.KG_TO_G],
    ['taup_ms', d.acceleration.taup * 1e3], ['t99_ms', d.acceleration.tTarget * 1e3]
  ];
  for (const [k, v] of pairs) T.nearRounded(`§77 ${k}`, v, REF[k]);

  /* ---------------- 2. Frente al recálculo independiente de la Fase 01 (40 dígitos) ---------------- */
  T.group('F02-2 Referencias independientes (mpmath, Fase 01)');
  const tol = 1e-12;
  const indPairs = [
    ['A', G.A], ['V0', G.V0], ['Vp', Pp.Vp], ['Ap', Pp.Ap], ['mp', Pp.mp], ['Vs0', G.Vs0], ['Vl0', G.Vl0],
    ['ms0', G.ms0], ['ml0', G.ml0], ['m0', G.m0], ['N0', Pp.N0], ['Cs0', G.Cs0], ['rho_sus', G.rhoSus],
    ['nu', G.nu], ['HD', G.HD], ['lam', G.lambda], ['S', G.S], ['Fg', F.Fg], ['Fb', F.Fb], ['Fef', F.Fef],
    ['a0acc', F.a0], ['vS', d.stokes.vS], ['ReS', d.stokes.ReS], ['CDS', d.stokes.CDS], ['Ar', d.archimedes],
    ['K_McCabe', d.mccabe.K], ['taup', d.acceleration.taup], ['t90', d.acceleration.times[0.9]],
    ['t95', d.acceleration.times[0.95]], ['t99', d.acceleration.times[0.99]], ['t999', d.acceleration.times[0.999]],
    ['hbf', d.times.hbf], ['rho_b', fin.rhoBed]
  ];
  for (const [k, v] of indPairs) T.near(`ind ${k}`, v, ind(k), tol);
  // Magnitudes que dependen de la raíz de SN: el punto fijo (6 iteraciones, er<1e-8)
  // difiere de la raíz exacta en ~6e-12 relativo (Fase 01, §3.3). Tolerancia 1e-10.
  const tolRoot = 1e-10;
  const rootPairs = [['vt_exact', d.terminal.v], ['Re', d.terminal.Re], ['CD', d.terminal.CD], ['FD', F.FD],
    ['vh', d.hindered.vh], ['fh', d.hindered.fh], ['Js', d.hindered.Js], ['Gs', d.hindered.Gs], ['vb', d.times.vb],
    ['tlibre', d.times.tFree], ['th', d.times.tHindered], ['tf', d.times.tf], ['Vb_f', fin.Vb], ['Vc_f', fin.Vc],
    ['msb_f', fin.msB], ['mlb_f', fin.mlB], ['mwet', fin.mWet], ['Rliq_f', fin.Rliq], ['mdot', d.massRate],
    ['dv_pct', d.terminal.deltaVPct]];
  for (const [k, v] of rootPairs) T.near(`ind ${k}`, v, ind(k), tolRoot);
  T.near('ind δh (%)', d.hindered.dh, ind('dh'), 1e-9);

  /* ---------------- 3. Solucionador numérico ---------------- */
  T.group('F02-3 Solucionador de Schiller–Naumann');
  const fp = P.solveTerminalVelocity(nom, { method: 'fixed-point' });
  const bi = P.solveTerminalVelocity(nom, { method: 'bisection' });
  T.check('Punto fijo converge en 6 iteraciones (como el Excel)', fp.iterations === 6, `iter=${fp.iterations}`);
  T.check('Tabla de convergencia con 6 filas y última CONVERGIDO', fp.table.length === 6 && fp.table[5].status === 'CONVERGIDO');
  T.near('Bisección = raíz exacta', bi.v, ind('vt_exact'), 1e-12);
  T.near('Punto fijo vs bisección', fp.v, bi.v, 1e-10);
  T.check('Bisección valida su raíz por residuo (no por número de iteraciones)', bi.residualRel < 1e-12, `res=${bi.residualRel} iter=${bi.iterations}`);
  T.check('Residuo relativo de Arquímedes < 1e-7 (§79)', d.archimedesResidual < CFG.TOLERANCES.archimedesRel, `${d.archimedesResidual}`);
  T.check('Balance terminal |Fef−FD|/Fef < 1e-9', d.forceResidualRel < CFG.TOLERANCES.forceBalanceRel, `${d.forceResidualRel}`);
  T.near('FD por CD (½CDρfApv²) = FD sin división', F.FD_fromCD, F.FD, 1e-13);
  T.check('vt < vt,S', d.terminal.v < d.stokes.vS);
  T.check('Advertencia de Stokes con el texto exigido (ReS = 0.1289 > 0.1)', d.warnings.some((w) => w.text === CFG.MODEL.STOKES_WARNING));
  T.check('Criterio K de McCabe: régimen de Stokes (K = 1.32 < 2.6)', d.mccabe.K < 2.6 && /Stokes/.test(d.mccabe.regime), d.mccabe.regime);
  // Raíces en todo el rango de diámetros y densidades con ambos métodos
  let maxDiff = 0;
  for (let um = 10; um <= 200; um += 5) {
    for (const rp of [1100, 2500, 4000]) {
      const q = P.makeInputs({ dp: um * U.UM_TO_M, rhoP: rp });
      const a = P.solveTerminalVelocity(q, { method: 'fixed-point' });
      const b = P.solveTerminalVelocity(q, { method: 'bisection' });
      maxDiff = Math.max(maxDiff, Math.abs(a.v - b.v) / b.v);
    }
  }
  T.check('Punto fijo y bisección coinciden en todo el rango (dif. rel. < 1e-8)', maxDiff < 1e-8, `max=${maxDiff.toExponential(2)}`);

  /* ---------------- 4. Richardson–Zaki ---------------- */
  T.group('F02-4 Richardson–Zaki (variante del Excel)');
  T.check('n = 4.65 en Re = 0.1999', P.richardsonZakiExponent(0.1999).n === 4.65);
  T.near('n en Re = 0.2 (tramo 2)', P.richardsonZakiExponent(0.2).n, 4.4 * Math.pow(0.2, -0.03), 1e-15);
  T.near('Salto en Re = 0.2: 4.6177 (Fase 01)', P.richardsonZakiExponent(0.2).n, Number(require('./fixtures/referencias_independientes_fase01.json').RZ_saltos['Re=0.2'][1]), 1e-14);
  T.near('Continuidad en Re = 1', P.richardsonZakiExponent(1).n, 4.4, 1e-15);
  T.near('n por debajo de 500', P.richardsonZakiExponent(499.999).n, 4.4 * Math.pow(499.999, -0.1), 1e-15);
  T.check('n = 2.4 en Re = 500', P.richardsonZakiExponent(500).n === 2.4);
  T.check('Clasificación nominal: influencia estimada baja', d.hindered.classification === 'INFLUENCIA ESTIMADA BAJA');
  const d5 = P.computeDesign(P.makeInputs({ alpha0: 0.05 }));
  const d10 = P.computeDesign(P.makeInputs({ alpha0: 0.10 }));
  const sc = require('./fixtures/referencias_independientes_fase01.json').escenarios;
  T.near('Escenario 5 %: vh', d5.hindered.vh, Number(sc['0.05'].vh), 1e-10);
  T.near('Escenario 5 %: tf', d5.times.tf, Number(sc['0.05'].tf), 1e-10);
  T.near('Escenario 10 %: vh', d10.hindered.vh, Number(sc['0.10'].vh), 1e-10);
  T.near('Escenario 10 %: tf', d10.times.tf, Number(sc['0.10'].tf), 1e-10);
  T.check('5 %: clasificación «apreciable», no error', d5.hindered.classification.startsWith('INFLUENCIA APRECIABLE') && d5.canRun);

  /* ---------------- 5. Aceleración inicial ---------------- */
  T.group('F02-5 Período de aceleración (§17)');
  T.check('Rt = t99/tlibre < 1 % ⇒ velocidad constante válida', d.acceleration.constantVelocityValid, `${d.acceleration.RtPct}`);
  T.near('v(t99) = 0.99·vt,S', P.stokesVelocityAtTime(nom, d.acceleration.tTarget), 0.99 * d.stokes.vS, 1e-12);

  /* ---------------- 6. Validaciones y casos límite (§75, §76) ---------------- */
  T.group('F02-6 Validaciones y casos límite');
  const eq = P.computeDesign(P.makeInputs({ rhoP: 997 }), { enforceRanges: false });
  T.check('Δρ = 0: velocidad cero, sin tiempo finito, no ejecutable', eq.terminal.v === 0 && !eq.canRun && eq.times.tf === Infinity &&
    eq.errors.some((e) => e.code === 'SIN_SEDIMENTACION'));
  T.check('Δρ = 0: sin NaN en Arquímedes (residuo null)', eq.archimedesResidual === null && eq.archimedes === 0);
  const fl = P.computeDesign(P.makeInputs({ rhoP: 900 }), { enforceRanges: false });
  T.check('ρp < ρf: flotación, fuera de alcance, sin descenso', !fl.canRun && fl.errors.some((e) => e.code === 'FLOTACION') && fl.terminal === undefined);
  const z = P.computeDesign(P.makeInputs({ alpha0: 0 }), { enforceRanges: false });
  T.check('α₀ = 0: vt disponible, sin inventario ni lecho, no ejecutable', z.terminal.v > 0 && z.geometry.ms0 === 0 && z.times.hbf === 0 && !z.canRun && z.final === undefined);
  const hi = P.computeDesign(P.makeInputs({ alpha0: 0.6 }), { enforceRanges: false });
  T.check('α₀ ≥ αb: corrida bloqueada', !hi.canRun && hi.errors.some((e) => e.code === 'CONCENTRACION_LECHO'));
  for (const bad of [NaN, Infinity, -1, undefined]) {
    const v = P.validateInputs(P.makeInputs({ dp: bad }));
    T.check(`Entrada inválida dp = ${bad} detectada`, !v.valid && !v.canRun);
  }
  T.check('εb = 1 rechazada', !P.validateInputs(P.makeInputs({ epsB: 1 })).valid);
  T.check('ψ ≠ 1 rechazada', !P.validateInputs(P.makeInputs({ psi: 0.8 })).valid);
  T.check('dp fuera de rango (300 µm) rechazado', !P.validateInputs(P.makeInputs({ dp: 300e-6 })).valid);
  T.check('α₀ = 10 % dentro del rango', P.validateInputs(P.makeInputs({ alpha0: 0.10 })).valid);
  const big = P.computeDesign(P.makeInputs({ dp: 5e-3, D: 0.2 }), { enforceRanges: false });
  T.check('Re ≥ 800 (dp = 5 mm): error explícito y corrida bloqueada', !big.canRun && big.errors.some((e) => e.code === 'RE_FUERA_DOMINIO'), `Re=${big.terminal && big.terminal.Re}`);
  const acc = P.computeDesign(P.makeInputs({ dp: 2e-3, H0: 0.01, D: 0.5 }), { enforceRanges: false });
  T.check('Rt ≥ 1 %: aproximación de velocidad constante bloqueada', !acc.canRun && acc.errors.some((e) => e.code === 'ACELERACION'), `Rt=${acc.acceleration && acc.acceleration.RtPct}`);
  const conf = P.validateInputs(P.makeInputs({ dp: 2e-3, D: 0.05 }), { enforceRanges: false });
  T.check('λ > 0.01: advertencia de confinamiento', conf.warnings.some((w) => w.code === 'CONFINAMIENTO'));
  T.check('Modo agua con T ≠ 25 °C: error explícito (sin datos verificados)', !P.validateInputs(P.makeInputs({ T: 40 })).valid);
  const cust = P.computeDesign(P.makeInputs({ fluidMode: 'personalizado', T: 40, rhoF: 1100, mu: 0.002 }));
  T.check('Modo personalizado: T no altera ρf ni μ', cust.inputs.rhoF === 1100 && cust.inputs.mu === 0.002 && cust.canRun);
  const dr = P.applyDensityDifference(nom, 1000);
  T.check('Deslizador Δρ: ρf fija y ρp = ρf + Δρ', dr.rhoP === 1997 && P.calculateGeometry(dr).drho === 1000);
  const free = P.computeDesign(P.makeInputs({ settlingMode: 'libre', alpha0: 0.05 }));
  T.check('Modo libre con δh ≥ 1 %: recomienda el modo obstaculizado', free.recommendHindered === true && free.w === free.terminal.v);
  const free1 = P.computeDesign(P.makeInputs({ settlingMode: 'libre', alpha0: 0.0001 }));
  T.check('Modo libre 0.01 %: w = vt y sin recomendación', free1.w === free1.terminal.v && !free1.recommendHindered && free1.canRun);

  /* ---------------- 7. Unidades (§51) ---------------- */
  T.group('F02-7 Conversión de unidades');
  T.check('Factores exigidos', U.UM_TO_M === 1e-6 && U.MM_TO_M === 1e-3 && U.CM_TO_M === 1e-2 && U.MPAS_TO_PAS === 1e-3 &&
    U.M3_TO_L === 1e3 && U.M3_TO_ML === 1e6 && U.MS_TO_MMS === 1e3 && U.KG_TO_G === 1e3 && U.PCT_TO_FRACTION === 1e-2);
  // Error corregido en Curvas!C318:C324: el volumen de lecho en mL debe usar 1e6 en todas las filas.
  const excelBedmL = { 0.36: null, 0.4: 6.54498469497874 };
  for (const eb of [0.36, 0.38, 0.40, 0.42, 0.45, 0.48, 0.50]) {
    const q = P.computeDesign(P.makeInputs({ epsB: eb }));
    const vmL = q.final.Vb * U.M3_TO_ML;
    T.near(`Volumen de lecho εb=${eb} = Vs0/(1−εb)·1e6`, vmL, q.geometry.Vs0 / (1 - eb) * 1e6, 1e-13);
    if (excelBedmL[eb]) T.near(`Volumen de lecho εb=${eb} = Excel C320`, vmL, excelBedmL[eb], 1e-13);
  }

  /* ---------------- 8. Pruebas físicas (§80) ---------------- */
  T.group('F02-8 Pruebas físicas (§80)');
  // μ y ρf solo se pueden variar libremente en modo personalizado (en modo agua los fija T).
  const mono = (key, vals, f, inc) => {
    const ys = vals.map((x) => f(P.computeDesign(P.makeInputs({ fluidMode: 'personalizado', [key]: x }), { enforceRanges: false })));
    return ys.every((y, i) => i === 0 || (inc ? y > ys[i - 1] : y < ys[i - 1]));
  };
  const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
  T.check('↑dp ⇒ ↑vt (10–200 µm)', mono('dp', lin(10e-6, 200e-6, 40), (q) => q.terminal.v, true));
  T.check('↑ρp ⇒ ↑vt (1100–4000)', mono('rhoP', lin(1100, 4000, 30), (q) => q.terminal.v, true));
  T.check('↑μ ⇒ ↓vt (0.4–5 mPa·s)', mono('mu', lin(0.4e-3, 5e-3, 30), (q) => q.terminal.v, false));
  T.check('↑α₀ ⇒ ↓vh (0.01–10 %)', mono('alpha0', lin(0.0001, 0.10, 40), (q) => q.hindered.vh, false));
  const tiny = P.computeDesign(P.makeInputs({ alpha0: 1e-9 }), { enforceRanges: false });
  T.near('α₀ → 0 ⇒ vh → vt', tiny.hindered.vh, tiny.terminal.v, 1e-8);
  const dsmall = P.computeDesign(P.makeInputs({ rhoP: 997 + 1e-6 }), { enforceRanges: false });
  T.check('Δρ → 0 ⇒ vt → 0', dsmall.terminal.v < 1e-11 && dsmall.terminal.v > 0, `${dsmall.terminal.v}`);
  T.check('↑H₀ ⇒ ↑tf', mono('H0', lin(0.2, 1, 9), (q) => q.times.tf, true));
  const dA = P.computeDesign(P.makeInputs({ D: 0.05 })), dB = P.computeDesign(P.makeInputs({ D: 0.2 }));
  T.check('Cambiar D cambia A e inventario pero no vt', dA.terminal.v === dB.terminal.v && dA.geometry.A < dB.geometry.A && dA.geometry.ms0 < dB.geometry.ms0);
  T.check('↑εb ⇒ ↑volumen de lecho (masa fija)', mono('epsB', lin(0.36, 0.5, 8), (q) => q.final.Vb, true));
  const s1 = P.calculateStateAtTime(d, 50), s2 = P.calculateStateAtTime(d, 100);
  T.near('La interfase desciende con w', (s1.zi - s2.zi) / 50, d.w, 1e-12);
  T.near('El lecho crece con vb', (s2.hb - s1.hb) / 50, d.times.vb, 1e-9);
  let maxRes = { solids: 0, liquid: 0, volume: 0, height: 0, global: 0 }, negatives = false;
  for (let k = 0; k <= 400; k++) {
    const t = d.times.tf * 1.2 * k / 400;
    const b = P.calculateMassBalances(d, P.calculateStateAtTime(d, t));
    for (const r in maxRes) maxRes[r] = Math.max(maxRes[r], b.residuals[r]);
    if ([b.hc, b.hs, b.hb, b.msB, b.msSu, b.mlC, b.mlSu, b.mlB].some((x) => x < 0)) negatives = true;
  }
  const TOL = CFG.TOLERANCES;
  T.check('Masa de sólidos constante', maxRes.solids <= TOL.solids, `${maxRes.solids}`);
  T.check('Masa de líquido constante', maxRes.liquid <= TOL.liquid, `${maxRes.liquid}`);
  T.check('Volumen total constante', maxRes.volume <= TOL.volume, `${maxRes.volume}`);
  T.check('Suma de alturas = H₀', maxRes.height <= TOL.height, `${maxRes.height}`);
  T.check('Balance global', maxRes.global <= TOL.global, `${maxRes.global}`);
  T.check('Sin alturas ni masas negativas', !negatives);
  const pdep = P.calculateParticlePosition(d, 0.25, d.times.tf);
  const pdep2 = P.calculateParticlePosition(d, 0.25, d.times.tf * 2);
  T.check('Partículas depositadas inmóviles', pdep.deposited && pdep.z === pdep2.z && pdep2.velocity === 0);
  const sf = P.calculateStateAtTime(d, d.times.tf);
  T.check('Estado final coherente (hs = 0, F = 1, frontera líquido–lecho, velocidades 0)',
    sf.hs === 0 && sf.F === 1 && sf.status === 'FINALIZADO' && sf.boundary === 'Frontera líquido–lecho' && sf.dziDt === 0 && sf.dhbDt === 0);
  T.nearAbs('hb final = hb,f', sf.hb, d.times.hbf, TOL.finalBed);
  T.nearAbs('zi final = hb,f', sf.zi, d.times.hbf, TOL.height);
  T.near('tf = (H₀ − hb,f)/w (forma equivalente)', d.times.tfAlt, d.times.tf, 1e-14);
  T.near('ṁ = ms0/tf = ρp·αb·A·vb', d.massRateAlt, d.massRate, 1e-12);
  const curve = P.generateSensitivityCurves(nom, 'dp', [50e-6]);
  T.check('Sensibilidad usa las mismas ecuaciones (caso nominal idéntico)', curve[0].tf === d.times.tf && curve[0].vt === d.terminal.v);
  // Contraste con la hoja Curvas (Excel recalculado, Fase 01): dp = 200 µm → vt = 0.0247621397010056 m/s
  // El Excel usa 20 iteraciones fijas (raíz exacta); el motor usa er < 1e-8 entre iterados,
  // que a Re = 5.5 deja ~1.6e-9 de error en la raíz. Con bisección la coincidencia es 1e-12.
  const c200 = P.generateSensitivityCurves(nom, 'dp', [200e-6])[0];
  const c200b = P.generateSensitivityCurves(nom, 'dp', [200e-6], { method: 'bisection' })[0];
  T.near('Sensibilidad 200 µm vs Excel Curvas!I130 (punto fijo, tol 1e-8)', c200.vt, 0.0247621397010056, 1e-8);
  T.near('Sensibilidad 200 µm vs Excel Curvas!I130 (bisección)', c200b.vt, 0.0247621397010056, 1e-12);
  T.near('Sensibilidad 200 µm tf vs Excel Curvas!AU130 (bisección)', c200b.tf, 20.2333692797178, 1e-12);
  // Nota §80: tf no es necesariamente monótono con α₀ (depende también de hb,f): solo se informa.
  const tfs = [0.0001, 0.001, 0.01, 0.05, 0.1].map((a) => P.computeDesign(P.makeInputs({ alpha0: a })).times.tf);
  T.check('tf(α₀) calculado sin suponer monotonía (informativo)', tfs.every(Number.isFinite), tfs.map((x) => x.toFixed(3)).join(', '));
};
