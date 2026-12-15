# SEDIMENT LAB — SD-101 · Manual técnico (insumo para el documento académico)

Versión del software: 1.0.0-rc1 · Fecha: 2026-12-15
Asignatura: Mecánica de Fluidos II, Ingeniería Química, Universidad del Atlántico (2026-2).

> **Cómo pasar las ecuaciones a Word 365.** Cada ecuación está en LaTeX dentro de un bloque `latex`. En Word: *Insertar → Ecuación* (Alt + =), en la cinta *Ecuación* elija **LaTeX**, pegue el texto y pulse *Profesional* (o Ctrl + =). No use capturas de pantalla como sustituto de las ecuaciones.

---

## 1. Introducción

La sedimentación gravitacional separa sólidos de un líquido aprovechando la diferencia de densidades. SEDIMENT LAB SD-101 es un laboratorio virtual que reproduce una prueba de sedimentación discontinua en una columna cilíndrica. Integra un motor matemático verificado contra el Excel del equipo, una vista 3D interactiva y una vista de realidad aumentada (RA) anclada al marcador Hiro.

## 2. Objetivos

- **General:** simular con rigor matemático y coherencia física la sedimentación discontinua de esferas de vidrio en agua, con visualización 3D y RA.
- **Específicos:**
  - calcular la velocidad terminal con Stokes y con Schiller–Naumann;
  - estimar la sedimentación obstaculizada con Richardson–Zaki;
  - describir la evolución temporal de las tres zonas;
  - verificar la conservación de materia;
  - comparar escenarios;
  - exportar resultados;
  - documentar la verificación.

## 3. Descripción del equipo SD-101

| Variable | Símbolo | Valor nominal | Unidad | Tipo |
|---|---|---|---|---|
| Temperatura | T | 25 | °C | Dato original (fijo por decisión del equipo) |
| Densidad del agua | ρf | 997 | kg/m³ | Dato original |
| Viscosidad del agua | μ | 0.00089 | Pa·s | Dato original |
| Densidad del vidrio | ρp | 2500 | kg/m³ | Dato original |
| Diámetro de partícula | dp | 50 × 10⁻⁶ | m | Dato original |
| Esfericidad | ψ | 1 | — | Hipótesis |
| Diámetro interno | D | 0.10 | m | Dato original |
| Altura inicial de suspensión | H0 | 0.50 | m | Dato original |
| Fracción volumétrica inicial | α0 | 0.001 | — | Dato original |
| Porosidad del lecho | εb | 0.40 | — | Hipótesis (no medida) |
| Gravedad | g | 9.81 | m/s² | Dato original |
| Intervalos temporales | Nt | 100 | — | Adoptado |

La columna se representa en 3D con su diámetro y altura reales en metros. Tres elementos son solo visuales:
- la pared de vidrio de 3 mm;
- el borde libre del 12 %;
- el tamaño ampliado de las partículas representativas.

Ninguno de ellos interviene en los cálculos.

## 4. Fundamento científico

Una partícula más densa que el líquido acelera hasta que el peso efectivo se equilibra con el arrastre. A partir de ese momento desciende a velocidad terminal. En una suspensión se forman tres zonas: líquido clarificado (A), suspensión de concentración uniforme (B) y lecho (D). Con concentraciones mayores, el líquido desplazado asciende y la velocidad colectiva disminuye; esto es la sedimentación obstaculizada.

Mecanismos considerados:
- **Tipo I (discreta o libre):** w = vt.
- **Tipo III (obstaculizada o zonal):** w = vh.

Los tipos II (floculante) y IV (compresión) solo se describen cualitativamente, porque los documentos del proyecto no aportan datos de agregación ni relaciones constitutivas de compresión (McCabe, cap. 29).

## 5. Ecuaciones gobernantes

### 5.1 Geometría e inventario

```latex
A=\frac{\pi D^2}{4},\qquad V_0=A H_0,\qquad V_{s,0}=\alpha_0 V_0,\qquad m_{s,0}=\rho_p V_{s,0},\qquad m_{l,0}=\rho_f(1-\alpha_0)V_0
```
```latex
V_p=\frac{\pi d_p^3}{6},\qquad A_p=\frac{\pi d_p^2}{4},\qquad m_p=\rho_p V_p,\qquad N_0=\frac{V_{s,0}}{V_p},\qquad \lambda=\frac{d_p}{D}
```

