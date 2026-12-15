/*
 * SEDIMENT LAB — SD-101 · config.js
 * Configuración nominal, constantes del modelo, rangos, conversiones,
 * referencias de prueba y tolerancias. Todas las magnitudes en SI.
 *
 * Fase 02 (motor matemático). Fuente de los datos: Sedimentador_SD101_corregido.xlsx
 * (hoja «Datos de entrada»), auditado en la Fase 01.
 *
 * Tipos de dato:
 *   ORIGINAL   = dato del Excel corregido
 *   HIPOTESIS  = suposición del modelo (no es una medición)
 *   ADOPTADO   = criterio numérico o didáctico adoptado por el Excel
 *   PROPUESTO  = rango didáctico propuesto en el prompt (§49) o en esta fase
 *
 * Este archivo NO contiene resultados del modelo. Los valores de REFERENCE
 * solo se usan en las pruebas; el motor nunca los lee.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SD101Config = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* 1. Configuración nominal (§10). Datos de entrada del Excel.          */
  /* ------------------------------------------------------------------ */
  const NOMINAL = Object.freeze({
    T: 25,              // °C        ORIGINAL (Datos!C4). Fija por decisión del usuario (2026-12-15)
    fluid: 'agua',      //           ORIGINAL
    solid: 'vidrio',    //           ORIGINAL
    rhoF: 997,          // kg/m³     ORIGINAL (Datos!C5)
    mu: 0.00089,        // Pa·s      ORIGINAL (Datos!C6)
    rhoP: 2500,         // kg/m³     ORIGINAL (Datos!C7)
    dp: 50e-6,          // m         ORIGINAL (Datos!C8 = 50 µm; C9 = C8·1e-6)
    psi: 1,             // —         HIPOTESIS (esfericidad unitaria)
    D: 0.10,            // m         ORIGINAL (Datos!C11), diámetro interno
    H0: 0.50,           // m         ORIGINAL (Datos!C12), altura inicial de suspensión
    alpha0: 0.001,      // —         ORIGINAL (Datos!C13), fracción volumétrica inicial de sólidos
    epsB: 0.40,         // —         HIPOTESIS (Datos!C18), porosidad del lecho
    g: 9.81,            // m/s²      ORIGINAL (Datos!C14)
    Nt: 100,            // —         ADOPTADO (Datos!C22), intervalos temporales
    tAdd: 0,            // s         ADOPTADO (Datos!C23), tiempo adicional de observación
    fluidMode: 'agua',  //           'agua' | 'personalizado' (§50)
    settlingMode: 'obstaculizado' // 'libre' | 'obstaculizado' (§19)
  });

  /* ------------------------------------------------------------------ */
  /* 2. Constantes de modelos y criterios numéricos                     */
  /* ------------------------------------------------------------------ */
  const MODEL = Object.freeze({
    // Schiller–Naumann (VT!C24:C27). Correlación adoptada por el Excel.
    SN_K: 0.15,                // ADOPTADO
    SN_EXP: 0.687,             // ADOPTADO
    SN_RE_MAX: 800,            // ADOPTADO, dominio conservador 0 < Re < 800
    FIXED_POINT_TOL: 1e-8,     // ADOPTADO (VT!C26), error relativo entre iterados
    FIXED_POINT_MAX_ITER: 100, // ADOPTADO (VT!C28)
    BISECTION_TOL: 1e-13,      // PROPUESTO (respaldo; tolerancia relativa del intervalo)
    BISECTION_MAX_ITER: 200,   // PROPUESTO
    // Stokes (VT!C19). Criterio conservador del Excel, no frontera universal.
    STOKES_RE_LIMIT: 0.1,      // ADOPTADO
    // McCabe 7.ª ed., ec. 7.45 (p. 183): K < 2.6 ⇒ intervalo de la ley de Stokes.
    MCCABE_K_STOKES: 2.6,
    MCCABE_K_NEWTON_MIN: 68.9, // McCabe p. 184: ley de Newton si 68.9 < K < 2360; entre 2.6 y 68.9, ec. 7.37 con CD de la Fig. 7.7
    MCCABE_K_NEWTON_MAX: 2360,
    // Richardson–Zaki: variante por tramos del Excel (VT!J36), sin corrección de pared.
    // Fuente original NO verificada (ver informe Fase 01, D-13/D-14).
    RZ: Object.freeze([
      Object.freeze({ reMin: 0,   reMax: 0.2,      type: 'const', value: 4.65 }),
      Object.freeze({ reMin: 0.2, reMax: 1,        type: 'power', a: 4.4, b: -0.03 }),
      Object.freeze({ reMin: 1,   reMax: 500,      type: 'power', a: 4.4, b: -0.1 }),
      Object.freeze({ reMin: 500, reMax: Infinity, type: 'const', value: 2.4 })
    ]),
    HINDERED_DIDACTIC_LIMIT_PCT: 1,   // ADOPTADO (MD!J15): δh < 1 % ⇒ influencia baja (no es límite de validez)
    CONFINEMENT_LIMIT: 0.01,          // ADOPTADO (MD!J7): λ = dp/D ≤ 0.01, criterio preliminar
    ACCEL_TIME_RATIO_LIMIT_PCT: 1,    // ADOPTADO (TS!J6): t99/tlibre < 1 %
    ACCEL_TARGET_FRACTION: 0.99,      // ADOPTADO (TS!C32)
    ACCEL_FRACTIONS: Object.freeze([0.90, 0.95, 0.99, 0.999]), // §17
    STOKES_WARNING: 'Stokes requiere evaluación; se utiliza Schiller–Naumann como modelo de arrastre corregido'
  });

  /* ------------------------------------------------------------------ */
  /* 3. Rangos de exploración (§49). Escenarios didácticos PROPUESTOS.   */
  /*    Valores internos en SI; 'display' indica la unidad del control.  */
  /* ------------------------------------------------------------------ */
  const RANGES = Object.freeze({
    dp:     Object.freeze({ min: 10e-6,  nominal: 50e-6,   max: 200e-6, display: 'µm',    source: '§49' }),
    rhoP:   Object.freeze({ min: 1100,   nominal: 2500,    max: 4000,   display: 'kg/m³', source: '§49' }),
    mu:     Object.freeze({ min: 0.4e-3, nominal: 0.89e-3, max: 5e-3,   display: 'mPa·s', source: '§49' }),
    alpha0: Object.freeze({ min: 0.0001, nominal: 0.001,   max: 0.10,   display: '%',     source: '§49' }),
    D:      Object.freeze({ min: 0.05,   nominal: 0.10,    max: 0.20,   display: 'm',     source: '§49' }),
    H0:     Object.freeze({ min: 0.20,   nominal: 0.50,    max: 1.00,   display: 'm',     source: '§49' }),
    epsB:   Object.freeze({ min: 0.36,   nominal: 0.40,    max: 0.50,   display: '—',     source: '§49' }),
    T:      Object.freeze({ min: 25,     nominal: 25,      max: 25,     display: '°C',
                            source: '§49 restringido a 25 °C por decisión del usuario (2026-12-15)' }),
    // PROPUESTO en esta fase (§49 pide documentarlos):
    // ρf personalizado: desde líquidos orgánicos ligeros hasta salmueras densas.
    rhoF:   Object.freeze({ min: 700,    nominal: 997,     max: 1500,   display: 'kg/m³', source: 'PROPUESTO Fase 02' }),
    // Δρ: en modo agua, ρf = 997 y ρp ∈ [1100, 4000] ⇒ Δρ ∈ [103, 3003]; se redondea a [100, 3000].
    drho:   Object.freeze({ min: 100,    nominal: 1503,    max: 3000,   display: 'kg/m³', source: 'PROPUESTO Fase 02' })
  });

  /* ------------------------------------------------------------------ */
  /* 4. Propiedades del agua (§50, modo agua)                            */
  /*    Solo 25 °C, por decisión del usuario. Valores redondeados del    */
  /*    Excel. Contraste (Fase 02, paquete Python «iapws», IAPWS-95 y    */
  /*    viscosidad IAPWS 2008, 0.101325 MPa): ρ = 997.048 kg/m³ y        */
  /*    μ = 8.900225e-4 Pa·s; diferencias con el Excel: −4.8e-5 y −2.5e-5 */
  /*    relativas.                                                       */
  /* ------------------------------------------------------------------ */
  const WATER_TABLE = Object.freeze([
    Object.freeze({ T: 25, rho: 997, mu: 0.00089, source: 'Excel corregido (Datos!C5:C6), redondeado' })
  ]);

  /* ------------------------------------------------------------------ */
  /* 5. Conversión de unidades (§51). Cada conversión en un solo lugar.  */
  /* ------------------------------------------------------------------ */
  const UNITS = Object.freeze({
    UM_TO_M: 1e-6,
    MM_TO_M: 1e-3,
    CM_TO_M: 1e-2,
    MPAS_TO_PAS: 1e-3,
    M3_TO_L: 1e3,
    M3_TO_ML: 1e6,
    MS_TO_MMS: 1e3,
    KG_TO_G: 1e3,
    PCT_TO_FRACTION: 1e-2,
    S_TO_MIN: 1 / 60
  });

  /* ------------------------------------------------------------------ */
  /* 6. Tolerancias de validación (§79, hoja «Validación del simulador») */
  /* ------------------------------------------------------------------ */
  const TOLERANCES = Object.freeze({
    solids: 1e-10,          // kg
    liquid: 1e-8,           // kg
    volume: 1e-10,          // m³
    global: 1e-8,           // kg
    height: 1e-10,          // m
    finalFraction: 1e-10,   // —
    finalSuspension: 1e-10, // m
    finalBed: 1e-10,        // m
    finalTime: 1e-6,        // s
    archimedesRel: 1e-7,    // —
    sensDiameterTime: 1e-7, // s
    sensBedHeight_mm: 1e-8, // mm
    sensBedVolume_mL: 1e-8, // mL
    // Adicional adoptada en la Fase 02 (no está en el Excel):
    forceBalanceRel: 1e-9   // residuo relativo |Fef − FD|/Fef en el equilibrio terminal
  });

  /* ------------------------------------------------------------------ */
  /* 7. Referencias de validación (§77). SOLO PARA PRUEBAS.               */
  /*    Se guardan como texto para conservar las cifras publicadas.      */
  /* ------------------------------------------------------------------ */
  const REFERENCE = Object.freeze({
    note: 'Valores del prompt §77 (redondeados). No usar como constantes del motor.',
    values: Object.freeze({
      A: '0.007853981634',        V0: '0.003926990817',       V0_L: '3.926990817',
      Vs0_mL: '3.926990817',      ms0_g: '9.817477042',       ml0_kg: '3.911294635',
      m0_kg: '3.921112112',       N0: '60000000',             drho: '1503',
      Fg: '1.6051575e-9',         Fb: '6.4013681e-10',        Fef: '9.6502069e-10',
      FD: '9.6502069e-10',        a0: '5.897772',             vS_mms: '2.300941011',
      ReS: '0.128878550',         vt_mms: '2.221343928',      Re: '0.124420219',
      CD: '199.806660',           iterations: '6',            Ar: '2.319813898',
      n: '4.65',                  vh_mms: '2.211033513',      dh_pct: '0.464152124',
      vb: '0.000003691208',       tlibre: '225.088962',       th: '226.138590',
      tf: '225.761692',           tf_min: '3.762695',         hbf_mm: '0.833333333',
      Vbf_mL: '6.544984695',      Vcf_L: '3.920445832',       msb_g: '9.817477042',
      mlb_g: '2.610139896',       mwet_g: '12.427616939',     Rliq_pct: '99.9332666',
      Psed_pct: '100',            mdot_gs: '0.043486018',
      taup_ms: '0.390137',        t99_ms: '1.79665'
    })
  });

  return Object.freeze({ NOMINAL, MODEL, RANGES, WATER_TABLE, UNITS, TOLERANCES, REFERENCE, VERSION: '1.0.0-rc1' });
});
