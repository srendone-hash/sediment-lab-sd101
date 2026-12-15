/*
 * SEDIMENT LAB — SD-101 · scene.js
 * Fase 04: modelo 3D procedural del SD-101 (A-Frame 1.3.0 + su Three.js).
 * La escena solo LEE el estado físico (simulation.snapshot()); nunca calcula
 * ecuaciones propias ni tiene reloj. Escala: 1 unidad = 1 m (escala física);
 * la escala gráfica se aplica al grupo raíz y no altera ningún cálculo.
 *
 * Dimensiones exclusivamente visuales (hipótesis gráficas, no verificadas
 * mecánicamente): espesor de pared 3 mm, altura libre 12 % de H0, base de
 * soporte, borde superior.
 */
(function () {
  'use strict';
  if (typeof AFRAME === 'undefined') return;
  const THREE = AFRAME.THREE;
  const SIM = window.SD101Simulation;

  const COLORS = {
    cyan: 0x83D4E5, solid: 0xD5AF78, amber: 0xF2A33A, text: '#EAF5FA',
    glass: 0xBFE6F2, steel: 0x8C99A6, clarified: 0x9FD8EA, suspension: 0xC9A774, bed: 0xB98A4E,
    tracer: [0xFF6B6B, 0xFFD166, 0x7BE495, 0x6FA8FF, 0xE07BFF]
  };
  const VISUAL = Object.freeze({
    wall: 0.003,            // m, espesor visual de pared (hipótesis gráfica)
    freeboardFrac: 0.12,    // altura libre visual = 12 % de H0 (hipótesis gráfica)
    particleRadius: 0.0011, // m, radio gráfico de las representativas (ampliadas)
    tracerRadius: 0.0022    // m, radio gráfico de las trazadoras
  });
  const QUALITY = Object.freeze({ bajo: 600, medio: 1500, alto: 3000 });

  /* ---------------- Etiquetas de texto (sprites con canvas) ---------------- */
  function makeLabel(text, opts) {
    const o = Object.assign({ color: COLORS.text, bg: 'rgba(14,29,43,0.78)', border: null, size: 0.018, font: 34 }, opts || {});
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 50;
    sprite.layers.set(1); // capa 1: solo la cámara principal (la cámara científica usa la capa 0)
    sprite.userData.label = { canvas, ctx, tex, o, text: null };
    setLabel(sprite, text);
    return sprite;
  }
  function setLabel(sprite, text) {
    const L = sprite.userData.label;
    if (L.text === text) return;
    L.text = text;
    const { ctx, canvas, o } = L;
    if (L.text !== null) { L.tex.dispose(); }
    const lines = String(text).split('\n');
    ctx.font = `600 ${o.font}px "IBM Plex Sans", "Segoe UI", Roboto, sans-serif`;
    const w = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + 24;
    const h = Math.ceil(o.font * 1.25 * lines.length) + 14;
    canvas.width = w; canvas.height = h;
    ctx.font = `600 ${o.font}px "IBM Plex Sans", "Segoe UI", Roboto, sans-serif`;
    ctx.fillStyle = o.bg; ctx.fillRect(0, 0, w, h);
    if (o.border) { ctx.strokeStyle = o.border; ctx.lineWidth = 4; ctx.strokeRect(2, 2, w - 4, h - 4); }
    ctx.fillStyle = o.color; ctx.textBaseline = 'top';
    lines.forEach((l, i) => ctx.fillText(l, 12, 7 + i * o.font * 1.25));
    L.tex.needsUpdate = true;
    const sy = o.size * lines.length * 1.35; // altura proporcional al número de líneas
    sprite.scale.set(sy * w / h, sy, 1);
  }

  /* ---------------- Utilidades geométricas ---------------- */
  function disposeTree(obj) {
    obj.traverse((c) => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) {
        const ms = Array.isArray(c.material) ? c.material : [c.material];
        ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
  }
  function arrow(dir, len, color, headLen) {
    const a = new THREE.ArrowHelper(dir.clone().normalize(), new THREE.Vector3(), len, color, headLen || len * 0.25, (headLen || len * 0.25) * 0.6);
    a.line.material.depthTest = false; a.cone.material.depthTest = false;
    a.renderOrder = 40;
    return a;
  }

  /* ================================================================== */
  /* Componente principal: sd101-model                                   */
  /* ================================================================== */
  AFRAME.registerComponent('sd101-model', {
    schema: {
      quality: { default: 'medio' },
      mode: { default: 'interior' },   // exterior | interior | corte
      ar: { default: false }
    },
    init() {
      this.sim = null;
      this.layers = {
        particles: true, tracers: true, interface: true, bed: true, zoneLabels: true,
        dims: true, ticks: true, vectors: true, forces: false, grid: true, magnifier: true
      };
      this.clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
      this.root = new THREE.Group();
      this.el.setObject3D('sd101', this.root);
      this.builtFor = null;
      this.labelTimer = 0;
      this.tmpM = new THREE.Matrix4();
      this.tmpV = new THREE.Vector3();
      this.hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    },
    attach(sim) { this.sim = sim; this.builtFor = null; },
    setLayer(name, on) { this.layers[name] = !!on; this.applyLayers(); },
    update(old) {
      if (old && old.quality !== this.data.quality) this.builtFor = null;
      this.applyMode();
    },
    remove() { disposeTree(this.root); this.el.removeObject3D('sd101'); },

    /* ---------- Construcción (se repite si cambian D, H0 o la calidad) ---------- */
    build(design) {
      disposeTree(this.root);
      while (this.root.children.length) this.root.remove(this.root.children[0]);
      const p = design.inputs;
      const R = p.D / 2, H0 = p.H0, wall = VISUAL.wall, Hs = H0 * (1 + VISUAL.freeboardFrac);
      const clip = [this.clipPlane];
      this.dims = { R, H0, Hs, wall };
      const g = {};

      // Vidrio: pared interior + exterior (transparente) y borde superior
      g.glassMat = new THREE.MeshPhysicalMaterial({ color: COLORS.glass, metalness: 0, roughness: 0.08, transmission: 0,
        transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, clippingPlanes: clip, clipShadows: true });
      const outer = new THREE.Mesh(new THREE.CylinderGeometry(R + wall, R + wall, Hs, 64, 1, true), g.glassMat);
      outer.position.y = Hs / 2; outer.renderOrder = 30;
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(R, R, Hs, 64, 1, true), g.glassMat);
      inner.position.y = Hs / 2; inner.renderOrder = 31;
      const rim = new THREE.Mesh(new THREE.RingGeometry(R, R + wall, 64), new THREE.MeshStandardMaterial({ color: 0xDDF3FA, side: THREE.DoubleSide, clippingPlanes: clip }));
      rim.rotation.x = -Math.PI / 2; rim.position.y = Hs;
      const edgeMat = new THREE.LineBasicMaterial({ color: 0xBFE6F2, transparent: true, opacity: 0.55, clippingPlanes: clip });
      const edges = new THREE.Group();
      for (const y of [0, Hs]) {
        const c = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(
          Array.from({ length: 96 }, (_, i) => new THREE.Vector3((R + wall) * Math.cos(i / 96 * 2 * Math.PI), y, (R + wall) * Math.sin(i / 96 * 2 * Math.PI)))), edgeMat);
        edges.add(c);
      }
      g.glass = new THREE.Group(); g.glass.add(outer, inner, rim, edges);

      // Fondo plano y base de soporte de acero (dimensiones visuales)
      const steel = new THREE.MeshStandardMaterial({ color: COLORS.steel, metalness: 0.75, roughness: 0.35 });
      const bottom = new THREE.Mesh(new THREE.CylinderGeometry(R + wall, R + wall, 0.006, 64), new THREE.MeshStandardMaterial({ color: 0xA9C7D2, transparent: true, opacity: 0.5 }));
      bottom.position.y = -0.003;
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.45, R * 1.55, 0.02, 64), steel);
      plinth.position.y = -0.016;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(R * 4.2, 0.012, R * 4.2), steel);
      plate.position.y = -0.032;
      const nameplate = makeLabel('SD-101', { size: 0.016, font: 40, bg: 'rgba(32,55,72,0.95)', border: '#83D4E5' });
      nameplate.position.set(0, -0.016, R * 1.6);
      g.base = new THREE.Group(); g.base.add(bottom, plinth, plate, nameplate);

      // Zonas (volúmenes) — alturas reescaladas cada fotograma
      const unitCyl = (r) => new THREE.CylinderGeometry(r, r, 1, 64, 1, false).translate(0, 0.5, 0);
      g.clarified = new THREE.Mesh(unitCyl(R * 0.998), new THREE.MeshStandardMaterial({ color: COLORS.clarified, transparent: true,
        opacity: 0.10, depthWrite: false, clippingPlanes: clip }));
      g.clarified.renderOrder = 20;
      g.suspension = new THREE.Mesh(unitCyl(R * 0.997), new THREE.MeshStandardMaterial({ color: COLORS.suspension, transparent: true,
        opacity: 0.22, depthWrite: false, clippingPlanes: clip }));
      g.suspension.renderOrder = 19;
      g.bed = new THREE.Mesh(unitCyl(R * 0.999), new THREE.MeshStandardMaterial({ color: COLORS.bed, roughness: 0.9, clippingPlanes: clip }));
      g.bed.renderOrder = 2;
      // Superficie libre (constante en H0)
      g.surface = new THREE.Mesh(new THREE.CircleGeometry(R * 0.999, 64), new THREE.MeshStandardMaterial({ color: 0xCFEFF8,
        transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, clippingPlanes: clip }));
      g.surface.rotation.x = -Math.PI / 2; g.surface.position.y = H0; g.surface.renderOrder = 21;
      g.surfaceLabel = makeLabel('Superficie libre · H₀ = ' + (H0 * 100).toFixed(1) + ' cm', { size: 0.012, color: '#CFEFF8' });

      // Interfase A–B (cian) y frontera del lecho (ámbar)
      g.ifaceRing = new THREE.Mesh(new THREE.TorusGeometry(R * 1.002, 0.0011, 8, 96), new THREE.MeshBasicMaterial({ color: COLORS.cyan }));
      g.ifaceRing.rotation.x = Math.PI / 2;
      g.ifaceDisk = new THREE.Mesh(new THREE.CircleGeometry(R * 0.995, 64), new THREE.MeshBasicMaterial({ color: COLORS.cyan,
        transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, clippingPlanes: clip }));
      g.ifaceDisk.rotation.x = -Math.PI / 2; g.ifaceDisk.renderOrder = 22;
      g.iface = new THREE.Group(); g.iface.add(g.ifaceRing, g.ifaceDisk);
      g.ifaceLabel = makeLabel('Interfase A–B', { color: '#83D4E5', border: '#83D4E5', size: 0.016 });
      g.ifaceArrow = arrow(new THREE.Vector3(0, -1, 0), 0.03, COLORS.cyan);
      g.bedRing = new THREE.Mesh(new THREE.TorusGeometry(R * 1.004, 0.0011, 8, 96), new THREE.MeshBasicMaterial({ color: COLORS.amber }));
      g.bedRing.rotation.x = Math.PI / 2;
      g.bedLabel = makeLabel('Frontera del lecho', { color: '#F2A33A', border: '#F2A33A', size: 0.014 });

      // Regla graduada (cada 1 cm; etiqueta cada 5 cm)
      g.ticks = new THREE.Group();
      const tickMat = new THREE.LineBasicMaterial({ color: 0xEAF5FA, transparent: true, opacity: 0.85 });
      const pts = [];
      const xr = R + wall + 0.001;
      const nCm = Math.floor(Hs * 100 + 1e-9);
      for (let i = 0; i <= nCm; i++) {
        const y = i / 100, L = i % 5 === 0 ? 0.012 : 0.006;
        pts.push(new THREE.Vector3(xr, y, 0), new THREE.Vector3(xr + L, y, 0));
        if (i % 5 === 0) {
          const lb = makeLabel(String(i), { size: 0.009, bg: 'rgba(0,0,0,0)', font: 30 });
          lb.position.set(xr + 0.022, y, 0);
          g.ticks.add(lb);
        }
      }
      g.ticks.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), tickMat));
      const unitLb = makeLabel('cm', { size: 0.009, bg: 'rgba(0,0,0,0)', font: 30 });
      unitLb.position.set(xr + 0.022, Hs + 0.015, 0); g.ticks.add(unitLb);

      // Cotas de D y H0
      g.dims = new THREE.Group();
      const dimMat = new THREE.LineBasicMaterial({ color: 0x83D4E5 });
      const xL = -(R + wall + 0.02);
      g.dims.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(xL, 0, 0), new THREE.Vector3(xL, H0, 0),
        new THREE.Vector3(xL - 0.005, 0, 0), new THREE.Vector3(xL + 0.005, 0, 0),
        new THREE.Vector3(xL - 0.005, H0, 0), new THREE.Vector3(xL + 0.005, H0, 0),
        new THREE.Vector3(-R, Hs + 0.02, 0), new THREE.Vector3(R, Hs + 0.02, 0),
        new THREE.Vector3(-R, Hs + 0.014, 0), new THREE.Vector3(-R, Hs + 0.026, 0),
        new THREE.Vector3(R, Hs + 0.014, 0), new THREE.Vector3(R, Hs + 0.026, 0)]), dimMat));
      const lH = makeLabel(`H₀ = ${(H0 * 1000).toFixed(0)} mm`, { size: 0.012, color: '#83D4E5' });
      lH.position.set(xL - 0.035, H0 / 2, 0);
      const lD = makeLabel(`D = ${(p.D * 1000).toFixed(0)} mm`, { size: 0.012, color: '#83D4E5' });
      lD.position.set(0, Hs + 0.035, 0);
      const lV = makeLabel('Dimensiones estructurales: solo visuales', { size: 0.008, color: '#9FB3C2', bg: 'rgba(0,0,0,0)' });
      lV.position.set(0, -0.05, R * 1.6);
      g.dims.add(lH, lD, lV);

      // Etiquetas de zonas
      g.zoneA = makeLabel('A · Líquido clarificado', { size: 0.011, color: '#BDE9F5' });
      g.zoneB = makeLabel('B · Suspensión uniforme', { size: 0.011, color: '#E8CFA2' });
      g.zoneD = makeLabel('D · Lecho sedimentado', { size: 0.011, color: '#F2C78A' });

      // Vectores de dirección: gravedad
      g.vectors = new THREE.Group();
      const ga = arrow(new THREE.Vector3(0, -1, 0), 0.06, 0xFF6B6B);
      ga.position.set(R + 0.07, H0 * 0.85, 0);
      const gl = makeLabel('g', { size: 0.012, color: '#FF8A8A', bg: 'rgba(0,0,0,0)' });
      gl.position.set(R + 0.085, H0 * 0.85 - 0.03, 0);
      g.vectors.add(ga, gl);

      // Cuadrícula espacial (5 cm)
      g.grid = new THREE.GridHelper(0.6, 12, 0x2E4D63, 0x1D3647);
      g.grid.position.y = -0.0385;

      // Partículas representativas (InstancedMesh) y trazadoras
      const n = QUALITY[this.data.quality] || QUALITY.medio;
      this.parts = SIM.generateParticles(design, n, 101, VISUAL.particleRadius * 1.2);
      this.heights = new Float64Array(n);
      g.particles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(VISUAL.particleRadius, 1),
        new THREE.MeshStandardMaterial({ color: COLORS.solid, roughness: 0.55 }), n);
      g.particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      g.particles.frustumCulled = false;
      g.tracers = new THREE.Group();
      g.tracerMeshes = SIM.TRACERS.map((tr, i) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(VISUAL.tracerRadius, 16, 12),
          new THREE.MeshStandardMaterial({ color: COLORS.tracer[i], emissive: COLORS.tracer[i], emissiveIntensity: 0.35 }));
        m.position.x = (i - 2) * R * 0.34; m.userData.tracer = tr.id;
        const lb = makeLabel(tr.id, { size: 0.0095, color: '#' + COLORS.tracer[i].toString(16).padStart(6, '0'), bg: 'rgba(14,29,43,0.6)' });
        lb.position.set(0.008, 0.006, 0); lb.layers.enable(0); m.add(lb); // P1–P5 también visibles en la cámara científica
        g.tracers.add(m);
        return m;
      });

      // Balance de fuerzas (vectores ilustrativos sobre P3; escala común documentada)
      g.forces = new THREE.Group();

      this.root.add(g.glass, g.base, g.clarified, g.suspension, g.bed, g.surface, g.surfaceLabel, g.iface, g.ifaceLabel, g.ifaceArrow,
        g.bedRing, g.bedLabel, g.ticks, g.dims, g.zoneA, g.zoneB, g.zoneD, g.vectors, g.grid, g.particles, g.tracers, g.forces);
      this.g = g;
      this.builtFor = `${p.D}|${p.H0}|${this.data.quality}|${design === this.sim.designActive ? this.sim.runId : 'x'}`;
      this.applyLayers();
      this.applyMode();
    },

    applyLayers() {
      const g = this.g; if (!g) return;
      const L = this.layers;
      g.particles.visible = L.particles;
      g.tracers.visible = L.tracers;
      g.iface.visible = g.ifaceLabel.visible = g.ifaceArrow.visible = L.interface;
      g.bedRing.visible = g.bedLabel.visible = L.bed;
      g.zoneA.visible = g.zoneB.visible = g.zoneD.visible = g.surfaceLabel.visible = L.zoneLabels;
      g.dims.visible = L.dims;
      g.ticks.visible = L.ticks;
      g.vectors.visible = L.vectors;
      g.forces.visible = L.forces;
      g.grid.visible = L.grid && !this.data.ar;
    },
    applyMode() {
      const g = this.g; if (!g) return;
      const r = this.el.sceneEl.renderer;
      const mode = this.data.mode;
      if (r) r.localClippingEnabled = mode === 'corte';
      this.clipPlane.constant = mode === 'corte' ? 0 : 1e3;
      g.glassMat.opacity = mode === 'exterior' ? 0.42 : 0.16;
      g.glassMat.roughness = mode === 'exterior' ? 0.02 : 0.08;
      g.clarified.material.opacity = mode === 'exterior' ? 0.18 : 0.10;
    },

    /* ---------- Actualización por fotograma: solo lee el estado ---------- */
    tick(time, dt) {
      const mc = this.el.sceneEl.camera;
      if (mc && !(mc.layers.mask & 2)) mc.layers.enable(1); // la cámara principal (o la de RA) ve las etiquetas
      if (!this.sim) return;
      const snap = this.sim.snapshot();
      const d = snap.design;
      if (!d || !d.times || !snap.state) return;
      const key = `${d.inputs.D}|${d.inputs.H0}|${this.data.quality}|${this.sim.runId}`;
      if (this.builtFor !== key) this.build(d);
      const g = this.g, st = snap.state, { R, H0 } = this.dims;
      this.lastSnap = snap;

      // Zonas
      const hb = st.hb, zi = st.zi;
      g.bed.scale.set(1, Math.max(hb, 1e-6), 1); g.bed.visible = hb > 0;
      g.suspension.position.y = hb; g.suspension.scale.set(1, Math.max(zi - hb, 1e-6), 1); g.suspension.visible = st.hs > 0;
      g.clarified.position.y = zi; g.clarified.scale.set(1, Math.max(H0 - zi, 1e-6), 1); g.clarified.visible = H0 - zi > 0;
      g.iface.position.y = zi;
      g.ifaceArrow.position.set(-R * 0.55, zi + 0.034, R * 0.55);
      g.ifaceArrow.visible = this.layers.interface && st.status !== 'FINALIZADO';
      g.bedRing.position.y = hb;
      g.ifaceLabel.position.set(-(R + 0.075), zi, 0);
      g.bedLabel.position.set(R + 0.08, hb + 0.012, 0);
      g.surfaceLabel.position.set(R + 0.09, H0 + 0.012, 0);
      g.zoneA.position.set(0, (zi + H0) / 2, -R - 0.04); g.zoneA.visible = this.layers.zoneLabels && H0 - zi > 0.02;
      g.zoneB.position.set(0, (zi + hb) / 2, -R - 0.04); g.zoneB.visible = this.layers.zoneLabels && st.hs > 0.02;
      g.zoneD.position.set(0, Math.max(hb, 0) + 0.006, -R - 0.04); g.zoneD.visible = this.layers.zoneLabels && hb > 0;

      // Etiquetas dinámicas (≈ 6 Hz)
      this.labelTimer -= dt || 16;
      if (this.labelTimer <= 0) {
        this.labelTimer = 160;
        const final = st.status === 'FINALIZADO';
        setLabel(g.ifaceLabel, final
          ? `Frontera líquido–lecho\nz = ${(zi * 1000).toFixed(3)} mm`
          : `Interfase A–B\nz = ${(zi * 100).toFixed(3)} cm\n↓ ${(d.w * 1000).toFixed(4)} mm/s`);
        setLabel(g.bedLabel, `Lecho: ${(hb * 1000).toFixed(4)} mm` + (final ? '' : `\n↑ ${(d.times.vb * 1e6).toFixed(3)} µm/s`));
      }

      // Partículas representativas: altura analítica; posiciones gráficas acotadas (solo visual)
      const rv = VISUAL.particleRadius;
      const showDeposited = 2 * rv <= d.times.hbf; // si el lecho es más delgado que la esfera gráfica, se integra al lecho continuo
      SIM.particleHeights(d, this.parts, snap.t, this.heights);
      const P = this.parts, M = this.tmpM;
      const tf = d.times.tf;
      for (let i = 0; i < P.count; i++) {
        const y0 = P.y0[i];
        const ya = d.times.vb * y0 / (d.w + d.times.vb);
        const dep = this.heights[i] <= ya + 1e-15 && snap.t > 0;
        if (dep && !showDeposited) { g.particles.setMatrixAt(i, this.hidden); continue; }
        const yv = Math.min(Math.max(this.heights[i], rv), H0 - rv);
        M.makeTranslation(P.x[i], yv, P.z[i]);
        g.particles.setMatrixAt(i, M);
      }
      g.particles.instanceMatrix.needsUpdate = true;

      // Trazadoras P1–P5
      snap.tracers.forEach((tr, i) => {
        const m = g.tracerMeshes[i];
        const rt = VISUAL.tracerRadius;
        m.position.y = Math.min(Math.max(tr.y, rt), H0 - rt); // P5 parte en H0: solo se ajusta su representación
        m.scale.setScalar(this.selectedTracer === tr.id ? 1.6 : 1);
      });
      this.updateForces(d);
    },

    /* Vectores de fuerzas (capa «Balance de fuerzas») en la trazadora P3: escala común */
    updateForces(d) {
      const g = this.g;
      if (!this.layers.forces) return;
      if (!g.forces.userData.built || g.forces.userData.key !== this.sim.runId) {
        while (g.forces.children.length) g.forces.remove(g.forces.children[0]);
        const F = d.forcesTerminal;
        const k = 0.05 / F.Fg; // escala gráfica común: Fg ↦ 5 cm
        const wA = arrow(new THREE.Vector3(0, -1, 0), F.Fg * k, 0xFF5A5A);
        const bA = arrow(new THREE.Vector3(0, 1, 0), F.Fb * k, 0x5AA0FF);
        const dA = arrow(new THREE.Vector3(0, 1, 0), F.FD * k, 0x5AD27A);
        bA.position.x = -0.006; dA.position.x = 0.006; dA.position.y = 0;
        const lb = makeLabel(`Fg = Fb + FD (terminal)\nescala: ${(k).toExponential(2)} m/N`, { size: 0.01 });
        lb.position.set(0.04, 0.03, 0);
        g.forces.add(wA, bA, dA, lb);
        g.forces.userData = { built: true, key: this.sim.runId };
      }
      const p3 = g.tracerMeshes[2];
      g.forces.position.set(p3.position.x, p3.position.y, p3.position.z);
    }
  });

  /* ================================================================== */
  /* Órbita de cámara (gira la cámara, no el equipo)                     */
  /* ================================================================== */
  AFRAME.registerComponent('sd-orbit', {
    schema: { target: { type: 'vec3', default: { x: 0, y: 0.26, z: 0 } }, radius: { default: 0.95 },
      theta: { default: 0.5 }, phi: { default: 1.28 }, autoRotate: { default: false } },
    init() {
      this.t = new THREE.Vector3(this.data.target.x, this.data.target.y, this.data.target.z);
      this.r = this.data.radius; this.th = this.data.theta; this.ph = this.data.phi;
      this.home = { t: this.t.clone(), r: this.r, th: this.th, ph: this.ph };
      const canvas = this.el.sceneEl.canvas;
      const bind = () => {
        const c = this.el.sceneEl.canvas;
        let drag = null, pinch = null;
        c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, b: e.button }; c.setPointerCapture(e.pointerId); });
        c.addEventListener('pointerup', () => { drag = null; });
        c.addEventListener('pointermove', (e) => {
          if (!drag || pinch) return;
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
          if (drag.b === 2 || e.shiftKey) { this.pan(dx, dy); return; }
          this.th -= dx * 0.006; this.ph = Math.min(Math.max(this.ph - dy * 0.006, 0.05), Math.PI - 0.05);
        });
        c.addEventListener('contextmenu', (e) => e.preventDefault());
        c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
        c.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = this.dist(e); }, { passive: true });
        c.addEventListener('touchmove', (e) => { if (e.touches.length === 2 && pinch) { const d = this.dist(e); this.zoom(pinch / d); pinch = d; } }, { passive: true });
        c.addEventListener('touchend', () => { pinch = null; });
      };
      if (canvas) bind(); else this.el.sceneEl.addEventListener('render-target-loaded', bind);
    },
    dist(e) { const a = e.touches[0], b = e.touches[1]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); },
    zoom(f) { this.r = Math.min(Math.max(this.r * f, 0.12), 3); },
    pan(dx, dy) { this.t.y = Math.min(Math.max(this.t.y + dy * 0.0008 * this.r, -0.05), 0.7); },
    setView(name) {
      const v = { frontal: [0, Math.PI / 2], lateral: [Math.PI / 2, Math.PI / 2], superior: [0, 0.06], isometrica: [0.78, 0.96], interior: [0.5, 1.28] }[name];
      if (v) { this.th = v[0]; this.ph = v[1]; }
      if (name === 'superior') { this.t.set(0, 0.25, 0); this.r = 0.95; }
    },
    focus(y, r) { this.t.y = y; if (r) this.r = r; },
    reset() { this.t.copy(this.home.t); this.r = this.home.r; this.th = this.home.th; this.ph = this.home.ph; },
    tick(t, dt) {
      if (this.data.autoRotate) this.th += (dt || 16) * 0.00012;
      const o = this.el.object3D;
      o.position.set(this.t.x + this.r * Math.sin(this.ph) * Math.sin(this.th), this.t.y + this.r * Math.cos(this.ph), this.t.z + this.r * Math.sin(this.ph) * Math.cos(this.th));
      // Object3D.lookAt orienta +Z de un grupo hacia el objetivo; la cámara mira por −Z,
      // por eso se apunta al punto simétrico (2·pos − objetivo).
      if (!this._lk) this._lk = new THREE.Vector3();
      o.lookAt(this._lk.copy(o.position).multiplyScalar(2).sub(this.t));
    }
  });

  /* ================================================================== */
  /* Cámara científica — Interface Tracking (viewport secundario)        */
  /* Misma escena, mismo tiempo físico; se renderiza en un recuadro del  */
  /* mismo lienzo después del render principal (sin segundo contexto).   */
  /* ================================================================== */
  AFRAME.registerComponent('sd-sci-cam', {
    schema: { enabled: { default: true }, target: { default: 'interfase' }, mag: { default: 3 }, rect: { default: 'auto' } },
    init() {
      this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.001, 10);
      this.info = null;
      this.focusY = 0.25;
    },
    /** Calcula región, ampliación efectiva y posición a partir del estado físico. */
    compute(snap, mainCam, viewH, insetH) {
      const d = snap.design, st = snap.state, H0 = d.inputs.H0;
      let y, label;
      if (this.data.target === 'lecho') { y = Math.max(st.hb, d.times.hbf) / 2; label = 'Lecho'; }
      else if (/^P[1-5]$/.test(this.data.target)) {
        const tr = snap.tracers.find((x) => x.id === this.data.target); y = tr.y; label = 'Partícula ' + tr.id;
      } else { y = st.zi; label = st.status === 'FINALIZADO' ? 'Frontera líquido–lecho' : 'Interfase A–B'; }
      // px/m de la vista principal a la distancia de la cámara al eje
      const root = this.el.object3D;
      const dist = mainCam.getWorldPosition(new THREE.Vector3()).distanceTo(root.localToWorld(new THREE.Vector3(0, y, 0)));
      const mainPxPerM = viewH / (2 * dist * Math.tan(THREE.MathUtils.degToRad(mainCam.fov) / 2));
      let mag = this.data.mag;
      let regionH = insetH / (mag * mainPxPerM);
      let note = '';
      if (this.data.target === 'lecho') {
        // Magnificación adicional para ver el espesor real (< 1 mm en el caso nominal)
        regionH = Math.max(4 * Math.max(d.times.hbf, 1e-4), 0.002);
        mag = insetH / (regionH * mainPxPerM);
        note = 'Ampliación adicional del lecho';
      }
      if (regionH > H0 * 1.2) { regionH = H0 * 1.2; mag = insetH / (regionH * mainPxPerM); note = 'Ampliación limitada por el campo visual'; }
      // Mantener la región dentro del recipiente
      const half = regionH / 2;
      const yc = Math.min(Math.max(y, half - 0.004), H0 * 1.12 - half);
      return { y: yc, yTarget: y, regionH, mag, label, note };
    },
    tock() {
      if (this.busy) return; // el render secundario vuelve a disparar onAfterRender → tock
      const sceneEl = this.el.sceneEl, r = sceneEl.renderer;
      const model = this.el.components['sd101-model'];
      if (!this.data.enabled || !model || !model.lastSnap || !model.layers.magnifier || model.data.ar) { this.info = null; return; }
      const canvas = r.domElement;
      const W = canvas.clientWidth, H = canvas.clientHeight;
      if (W < 50 || H < 50) return;
      const insetW = Math.round(Math.min(W * 0.34, 300)), insetH = Math.round(Math.min(H * 0.62, 400));
      const x = W - insetW - 10, yb = 10;
      const mainCam = sceneEl.camera;
      const c = this.compute(model.lastSnap, mainCam, H, insetH);
      const aspect = insetW / insetH;
      const halfH = c.regionH / 2;
      const cam = this.cam;
      cam.left = -halfH * aspect; cam.right = halfH * aspect; cam.top = halfH; cam.bottom = -halfH;
      // Vista frontal ligeramente girada con la cámara principal
      const dir = new THREE.Vector3().subVectors(mainCam.getWorldPosition(new THREE.Vector3()), new THREE.Vector3());
      dir.y = 0; if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1); dir.normalize();
      const root = this.el.object3D;
      const sc = root.scale.y;
      cam.position.copy(root.position).add(new THREE.Vector3(dir.x * 1.5, c.y * sc, dir.z * 1.5));
      cam.lookAt(root.position.x, root.position.y + c.y * sc, root.position.z);
      cam.left *= sc; cam.right *= sc; cam.top *= sc; cam.bottom *= sc;
      cam.updateProjectionMatrix();
      this.info = { x, yb, w: insetW, h: insetH, ...c };
      const pr = r.getPixelRatio();
      r.setScissorTest(true);
      r.setScissor(x, yb, insetW, insetH);
      r.setViewport(x, yb, insetW, insetH);
      const ac = r.autoClear; r.autoClear = false;
      r.setClearColor(0x0B1824, 1);
      r.clear(true, true, false);
      this.busy = true;
      try { r.render(sceneEl.object3D, cam); } finally { this.busy = false; }
      r.autoClear = ac;
      r.setScissorTest(false);
      r.setViewport(0, 0, W, H);
      r.setClearColor(0x122737, 1);
      void pr;
    }
  });

  window.SD101Scene = { VISUAL, QUALITY, COLORS };
})();