### 5.2 Balance de fuerzas sobre una partícula (McCabe, 7.ª ed., ec. 7.30, p. 179)

```latex
m_p\frac{dv}{dt}=F_g-F_b-F_D,\qquad F_g=\rho_p V_p g,\qquad F_b=\rho_f V_p g,\qquad F_D=\tfrac12 C_D\,\rho_f A_p v^2
```

### 5.3 Velocidad terminal general (McCabe, ec. 7.37, p. 182)

```latex
v_t=\sqrt{\frac{4 g d_p(\rho_p-\rho_f)}{3\,C_D\,\rho_f}},\qquad Re_p=\frac{\rho_f v_t d_p}{\mu}
```

### 5.4 Ley de Stokes (McCabe, ec. 7.40, p. 183) y criterios de régimen

```latex
v_{t,S}=\frac{g\,d_p^2(\rho_p-\rho_f)}{18\,\mu},\qquad Re_S=\frac{\rho_f v_{t,S} d_p}{\mu},\qquad C_{D,S}=\frac{24}{Re}
```

Por decisión del equipo, el simulador muestra dos criterios de régimen lado a lado:

- **Criterio del Excel (principal, conservador):** Re_S ≤ 0.1. En el caso nominal Re_S = 0.1289 > 0.1, por lo que el Excel usa Schiller–Naumann como modelo de arrastre corregido.
- **Criterio K de McCabe (ec. 7.45, p. 183):** rige Stokes si K < 2.6 y rige Newton si 68.9 < K < 2360 (p. 184). En el caso nominal K = 1.324, así que McCabe lo clasifica como régimen de Stokes.

```latex
K=d_p\left[\frac{g\,\rho_f(\rho_p-\rho_f)}{\mu^2}\right]^{1/3}
```

Los dos criterios no se contradicen: el del Excel es más estricto. La diferencia práctica es pequeña: vt(SN) = 2.2213 mm/s frente a vt,S = 2.3009 mm/s, alrededor de 3.5 %.

### 5.5 Correlación de Schiller–Naumann (régimen intermedio)

```latex
C_D=\frac{24}{Re_p}\left(1+0.15\,Re_p^{0.687}\right),\qquad 0<Re_p<800
```
Sustituyendo en la condición terminal se obtiene la iteración de punto fijo usada por el Excel:
```latex
v^{(k+1)}=\frac{v_{t,S}}{1+0.15\left(Re^{(k)}\right)^{0.687}},\qquad Re^{(k)}=\frac{\rho_f v^{(k)} d_p}{\mu},\qquad v^{(0)}=v_{t,S}
```

### 5.6 Número de Arquímedes (comprobación independiente)

```latex
Ar=\frac{g\,d_p^3\,\rho_f(\rho_p-\rho_f)}{\mu^2},\qquad C_D\,Re_p^2=\frac{4}{3}Ar
```

### 5.7 Sedimentación obstaculizada: Richardson–Zaki (variante por tramos del Excel)

```latex
v_h=v_t\,(1-\alpha_0)^n,\qquad
n=\begin{cases}4.65 & Re_p<0.2\\ 4.4\,Re_p^{-0.03} & 0.2\le Re_p<1\\ 4.4\,Re_p^{-0.1} & 1\le Re_p<500\\ 2.4 & Re_p\ge 500\end{cases}
```
```latex
\delta_h=100\left[1-(1-\alpha_0)^n\right]\ \%
```

La forma general u_s = u_t·εⁿ aparece en McCabe como ec. 7.46 (Maude–Whitmore), con la Fig. 7.8 (pp. 185–186).

La variante por tramos usada aquí proviene del Excel y tiene estas propiedades:
- No incluye corrección de pared.
- Presenta saltos en Re = 0.2 (4.65 → 4.618) y en Re = 500 (2.364 → 2.4). El simulador documenta estos saltos y no los suaviza.
- **El artículo original de Richardson y Zaki (1954) no se consultó directamente.**

### 5.8 Velocidad efectiva, lecho y tiempos

