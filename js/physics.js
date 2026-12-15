/*
 * SEDIMENT LAB — SD-101 · physics.js
 * Motor matemático: funciones puras, sin DOM, sin renderizado y sin reloj.
 * Todas las entradas y salidas en SI. Dirección positiva: descendente para el
 * balance de fuerzas; posiciones verticales z medidas desde el fondo.
 *
 * Fase 02. Ecuaciones: prompt §11–17, §20–24, §49–51, §75–77.
 * Fuentes verificadas: McCabe, Smith y Harriott, 7.ª ed. (español), cap. 7:
 *   ec. 7.30 (balance), 7.37 (vt general), 7.40 (Stokes), 7.45 (criterio K),
 *   7.46 y Fig. 7.8 (sedimentación impedida, forma us = ut·εⁿ).
 * Correlaciones adoptadas del Excel sin fuente primaria verificada:
 *   Schiller–Naumann (CD) y la variante por tramos del exponente n.
 *
 * Este es un modelo macroscópico, no CFD/DEM/DNS. El balance transitorio
 * omite la masa añadida y la fuerza de historia.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./config.js'));
  } else {
    root.SD101Physics = factory(root.SD101Config);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (CFG) {
  'use strict';

  const M = CFG.MODEL;
  const PI = Math.PI;

  /* ================================================================== */
  /* Utilidades                                                          */
  /* ================================================================== */
  const isFiniteNumber = (x) => typeof x === 'number' && Number.isFinite(x);

  function msg(code, text, field) {
    return field ? { code, text, field } : { code, text };
  }

  /** Copia de la configuración nominal con los cambios indicados. */
  function makeInputs(overrides) {
    return Object.assign({}, CFG.NOMINAL, overrides || {});
  }

  /* ================================================================== */
  /* Propiedades del fluido (§50)                                        */
  /* ================================================================== */
  /**
   * Modo agua: ρf y μ salen de la tabla verificada para la temperatura T.
   * Modo personalizado: se usan ρf y μ introducidos; T no los modifica.
   */
  function resolveFluidProperties(p) {
    if (p.fluidMode === 'personalizado') {
      return { ok: true, rhoF: p.rhoF, mu: p.mu, source: 'Fluido personalizado (valores introducidos)' };
    }
    const row = CFG.WATER_TABLE.find((r) => r.T === p.T);
    if (!row) {
      return {
        ok: false,
        error: msg('T_SIN_DATOS', `No hay propiedades verificadas del agua para T = ${p.T} °C. ` +
          'Disponible: 25 °C. Use el modo de fluido personalizado.', 'T')
      };
    }
    return { ok: true, rhoF: row.rho, mu: row.mu, source: row.source };
  }

  /** Aplica el entorno del fluido (modo agua) sobre una copia de las entradas. */
  function withFluid(p) {
    const f = resolveFluidProperties(p);
    if (!f.ok) return { p, error: f.error };
    return { p: Object.assign({}, p, { rhoF: f.rhoF, mu: f.mu }), source: f.source };
  }

  /**
   * Deslizador de Δρ (§50): en ambos modos se mantiene fija ρf (agua por T o
   * líquido personalizado) y se actualiza ρp = ρf + Δρ.
   */
  function applyDensityDifference(p, drho) {
    const base = withFluid(p).p;
    return Object.assign({}, p, { rhoP: base.rhoF + drho });
  }

  /* ================================================================== */
  /* Validación de entradas (§75, §76)                                   */
  /* ================================================================== */
  /**
   * Verifica entradas antes de cualquier cálculo. Devuelve errores
   * bloqueantes, advertencias e información, y el caso límite detectado.
   * opts.enforceRanges (por defecto true): exige los rangos documentados (§49).
   */
  function validateInputs(pIn, opts) {
    const o = Object.assign({ enforceRanges: true }, opts || {});
    const errors = [], warnings = [], info = [];
    const fl = withFluid(pIn);
    if (fl.error) errors.push(fl.error);
    const p = fl.p;

    const required = ['rhoF', 'mu', 'rhoP', 'dp', 'psi', 'D', 'H0', 'alpha0', 'epsB', 'g'];
    for (const k of required) {
      if (p[k] === undefined || p[k] === null || p[k] === '') {
        errors.push(msg('INCOMPLETO', `Falta el valor de ${k}.`, k));
      } else if (!isFiniteNumber(p[k])) {
        errors.push(msg('NO_FINITO', `El valor de ${k} no es un número finito (NaN o Infinity).`, k));
      }
    }
    if (errors.length) return { valid: false, canRun: false, errors, warnings, info, caseId: 'ENTRADA_INVALIDA', p };

    const positive = { dp: 'diámetro de partícula', D: 'diámetro interno', H0: 'altura de suspensión',
      rhoF: 'densidad del líquido', rhoP: 'densidad del sólido', mu: 'viscosidad', g: 'gravedad' };
    for (const [k, name] of Object.entries(positive)) {
      if (!(p[k] > 0)) errors.push(msg('NO_POSITIVO', `El ${name} debe ser mayor que cero.`, k));
    }
    if (!(p.epsB > 0 && p.epsB < 1)) errors.push(msg('POROSIDAD', 'La porosidad del lecho debe cumplir 0 < εb < 1.', 'epsB'));
    if (p.psi !== 1) errors.push(msg('ESFERICIDAD', 'El modelo solo admite esferas (ψ = 1).', 'psi'));
    if (p.alpha0 < 0) errors.push(msg('NO_POSITIVO', 'La fracción de sólidos no puede ser negativa.', 'alpha0'));
    if (p.D > 0 && p.dp >= p.D) errors.push(msg('GEOMETRIA', 'El diámetro de partícula debe ser menor que el diámetro del recipiente.', 'dp'));
    if (errors.length) return { valid: false, canRun: false, errors, warnings, info, caseId: 'ENTRADA_INVALIDA', p };

    // Casos límite (§76)
    let caseId = 'NORMAL';
    const drho = p.rhoP - p.rhoF;
    const alphaB = 1 - p.epsB;
    if (drho === 0) {
      caseId = 'SIN_SEDIMENTACION';
      errors.push(msg('SIN_SEDIMENTACION', 'Sin sedimentación gravitacional: ρp = ρf, la velocidad es cero y no existe tiempo final finito.'));
    } else if (drho < 0) {
      caseId = 'FLOTACION';
      errors.push(msg('FLOTACION', 'ρp < ρf: corresponde a flotación o cremado gravitacional, fuera del alcance del modelo.'));
    }
    if (p.alpha0 === 0) {
      if (caseId === 'NORMAL') caseId = 'SIN_SOLIDOS';
      info.push(msg('SIN_SOLIDOS', 'α₀ = 0: solo se consulta la velocidad de una partícula aislada (caso teórico). No hay inventario de sólidos ni lecho.'));
    } else if (p.alpha0 >= alphaB) {
      caseId = 'CONCENTRACION_LECHO';
      errors.push(msg('CONCENTRACION_LECHO', `α₀ ≥ αb (${alphaB.toFixed(2)}): el modelo de tres zonas deja de ser consistente.`, 'alpha0'));
    }

    if (o.enforceRanges) {
      const R = CFG.RANGES;
      const check = (k, val) => {
        const r = R[k];
        if (val < r.min - 1e-15 || val > r.max + 1e-15) {
          errors.push(msg('FUERA_DE_RANGO', `${k} = ${val} está fuera del rango documentado [${r.min}, ${r.max}] (SI).`, k));
        }
      };
      ['dp', 'rhoP', 'mu', 'D', 'H0', 'epsB'].forEach((k) => check(k, p[k]));
      if (p.alpha0 > 0) check('alpha0', p.alpha0);
      if (pIn.fluidMode === 'personalizado') check('rhoF', p.rhoF);
      if (drho > 0) check('drho', drho);
    }

    const lambda = p.dp / p.D;
    if (lambda > M.CONFINEMENT_LIMIT) {
      warnings.push(msg('CONFINAMIENTO', `λ = dp/D = ${lambda.toExponential(3)} supera el criterio preliminar 0.01: los efectos de pared requieren evaluación.`, 'dp'));
    }
    const canRun = errors.length === 0 && caseId === 'NORMAL';
    return { valid: errors.length === 0, canRun, errors, warnings, info, caseId, p };
  }

  /* ================================================================== */
  /* Caracterización geométrica (§11)                                    */
  /* ================================================================== */
  function calculateGeometry(p) {
    const A = PI * p.D * p.D / 4;
    const V0 = A * p.H0;
    const Vs0 = p.alpha0 * V0;
    const Vl0 = (1 - p.alpha0) * V0;
    const ms0 = p.rhoP * Vs0;
    const ml0 = p.rhoF * Vl0;
    return {
      A, V0, Vs0, Vl0, ms0, ml0, m0: ms0 + ml0,
      Cs0: p.rhoP * p.alpha0,
      rhoSus: p.rhoP * p.alpha0 + p.rhoF * (1 - p.alpha0),
      nu: p.mu / p.rhoF,
      HD: p.H0 / p.D,
      lambda: p.dp / p.D,
      S: p.rhoP / p.rhoF,
      drho: p.rhoP - p.rhoF,
      alphaB: 1 - p.epsB,
      epsSusp: 1 - p.alpha0
    };
  }

  function calculateParticleProperties(p) {
    const Vp = PI * p.dp * p.dp * p.dp / 6;
    const Ap = PI * p.dp * p.dp / 4;
    const mp = p.rhoP * Vp;
    const Vs0 = p.alpha0 * PI * p.D * p.D / 4 * p.H0;
    return { Vp, Ap, mp, N0: Vs0 / Vp };
  }

  /* ================================================================== */
  /* Arrastre                                                            */
  /* ================================================================== */
  function reynolds(p, v) { return p.rhoF * v * p.dp / p.mu; }

  /** CD de Schiller–Naumann; null si Re ≤ 0 (no se divide entre cero). */
  function dragCoefficientSN(Re) {
    if (!(Re > 0)) return null;
    return (24 / Re) * (1 + M.SN_K * Math.pow(Re, M.SN_EXP));
  }

  /** Fuerza de arrastre de Schiller–Naumann escrita sin división (válida en v = 0). */
  function dragForceSN(p, v) {
    if (v === 0) return 0;
    const Re = reynolds(p, Math.abs(v));
    // FD = ½·CD·ρf·Ap·v² = 3π·μ·dp·v·(1 + 0.15 Re^0.687)
    return Math.sign(v) * 3 * PI * p.mu * p.dp * Math.abs(v) * (1 + M.SN_K * Math.pow(Re, M.SN_EXP));
  }

  /* ================================================================== */
  /* Balance de fuerzas (§12)                                            */
  /* ================================================================== */
  function calculateForces(p, v) {
    const { Vp, Ap, mp } = calculateParticleProperties(p);
    const Fg = p.rhoP * Vp * p.g;
    const Fb = p.rhoF * Vp * p.g;
    const Fef = Fg - Fb;
    const vel = v || 0;
    const FD = dragForceSN(p, vel);
    const Re = reynolds(p, Math.abs(vel));
    const CD = dragCoefficientSN(Re);
    const Fnet = Fg - Fb - FD;
    return {
      v: vel, Re, CD, Fg, Fb, Fef, FD, Fnet,
      accel: Fnet / mp,
      a0: p.g * (p.rhoP - p.rhoF) / p.rhoP,
      FD_fromCD: CD === null ? 0 : 0.5 * CD * p.rhoF * Ap * vel * vel,
      buoyancyPct: 100 * Fb / Fg,
      effectivePct: 100 * Fef / Fg
    };
  }

  /* ================================================================== */
  /* Stokes (§13)                                                        */
  /* ================================================================== */
  function calculateStokesVelocity(p) {
    const vS = p.g * p.dp * p.dp * (p.rhoP - p.rhoF) / (18 * p.mu);
    const ReS = reynolds(p, vS);
    return {
      vS, ReS,
      CDS: ReS > 0 ? 24 / ReS : null,
      withinCriterion: ReS <= M.STOKES_RE_LIMIT,
      criterion: M.STOKES_RE_LIMIT,
      warning: ReS > M.STOKES_RE_LIMIT ? M.STOKES_WARNING : null
    };
  }

  /* ================================================================== */
  /* Número de Arquímedes y criterio K de McCabe (§15)                   */
  /* ================================================================== */
  function calculateArchimedes(p) {
    return p.g * Math.pow(p.dp, 3) * p.rhoF * (p.rhoP - p.rhoF) / (p.mu * p.mu);
  }

  /** Residuo relativo |1 − CD·Re²/(4Ar/3)|; null si Ar = 0 (sin división). */
  function archimedesResidual(CD, Re, Ar) {
    if (!(Ar > 0) || CD === null) return null;
    return Math.abs(1 - CD * Re * Re / (4 * Ar / 3));
  }

  /** McCabe ec. 7.45: K = dp·[g·ρf·(ρp−ρf)/μ²]^(1/3) = Ar^(1/3). */
  function mccabeCriterion(p) {
    const Ar = calculateArchimedes(p);
    const K = Ar > 0 ? Math.cbrt(Ar) : 0;
    let regime;
    if (K < M.MCCABE_K_STOKES) regime = 'Stokes (K < 2.6)';
    else if (K < M.MCCABE_K_NEWTON_MIN) regime = 'Intermedio (2.6 ≤ K < 68.9)';
    else if (K < M.MCCABE_K_NEWTON_MAX) regime = 'Newton (68.9 ≤ K < 2360)';
    else regime = 'Fuera de los intervalos de McCabe (K ≥ 2360)';
    return { K, regime, source: 'McCabe, Smith y Harriott, 7.ª ed., ec. 7.45, pp. 183–184' };
  }

  /* ================================================================== */
  /* Velocidad terminal: Schiller–Naumann (§14)                          */
  /* ================================================================== */
  /** f(v) = v[1 + 0.15(ρf·v·dp/μ)^0.687] − vt,S */
  function snResidual(p, v, vS) {
    return v * (1 + M.SN_K * Math.pow(reynolds(p, v), M.SN_EXP)) - vS;
  }

  function fixedPointSN(p, vS) {
    const table = [];
    let v = vS;
    for (let k = 1; k <= M.FIXED_POINT_MAX_ITER; k++) {
      const Re = reynolds(p, v);
      const vNew = vS / (1 + M.SN_K * Math.pow(Re, M.SN_EXP));
      const err = Math.abs(vNew - v) / Math.abs(vNew);
      const converged = err < M.FIXED_POINT_TOL;
      table.push({ k, vPrev: v, Re, vNew, err, status: converged ? 'CONVERGIDO' : 'ITERAR' });
      v = vNew;
      if (!isFiniteNumber(v)) break;
      if (converged) return { v, iterations: k, converged: true, table };
    }
    return { v: null, iterations: table.length, converged: false, table };
  }

  function bisectionSN(p, vS) {
    let lo = 0, hi = vS, n = 0;
    // f(0) = −vS < 0 y f(vS) = vS·0.15·Re^0.687 > 0: la raíz positiva está en (0, vS].
    while (n < M.BISECTION_MAX_ITER) {
      const mid = 0.5 * (lo + hi);
      n++;
      if (snResidual(p, mid, vS) > 0) hi = mid; else lo = mid;
      if ((hi - lo) / hi < M.BISECTION_TOL) {
        return { v: 0.5 * (lo + hi), iterations: n, converged: true };
      }
    }
    return { v: null, iterations: n, converged: false };
  }

  /**
   * Resuelve la velocidad terminal de una partícula aislada.
   * opts.method: 'auto' (punto fijo y, si falla, bisección), 'fixed-point' o 'bisection'.
   * Nunca sustituye una solución no convergente por cero.
   */
  function solveTerminalVelocity(p, opts) {
    const method = (opts && opts.method) || 'auto';
    const st = calculateStokesVelocity(p);
    const drho = p.rhoP - p.rhoF;
    if (drho === 0) {
      return { ok: true, v: 0, Re: 0, CD: null, method: 'ninguno (Δρ = 0)', iterations: 0, converged: true,
        table: [], inDomain: false, stokes: st, note: 'Sin sedimentación gravitacional' };
    }
    if (drho < 0) {
      return { ok: false, v: null, error: msg('FLOTACION', 'ρp < ρf: no existe velocidad de sedimentación descendente.'), stokes: st };
    }
    let fp = null, bi = null, sol = null, used = null;
    if (method === 'auto' || method === 'fixed-point') {
      fp = fixedPointSN(p, st.vS);
      if (fp.converged) { sol = fp; used = 'punto fijo'; }
    }
    if (!sol && (method === 'auto' || method === 'bisection')) {
      bi = bisectionSN(p, st.vS);
      if (bi.converged) { sol = bi; used = method === 'auto' ? 'bisección (respaldo)' : 'bisección'; }
    }
    if (!sol) {
      return { ok: false, v: null, error: msg('NO_CONVERGE', 'El método numérico no convergió para la velocidad terminal.'),
        table: fp ? fp.table : [], stokes: st };
    }
    const v = sol.v;
    const Re = reynolds(p, v);
    const CD = dragCoefficientSN(Re);
    const inDomain = Re > 0 && Re < M.SN_RE_MAX;
    const res = {
      ok: inDomain, v, Re, CD, method: used, iterations: sol.iterations, converged: true,
      table: fp ? fp.table : [], inDomain, stokes: st,
      residualRel: Math.abs(snResidual(p, v, st.vS)) / st.vS,
      deltaV: Math.abs(st.vS - v),
      deltaVPct: 100 * (st.vS - v) / st.vS
    };
    if (!inDomain) {
      res.error = msg('RE_FUERA_DOMINIO', `Rep = ${Re.toPrecision(4)} fuera del dominio adoptado de Schiller–Naumann (0 < Re < ${M.SN_RE_MAX}). No se extrapola.`);
    }
    return res;
  }

  /* ================================================================== */
  /* Richardson–Zaki, variante del Excel (§16)                           */
  /* ================================================================== */
  function richardsonZakiExponent(Re) {
    for (let i = 0; i < M.RZ.length; i++) {
      const s = M.RZ[i];
      if (Re >= s.reMin && Re < s.reMax) {
        const n = s.type === 'const' ? s.value : s.a * Math.pow(Re, s.b);
        return { n, segment: i + 1, reMin: s.reMin, reMax: s.reMax };
      }
    }
    return { n: null, segment: null };
  }

  function calculateRichardsonZaki(p, vt, Re) {
    const eps = 1 - p.alpha0;
    const { n, segment } = richardsonZakiExponent(Re);
    const fh = Math.pow(eps, n);
    const vh = vt * fh;
    const dh = 100 * (1 - fh);  // = 100(1 − vh/vt) sin dividir entre vt (vt puede ser 0)
    return {
      eps, n, segment, fh, vh, dh,
      Js: p.alpha0 * vh,
      Gs: p.rhoP * p.alpha0 * vh,
      classification: dh < M.HINDERED_DIDACTIC_LIMIT_PCT ? 'INFLUENCIA ESTIMADA BAJA' : 'INFLUENCIA APRECIABLE DE LA CONCENTRACIÓN',
      label: 'Variante empírica por tramos del Excel, sin corrección de pared'
    };
  }

  /* ================================================================== */
  /* Período inicial de aceleración, aproximación de Stokes (§17)        */
  /* ================================================================== */
  function calculateAccelerationPeriod(p, vt) {
    const taup = p.rhoP * p.dp * p.dp / (18 * p.mu);
    const times = {};
    for (const f of M.ACCEL_FRACTIONS) times[f] = -taup * Math.log(1 - f);
    const tTarget = -taup * Math.log(1 - M.ACCEL_TARGET_FRACTION);
    const tFree = vt > 0 ? p.H0 / vt : Infinity;
    const RtPct = vt > 0 ? 100 * tTarget / tFree : null;
    return {
      taup, times, tTarget, RtPct,
      sMax: vt * tTarget,   // cota de distancia durante la aceleración
      constantVelocityValid: RtPct !== null && RtPct < M.ACCEL_TIME_RATIO_LIMIT_PCT,
      note: 'Respuesta transitoria con arrastre de Stokes; no es la solución exacta con Schiller–Naumann.'
    };
  }

  /** v(t) de Stokes desde el reposo: vt,S·[1 − exp(−t/τp)]. */
  function stokesVelocityAtTime(p, t) {
    const { vS } = calculateStokesVelocity(p);
    const taup = p.rhoP * p.dp * p.dp / (18 * p.mu);
    return vS * (1 - Math.exp(-t / taup));
  }

  /* ================================================================== */
  /* Lecho y tiempos (§19–21)                                            */
  /* ================================================================== */
  function calculateSettlingTimes(p, vt, vh, w) {
    const alphaB = 1 - p.epsB;
    const hbf = p.H0 * p.alpha0 / alphaB;
    const vb = w > 0 ? p.alpha0 * w / (alphaB - p.alpha0) : 0;
    return {
      alphaB, hbf, vb,
      tFree: vt > 0 ? p.H0 / vt : Infinity,
      tHindered: vh > 0 ? p.H0 / vh : Infinity,
      tf: w > 0 ? p.H0 / (w + vb) : Infinity,
      tfAlt: w > 0 ? (p.H0 - hbf) / w : Infinity
    };
  }

  /* ================================================================== */
  /* Diseño completo                                                     */
  /* ================================================================== */
  /**
   * Calcula todos los resultados de diseño para unas entradas. No lee
   * referencias del Excel: todo se recalcula.
   */
  function computeDesign(pIn, opts) {
    const o = opts || {};
    const val = validateInputs(pIn, o);
    const p = val.p;
    const out = { inputs: p, mode: pIn.settlingMode || 'obstaculizado', validation: val,
      errors: val.errors.slice(), warnings: val.warnings.slice(), info: val.info.slice() };
    if (val.caseId === 'ENTRADA_INVALIDA' || val.caseId === 'FLOTACION' ||
        val.errors.some((e) => e.code === 'T_SIN_DATOS')) {
      out.canRun = false;
      return out;
    }
    out.geometry = calculateGeometry(p);
    out.particle = calculateParticleProperties(p);
    out.stokes = calculateStokesVelocity(p);
    if (out.stokes.warning) out.warnings.push(msg('STOKES', out.stokes.warning));
    out.archimedes = calculateArchimedes(p);
    out.mccabe = mccabeCriterion(p);

    const term = solveTerminalVelocity(p, { method: o.method || 'auto' });
    out.terminal = term;
    if (!term.ok && term.error) out.errors.push(term.error);
    if (term.v === null) { out.canRun = false; return out; }

    const vt = term.v;
    out.forcesTerminal = calculateForces(p, vt);
    out.forcesInitial = calculateForces(p, 0);
    out.forceResidualRel = out.forcesTerminal.Fef > 0 ? Math.abs(out.forcesTerminal.Fnet) / out.forcesTerminal.Fef : null;
    out.archimedesResidual = archimedesResidual(term.CD, term.Re, out.archimedes);

    out.hindered = calculateRichardsonZaki(p, vt, term.Re);
    out.acceleration = calculateAccelerationPeriod(p, vt);

    const mode = out.mode;
    const w = mode === 'libre' ? vt : out.hindered.vh;
    out.w = w;
    if (mode === 'libre' && p.alpha0 > 0 && out.hindered.dh >= M.HINDERED_DIDACTIC_LIMIT_PCT) {
      out.recommendHindered = true;
      out.warnings.push(msg('LIBRE_NO_DESPRECIABLE',
        `En modo libre, Richardson–Zaki predice una reducción de ${out.hindered.dh.toFixed(3)} % (≥ 1 %). Se recomienda el modo obstaculizado.`));
    } else {
      out.recommendHindered = false;
    }

    out.times = calculateSettlingTimes(p, vt, out.hindered.vh, w);

    if (vt > 0 && !out.acceleration.constantVelocityValid) {
      out.errors.push(msg('ACELERACION', `t99/tlibre = ${out.acceleration.RtPct.toFixed(3)} % ≥ 1 %: la aproximación de velocidad constante no es adecuada. Corrida simplificada bloqueada.`));
    }

    out.canRun = val.canRun && out.errors.length === 0 && w > 0 && isFiniteNumber(out.times.tf);
    if (p.alpha0 > 0 && w > 0) {
      out.final = calculateMassBalances(out, calculateStateAtTime(out, out.times.tf));
      out.massRate = out.geometry.ms0 / out.times.tf;
      out.massRateAlt = p.rhoP * out.times.alphaB * out.geometry.A * out.times.vb;
    }
    return out;
  }

  /* ================================================================== */
  /* Estado en el tiempo (§22). Función pura de t.                       */
  /* ================================================================== */
  function calculateStateAtTime(design, t) {
    const p = design.inputs;
    const { tf, hbf, vb } = design.times;
    const w = design.w;
    const H0 = p.H0;
    const ts = Math.min(Math.max(t, 0), tf);
    let hc, hb, hs, status, boundary, dzi, dhb;
    if (t >= tf) {
      hc = H0 - hbf; hb = hbf; hs = 0;
      status = 'FINALIZADO'; boundary = 'Frontera líquido–lecho'; dzi = 0; dhb = 0;
    } else {
      hc = Math.min(w * ts, H0 - hbf);
      hb = Math.min(vb * ts, hbf);
      hs = Math.max(0, H0 - hc - hb);
      status = t <= 0 ? 'INICIAL' : 'SEDIMENTANDO';
      boundary = 'Interfase A–B';
      dzi = -w; dhb = vb;
    }
    return {
      t, tStar: ts, F: t >= tf ? 1 : ts / tf,
      hc, hb, hs, zi: H0 - hc, zb: hb,
      dziDt: dzi, dhbDt: dhb, status, boundary
    };
  }

  /* ================================================================== */
  /* Balances de materia y residuos (§23, §24)                           */
  /* ================================================================== */
  function calculateMassBalances(design, state) {
    const p = design.inputs;
    const G = design.geometry;
    const alphaB = design.times.alphaB;
    const A = G.A;
    const Vc = A * state.hc, Vsu = A * state.hs, Vb = A * state.hb;
    const msSu = p.rhoP * p.alpha0 * Vsu;
    const msB = p.rhoP * alphaB * Vb;
    const mlC = p.rhoF * Vc;
    const mlSu = p.rhoF * (1 - p.alpha0) * Vsu;
    const mlB = p.rhoF * p.epsB * Vb;
    const running = state.status !== 'FINALIZADO';
    return Object.assign({}, state, {
      Vc, Vsu, Vb, msSu, msB, mlC, mlSu, mlB,
      mWet: msB + mlB,
      rhoBed: p.rhoP * alphaB + p.rhoF * p.epsB,
      // Convención: concentración null (no aplicable) cuando la zona no existe.
      CsSusp: state.hs > 0 ? p.rhoP * p.alpha0 : null,
      CsBed: state.hb > 0 ? p.rhoP * alphaB : null,
      Rliq: 100 * mlC / G.ml0,
      Psed: G.ms0 > 0 ? 100 * msB / G.ms0 : null,
      msB_expected: G.ms0 * state.F,
      msSu_expected: G.ms0 * (1 - state.F),
      mdot: running ? G.ms0 / design.times.tf : 0,
      residuals: {
        solids: Math.abs(msB + msSu - G.ms0),
        liquid: Math.abs(mlC + mlSu + mlB - G.ml0),
        volume: Math.abs(Vc + Vsu + Vb - G.V0),
        height: Math.abs(state.hc + state.hs + state.hb - p.H0),
        global: Math.abs(msB + msSu + mlC + mlSu + mlB - G.m0)
      }
    });
  }

  /**
   * Posición de una partícula (centro) que parte de z0 (desde el fondo).
   * Desciende con w hasta que la alcanza la frontera ascendente del lecho;
   * después queda inmóvil.
   */
  function calculateParticlePosition(design, z0, t) {
    const w = design.w, vb = design.times.vb;
    const tDep = z0 / (w + vb);
    const zDep = vb * tDep;
    const tt = Math.max(t, 0);
    const deposited = tt >= tDep;
    return { z: deposited ? zDep : z0 - w * tt, deposited, tDep, zDep, velocity: deposited ? 0 : -w };
  }

  /* ================================================================== */
  /* Sensibilidad (§60): mismas ecuaciones que el modelo principal       */
  /* ================================================================== */
  function generateSensitivityCurves(base, key, values, opts) {
    return values.map((x) => {
      const p = Object.assign({}, base, { [key]: x });
      const d = computeDesign(p, Object.assign({ enforceRanges: false }, opts || {}));
      return {
        value: x, canRun: d.canRun,
        vS: d.stokes ? d.stokes.vS : null,
        vt: d.terminal ? d.terminal.v : null,
        Re: d.terminal ? d.terminal.Re : null,
        n: d.hindered ? d.hindered.n : null,
        vh: d.hindered ? d.hindered.vh : null,
        w: d.w === undefined ? null : d.w,
        tf: d.times ? d.times.tf : null,
        hbf: d.times ? d.times.hbf : null,
        errors: d.errors
      };
    });
  }

  return Object.freeze({
    makeInputs, resolveFluidProperties, applyDensityDifference, validateInputs,
    calculateGeometry, calculateParticleProperties, reynolds,
    dragCoefficientSN, dragForceSN, calculateForces,
    calculateStokesVelocity, calculateArchimedes, archimedesResidual, mccabeCriterion,
    snResidual, solveTerminalVelocity, richardsonZakiExponent, calculateRichardsonZaki,
    calculateAccelerationPeriod, stokesVelocityAtTime, calculateSettlingTimes,
    computeDesign, calculateStateAtTime, calculateMassBalances, calculateParticlePosition,
    generateSensitivityCurves
  });
});