```latex
w=\begin{cases}v_t & \text{tipo I}\\ v_h & \text{tipo III}\end{cases},\qquad
\alpha_b=1-\varepsilon_b,\qquad
v_b=\frac{\alpha_0\,w}{\alpha_b-\alpha_0},\qquad
h_{b,f}=\frac{H_0\,\alpha_0}{\alpha_b}
```
```latex
t_{libre}=\frac{H_0}{v_t},\qquad t_h=\frac{H_0}{v_h},\qquad t_f=\frac{H_0}{w+v_b}=\frac{H_0-h_{b,f}}{w}
```

### 5.9 Evolución temporal (función analítica de t)

```latex
h_c(t)=\min(w\,t,\;H_0-h_{b,f}),\qquad h_b(t)=\min(v_b\,t,\;h_{b,f}),\qquad h_s(t)=H_0-h_c-h_b,\qquad z_i=H_0-h_c
```
Para t ≥ tf: hs = 0, hb = hb,f, hc = H0 − hb,f (estado final constante).

### 5.10 Balances de materia y residuos

```latex
m_{s,su}=\rho_p\alpha_0 A h_s,\qquad m_{s,b}=\rho_p\alpha_b A h_b,\qquad
m_{l,c}=\rho_f A h_c,\qquad m_{l,su}=\rho_f(1-\alpha_0)A h_s,\qquad m_{l,b}=\rho_f\varepsilon_b A h_b
```
```latex
R_s=m_{s,su}+m_{s,b}-m_{s,0},\qquad R_l=m_{l,c}+m_{l,su}+m_{l,b}-m_{l,0},\qquad R_V=A(h_c+h_s+h_b)-V_0
```
Se verifican además los residuos de altura (hc + hs + hb − H0) y global (masa total).

### 5.11 Período de aceleración (aproximación de Stokes)

```latex
\tau_p=\frac{\rho_p d_p^2}{18\,\mu},\qquad v(t)=v_{t,S}\left[1-e^{-t/\tau_p}\right],\qquad t(f)=-\tau_p\ln(1-f)
```
La velocidad constante se justifica si t99/tlibre < 1 %. Esta es una aproximación con CD = 24/Re: no es la solución transitoria exacta con Schiller–Naumann.

## 6. Definición de variables y unidades (SI)

| Símbolo | Variable | Unidad |
|---|---|---|
| A, Ap | Área transversal de la columna / proyectada de la partícula | m² |
| Ar | Número de Arquímedes | — |
| CD | Coeficiente de arrastre | — |
| D, dp | Diámetro interno / de partícula | m |
| F_g, F_b, F_D | Peso, empuje, arrastre | N |
| g | Aceleración de la gravedad | m/s² |
| H0 | Altura inicial de la suspensión | m |
| hc, hs, hb | Alturas de clarificado, suspensión y lecho | m |
| hb,f | Altura final del lecho | m |
| K | Criterio de régimen de McCabe | — |
| n | Exponente de Richardson–Zaki | — |
| Re_p, Re_S | Reynolds de partícula / de Stokes | — |
| t, tf | Tiempo físico / tiempo final | s |
| vt, vt,S, vh, vb, w | Velocidades terminal, de Stokes, obstaculizada, del lecho, efectiva | m/s |
| zi | Altura de la interfase superior desde el fondo | m |
| α0, αb | Fracción volumétrica de sólidos inicial / en el lecho | — |
| εb | Porosidad del lecho | — |
| μ | Viscosidad dinámica | Pa·s |
| ρf, ρp | Densidad del líquido / del sólido | kg/m³ |
| τp | Tiempo de relajación de Stokes | s |

Conversiones de interfaz: µm → m (×10⁻⁶), mPa·s → Pa·s (×10⁻³), % → fracción (×10⁻²). Internamente todo se calcula en SI.

## 7. Deducción de las ecuaciones principales

1. **Velocidad terminal.** Con dv/dt = 0 en 5.2, F_D = F_g − F_b. Sustituyendo Vp y Ap para una esfera:
   ½ CD ρf (πdp²/4) vt² = (πdp³/6)(ρp − ρf) g.
   Despejando vt se obtiene 5.3.
2. **Stokes.** Con CD = 24/Re = 24μ/(ρf v dp) en la ecuación anterior, la velocidad aparece con potencia 1 y resulta 5.4.
3. **Iteración de Schiller–Naumann.** CD = (24/Re)(1 + 0.15Re^0.687) equivale al arrastre de Stokes multiplicado por (1 + 0.15Re^0.687). Por tanto vt = vt,S / (1 + 0.15Re^0.687), que es la forma iterativa de 5.5.
4. **Arquímedes.** Al multiplicar la condición terminal por Re² se elimina vt: CD·Re² = (4/3)Ar. Sirve para comprobar la raíz sin volver a iterar.
5. **Crecimiento del lecho.** Balance de sólidos en la frontera móvil del lecho: lo que llega desde la suspensión, α0(w + vb), queda depositado con fracción αb al avanzar la frontera a vb. Entonces α0(w + vb) = αb·vb, de donde se despeja vb (5.8).
6. **Tiempo final.** La interfase superior (que baja a w) y la frontera del lecho (que sube a vb) se encuentran cuando wt + vbt = H0, es decir, tf = H0/(w + vb). Es equivalente a (H0 − hb,f)/w.
7. **Aceleración.** Con arrastre de Stokes, la ecuación 5.2 es lineal en v: τp dv/dt = vt,S − v. Su solución es exponencial (5.11).

## 8. Hipótesis

- Esferas rígidas, monodispersas, ψ = 1.
- Fluido newtoniano e incompresible, isotérmico a 25 °C.
- Suspensión inicial uniforme.
- Sin floculación, compresión ni resuspensión.
- Porosidad del lecho constante de 0.40 (supuesta).
- Efectos de pared despreciados (criterio preliminar λ ≤ 0.01).
- Período de aceleración despreciable si t99/tlibre < 1 %.
- Modelo macroscópico de tres zonas idealizadas. No es CFD ni DEM.

## 9. Diseño (resultados nominales verificados)

| Resultado | Valor | Unidad |
|---|---|---|
| vt,S | 2.30094101 × 10⁻³ | m/s |
| Re_S | 0.128879 | — |
| vt (Schiller–Naumann, 6 iteraciones) | 2.2213439279028 × 10⁻³ | m/s |
| Re_p | 0.124420219 | — |
| K (McCabe) | 1.324 | — |
| n | 4.65 (tramo 1) | — |
| vh = w | 2.211033513 × 10⁻³ | m/s |
| δh | 0.464 | % |
| vb | 3.691 × 10⁻⁶ | m/s |
| hb,f | 8.333 × 10⁻⁴ | m |
| tf | 225.761691878656 | s |
| Escenario α0 = 5 % | tf = 261.909 s; hb,f = 41.67 mm | — |
| Escenario α0 = 10 % | tf = 306.158 s; hb,f = 83.33 mm | — |

La ficha técnica completa se ve en el módulo «Diseño» y se exporta como CSV.

## 10. Métodos numéricos

- **Raíz de vt:** punto fijo desde vt,S. Se detiene con error relativo < 10⁻⁸ o tras 100 iteraciones. Si no converge, o se pide expresamente, se usa bisección en (0, vt,S] con tolerancia relativa de 10⁻¹³. En el caso nominal el punto fijo converge en 6 iteraciones, con residuo de Arquímedes de 6.6 × 10⁻¹².
- **Evolución temporal analítica:** el estado se evalúa directamente en cada t; no se integra paso a paso. Por eso el resultado no depende de los fotogramas por segundo ni de la velocidad de reproducción.
- **Reloj único:** tsim avanza Δtsim = factor·Δtreal y se limita a [0, tf + tad]. La escena 3D, la cámara científica, las gráficas, los indicadores y la RA leen el mismo estado.
- **Malla de 101 estados** (i = 0…100, ti = i·tf/100): se usa para la exportación, las gráficas predictivas y la comparación con el Excel.

## 11. Arquitectura

```
config.js ──► physics.js (funciones puras, sin DOM) ──► simulation.js (reloj y estado únicos)
                                         │                         │
                                         ▼                         ▼
                           validation.js / export.js     scene.js (A-Frame) · charts.js · ui.js · ar.js
```

Funciones de §72: validateInputs, calculateGeometry, calculateParticleProperties, calculateForces, calculateStokesVelocity, solveTerminalVelocity, calculateRichardsonZaki, calculateSettlingTimes, calculateStateAtTime, calculateMassBalances, calculateParticlePosition y generateSensitivityCurves están en `physics.js`; generateTimeSeries está en `simulation.js`.

Las funciones de interfaz (updateScene, updateInterfaceTracking, updateParticleTracking, updateIndicators, updateCharts, start/pause/resume/stop/resetSimulation, enterAR, exportCSV) están en `window.SD101App`, y exitAR en `window.SD101AR`. El núcleo físico se prueba en Node sin abrir cámara ni navegador.

## 12. Guía de usuario y explicación de controles

- **Panel izquierdo:**
  - tipo de sedimentación (I/III);
  - 10 experiencias preconfiguradas;
  - deslizadores con campo numérico, unidad y rango;
  - restaurar nominal;
  - importar y exportar JSON.
- **Panel central:** equipo 3D con los modos exterior, interior y corte. Se manipula así:
  - arrastrar para girar la cámara (el equipo no gira);
  - rueda o pellizco para ampliar;
  - Mayús + arrastrar para desplazar verticalmente;
  - menú «Herramientas» para vistas, lupa del lecho, fuerzas y pantalla completa;
  - «Capas» para activar o desactivar elementos.
- **Cámara científica:** sigue la interfase, P1–P5 o el lecho. Declara la región observada en mm y la ampliación efectiva.
- **Panel derecho:**
  - indicadores con su naturaleza (constante, instantáneo, predicción);
  - balance de sólidos;
  - diagnóstico físico-matemático;
  - trazadoras;
  - herramienta de medición de w = −Δzi/Δt.
- **Barra inferior:**
  - INICIAR, PAUSAR, REANUDAR, DETENER, REINICIAR, AVANZAR UN PASO;
  - barra temporal e «Ir a» 0–100 %;
  - velocidad de reproducción de 0.5× a 50×.
- **Módulos:** Diseño, Comparador (reloj común), Gráficas (12 dinámicas y 15 de sensibilidad), Balances y exportación, Fuerzas (microlaboratorio), Validación, Fundamentos, Acceso QR.
- **Sustentación:** maximiza el equipo y agranda las etiquetas para Video Beam. Ofrece una experiencia guiada opcional de 10 pasos.

## 13. Interpretación de resultados

- La interfase baja a velocidad constante w, de modo que zi(t) es una recta de pendiente −w.
- El lecho crece a vb ≪ w. En el caso nominal mide 0.83 mm al final: es real, pero apenas visible. La lupa del lecho lo amplía y declara el aumento.
- δh < 1 % indica una influencia baja de la concentración; es un criterio didáctico, no un límite de validez. Con α0 = 5 % y 10 % la influencia es apreciable y tf aumenta a 262 s y 306 s.
- D no cambia vt ni tf en el modelo ideal sin pared; solo cambia el área y el inventario.
- Los residuos de balance del orden de 10⁻¹⁸ kg son errores de redondeo de coma flotante. Eso confirma la conservación.

## 14. Verificación nominal y estado de pruebas

| Grupo | Ejecutadas | Resultado | Evidencia |
|---|---|---|---|
| Motor físico, reloj, exportación, panel de validación (Node) | 296 | 296 aprobadas | `tests/RESULTADOS_PRUEBAS_NODE.json` |
| Panel de validación en el navegador (§84) | 66 | 62 aprobadas, 4 pendientes (manuales y experimental), 0 fallidas | módulo «Validación» |
| Integración en navegador (Chrome sin interfaz) | 39 automatizables | 39 aprobadas | `tests/e2e/RESULTADOS_E2E.json`, `tests/e2e/capturas/` |
| RA con cámara simulada (video del marcador Hiro oficial) | 6 | 6 aprobadas | ídem (R-01…R-06) |
| Pruebas en dispositivo físico / publicación | 7 | **pendientes** | — |

Comparación con el Excel (Fase 01):
- 58 magnitudes coinciden con error relativo ≤ 1.2 × 10⁻¹⁴;
- los 101 estados coinciden (diferencia máxima 5 × 10⁻¹³ s);
- las 7 tablas de sensibilidad coinciden (≤ 6.4 × 10⁻¹²).

**Esto es verificación numérica, no validación experimental.** La validación experimental (X-01) está pendiente.

## 15. Realidad aumentada

- **Marcador:** Hiro oficial (AR.js 3.4.5, `vendor/arjs-3.4.5/data/images/hiro.png`). Imprímalo en blanco y negro, de 8 a 12 cm de lado, con borde blanco amplio, en papel mate y con buena iluminación.
- **Flujo:**
  1. botón «RA Hiro» → `ar.html`;
  2. pulsar «Activar cámara», con explicación previa (la cámara no se abre antes);
  3. AR.js detecta el marcador y ancla el equipo sobre él;
  4. el HUD muestra los estados de la cámara y del marcador, t, tf, zi y el porcentaje sedimentado, y ofrece los controles, la velocidad, las etiquetas y la escala visual.
- **Pérdida del marcador:** si la simulación estaba en marcha, pasa a pausa y se muestra un aviso. Al recuperar el marcador **no** se reanuda sola.
- **Salida:** «Salir de RA» detiene las pistas de la cámara (MediaStreamTrack.stop) y vuelve al simulador con la misma configuración y el mismo t, en pausa.
- **Requisitos:** HTTPS (GitHub Pages) o localhost. La escala en RA es visual; las magnitudes y el reloj son los del simulador.
- **Estado:** probada en Chrome sin interfaz con una cámara simulada. **Las pruebas con teléfono y marcador impreso están pendientes.**

## 16. Limitaciones

- Modelo macroscópico ideal. Sin floculación, compresión, zona de transición C, resuspensión, polidispersidad ni efectos de pared.
- Porosidad del lecho supuesta. Richardson–Zaki en la variante por tramos del Excel, con saltos documentados y sin fuente original verificada.
- Temperatura fija de 25 °C: no hay tabla de propiedades a otras temperaturas.
- Las partículas visibles son representativas (no todo el inventario) y están ampliadas.
- WebGL por software en las pruebas automáticas: los FPS no representan un dispositivo real.

## 17. Aplicaciones industriales

- Clarificación de aguas.
- Recuperación de sólidos.
- Espesamiento de lodos.
- Pruebas de probeta previas al diseño de espesadores.

El diseño de un espesador continuo requiere curvas experimentales de interfase y balances adicionales (McCabe, cap. 29). El SD-101 discontinuo no lo sustituye.

## 18. Bibliografía

**Consultadas directamente**
- McCabe, W. L.; Smith, J. C.; Harriott, P. *Operaciones unitarias en ingeniería química*, 7.ª ed. (español). Cap. 7: ec. 7.30 (p. 179), 7.37 (p. 182), 7.40 y 7.45 (p. 183), régimen de Newton (p. 184), 7.46 (p. 185), Fig. 7.8 (p. 186). Cap. 29: sedimentación (pp. 1106–1117).
- Orozco Cury, P. I. *Guía de proyecto final de aula*, Mecánica de Fluidos II, Universidad del Atlántico, 2026-2.
- Orozco Cury, P. I. *Sedimentación* (material de clase; presentación sin ecuaciones).
- Sedimentador_SD101_corregido.xlsx (cálculos del equipo; auditado en la Fase 01).
- IAPWS-95 (densidad) e IAPWS 2008 (viscosidad) del agua, evaluadas numéricamente con el paquete Python `iapws`.
- Documentación de A-Frame 1.3.0, AR.js 3.4.5, KaTeX 0.16.11 y GitHub Pages.

**No consultadas directamente** (se citan porque las correlaciones del Excel llevan su nombre; no se verificó su contenido)
- Schiller, L.; Naumann, A. Correlación de arrastre para esferas.
- Richardson, J. F.; Zaki, W. N. *Sedimentation and Fluidisation: Part I*, 1954.
- Kynch, G. J. *A Theory of Sedimentation*, 1952.
- Geankoplis, C. J. *Procesos de transporte y principios de procesos de separación* (no disponible en el proyecto).
