# Bitácora de co-creación — SEDIMENT LAB SD-101

**Alcance.** Este registro cubre el desarrollo realizado con asistencia de IA (Claude) el 2026-12-15, con los prompts 00_MAESTRO … 10_PUBLICACION y CORRECCION (Protocolo común V2.0). Solo incluye hechos ocurridos en ese trabajo.

**Distinción obligatoria (§88).**
- **Correcciones previas del Excel.** Las correcciones incorporadas en `Sedimentador_SD101_corregido.xlsx` son anteriores a este desarrollo y no se reconstruyen aquí. El Excel no se modificó: su MD5 es 770d8977c640b9f6d559ff6f0af6b316 antes y después.
- **Errores encontrados durante el desarrollo del software.** Se registran en la sección B.

## A. Decisiones y trabajo por fase

| # | Prompt / fase | Versión | Problema o tarea | Decisión técnica | Ecuación o elemento | Fuente | Prueba realizada | Resultado | Limitaciones |
|---|---|---|---|---|---|---|---|---|---|
| A1 | 00 Alcance | — | Inventario de documentos. Falta PROMPT_MAESTRO original | El usuario decide (08:27) que los prompts 00–10 sustituyen al maestro; Kath, compañera del equipo, aprueba fases | — | Mensaje del usuario | Revisión de archivos del proyecto | Inventario en `fase00/` | Faltan la presentación HTML del docente, la imagen de referencia y Geankoplis |
| A2 | 01 Auditoría | — | **Verificación del Excel** | Recalcular una copia con LibreOffice y hacer un recálculo independiente con mpmath (40 dígitos) | Todas las de §10–§24 | Excel; McCabe cap. 7 | 58 magnitudes, 101 estados, 7 tablas de sensibilidad | Coincidencia ≤ 1.2 × 10⁻¹⁴ rel. Sin errores físicos. 16 hallazgos (cachés desactualizadas, T no vinculada, RZ sin fuente…) | El Excel no se corrigió; los hallazgos quedan documentados |
| A3 | 01 → 02 | — | T del Excel no vinculada a ρf y μ | **T fija en 25 °C** como dato de entrada (decisión del usuario); ρf y μ son entradas independientes en modo personalizado | ρf = 997 kg/m³, μ = 0.89 mPa·s | Excel; contraste IAPWS-95/2008 con el paquete `iapws` | Diferencias de 4.8 × 10⁻⁵ y 2.5 × 10⁻⁵ | Aceptado | Sin propiedades a otras T |
| A4 | 02 Núcleo | 0.2.0 | **Corrección de conversiones** | Cálculo interno en SI; conversiones µm, mPa·s y % solo en la interfaz | Tabla UNITS | §51 | Pruebas de unidades en Node | Aprobadas | — |
| A5 | 02 | 0.2.0 | Criterio de régimen: Stokes (Re ≤ 0.1, Excel) frente a K de McCabe | Mantener el del Excel como principal y **mostrar también K** (decisión del usuario) | K = dp[gρf(ρp−ρf)/μ²]^(1/3) | McCabe ec. 7.45 p. 183; Newton p. 184 | K nominal = 1.324 | Ambos visibles en diagnóstico y Fundamentos | — |
| A6 | 02 | 0.2.0 | **Selección de Schiller–Naumann** | Punto fijo como en el Excel; bisección de respaldo | CD = 24/Re(1 + 0.15Re^0.687) | Excel (artículo original no consultado) | vt = 2.2213439279028 mm/s en 6 iteraciones; residuo de Arquímedes 6.6 × 10⁻¹² | Aprobado | Dominio 0 < Re < 800 |
| A7 | 02 | 0.2.0 | **Implementación de Richardson–Zaki** | Reproducir la variante por tramos del Excel sin suavizar los saltos y documentarlos | n = 4.65 / 4.4Re^−0.03 / 4.4Re^−0.1 / 2.4 | Excel; forma uₛ = uₜεⁿ en McCabe ec. 7.46 | Saltos en Re = 0.2 y 500 verificados | Aprobado | Sin fuente original verificada; sin corrección de pared |
| A8 | 02 | 0.2.0 | **Selección de mecanismos de sedimentación** | Tipo I (w = vt) y tipo III (w = vh) | — | Guía del docente; McCabe cap. 29 | Pruebas de modo libre y obstaculizado | Aprobado | — |
| A9 | 02 | 0.2.0 | **Exclusión de floculación y compresión cuantitativas** | Solo se describen; no hay datos para modelarlas | — | Documentos del proyecto | — | Documentado en Fundamentos y en el manual | — |
| A10 | 02 | 0.2.0 | **Hipótesis de porosidad constante** | εb = 0.40 (supuesta); αb = 1 − εb | hb,f = H0α0/αb | Excel Datos!C18 | Caso nominal hb,f = 0.833 mm | Aprobado | No medida |
| A11 | 03 Dinámica | 0.2.0 | **Control temporal** | Reloj único con función de tiempo inyectada; estado analítico de t; 101 estados | zi = H0 − wt, hb = vbt | Excel | 258 pruebas (101 estados vs Excel ≤ 5 × 10⁻¹³ s) | Aprobado | — |
| A12 | 03 | 0.2.0 | **Conservación de materia** | Cinco residuos en cada instante | Rs, Rl, RV, RH, Rm | §23–§24 | Residuos ≤ tolerancias en los 101 estados | Aprobado | — |
| A13 | 04 Escena 3D | — | **Separación de escalas** | Geometría real en m. Pared, borde libre y tamaño de partícula solo visuales y declarados. Lecho real (0.83 mm) más lupa con aumento declarado | — | §28, §35 | Prueba visual numérica V-inicio/mitad/final | Aprobado | Partículas representativas, no el inventario real |
| A14 | 04 | — | **Seguimiento automático de interfase** | Cámara ortográfica secundaria, con el mismo estado y el mismo reloj, que declara la región observada y la ampliación | Ampliación = h_inset/(región·px/m) | §38 | V-lupa | Aprobado | — |
| A15 | 06 RA | — | **Gestión Hiro** | A-Frame 1.3.0 + AR.js 3.4.5 (un solo Three.js). Patrón y parámetros locales (sin `baseURL` remoto). Activación explícita de la cámara. Pérdida → pausa. Salida → `stop()` de las pistas | — | §63–§68 | R-01…R-06 con cámara simulada (video del marcador oficial) | Aprobado en simulación | **Pruebas móviles pendientes** |
| A16 | 07 | — | Exportación CSV | Dos formatos documentados (es `;` `,` e int `,` `.`) con BOM; datos predictivos separados de los recorridos | — | §85 | Pruebas de exportación en Node | Aprobado | — |
| A17 | 08–09 | 1.0.0-rc1 | **Pruebas matemáticas** e integración | Suites Node, panel de validación en navegador y pruebas automatizadas en Chrome sin interfaz | — | §75–§84 | 296 + 66 (panel) + 39 (navegador) | 0 fallidas | WebGL por software |
| A18 | 08 | 1.0.0-rc1 | **Pruebas móviles** | Se automatizaron viewports de móvil vertical y horizontal, tableta y portátil, más la rotación sin pérdida de estado. Las pruebas en teléfono real no se ejecutaron | — | §69, §83 | U-* aprobadas | — | Teléfono real, HTTPS público, FPS: **pendientes** |
| A19 | 10 | 1.0.0-rc1 | Publicación | No publicar; instrucciones de GitHub Pages; QR solo con la URL real confirmada | — | §68, §86, §90 | A-86 (QR con URL de prueba `.invalid`, decodificado) | Aprobado | Sin URL pública todavía |

## B. Errores encontrados durante el desarrollo del software y su corrección

| # | Fase | Error encontrado | Causa raíz | Corrección | Prueba de regresión | Resultado |
|---|---|---|---|---|---|---|
| B1 | 01 | Faltaba la biblioteca `mpmath` | Entorno | `pip install mpmath` | Recálculo independiente | Resuelto |
| B2 | 02 | La prueba de monotonía en μ no variaba | En modo agua, μ la fija T | La prueba usa el modo personalizado; en la interfaz, editar μ o ρf cambia a ese modo | test-physics | Aprobado |
| B3 | 02 | Sensibilidad a 200 µm frente al Excel fallaba con 10⁻¹⁰ | El punto fijo con er < 10⁻⁸ deja ~1.6 × 10⁻⁹ de error en la raíz | Tolerancia de 10⁻⁸ para el punto fijo y 10⁻¹² con bisección | test-physics | Aprobado |
| B4 | 02 | Página de cita incorrecta (régimen de Newton) | Se había citado la p. 183 | Corregida a la p. 184 | Revisión del PDF | Corregido |
| B5 | 04 | Riesgo de recursión de la cámara científica | El render secundario vuelve a disparar `onAfterRender` | Guardia `busy` | Escena sin cuelgues | Aprobado |
| B6 | 05 | Modal, menús y paneles visibles al cargar | La regla CSS `display` anulaba el atributo `hidden` | `[hidden]{display:none!important}` | Captura de carga | Corregido |
| B7 | 05 | Diagnóstico con texto superpuesto | La clase `info` coincidía con la del icono (i) | Renombrada a `inf` | Captura | Corregido |
| B8 | 04 | **Vista 3D principal vacía** | `Object3D.lookAt` orienta +Z del grupo hacia el objetivo y la cámara mira por −Z | Se apunta al punto simétrico | Píxel central y captura | Corregido |
| B9 | 04 | Ampliación de la lupa mal calculada | Se usaba la posición local (0,0,0) de la cámara en vez de la mundial | `getWorldPosition` | V-lupa | Corregido |
| B10 | 04 | La lupa mostraba la z del centro acotado, no la de la interfase | Etiqueta con la variable equivocada | Se informa `yTarget` | V-lupa | Corregido |
| B11 | 04 | Etiquetas multilínea encogidas; textura sin liberar | Altura fija del sprite | Altura proporcional a las líneas; `dispose()` | Captura | Corregido |
| B12 | 07 | CSV «es» citaba todos los números | La coma decimal activaba el entrecomillado | Se cita solo si aparece el separador de columna, comillas o saltos de línea | test-modules | Aprobado |
| B13 | 06 | Botón «Activar cámara» no pulsable | La capa vacía `#arRoot` lo cubría | Ocultar la capa en reposo; z-index de la introducción | R-01/R-02 | Aprobado |
| B14 | 06 | **Al volver de RA la corrida quedaba bloqueada** con «cambios pendientes» | `setSelected` marcaba cambios aunque la configuración fuera idéntica | Comparar la selección con las entradas activas | 6 pruebas nuevas en test-simulation; R-06 | Aprobado |
| B15 | 06 | Aviso «mediumpp not supported» | Valor `precision: mediump` inválido en A-Frame | `precision: medium` | Consola limpia (E-00) | Corregido |
| B16 | 05 | Modo sustentación sin equipo 3D | Al ocultar el panel izquierdo, la rejilla de 3 columnas colapsaba la central | Rejilla de 2 columnas en sustentación | U-sust | Aprobado |
| B17 | 05 | Móvil: desplazamiento horizontal y pestaña «Más» inaccesible desde Gráficas | La columna de la rejilla crecía al ancho mínimo del gráfico (487 px en una pantalla de 390 px) | `grid-template-columns: minmax(0,1fr)` | U-movil_*, U-tabs | Aprobado |
| B18 | 04 | Etiquetas 3D recortadas en la cámara científica | Los sprites se renderizaban en ambas cámaras | Etiquetas en la capa 1 (solo cámara principal); P1–P5 en ambas | Captura | Corregido |
| B19 | 10 | Centro QR incompleto según §86; descarga «PNG» que en realidad era GIF | Implementación inicial parcial | Aviso «URL pública pendiente de configuración», copiar, PNG real, imprimir, compatibilidad | A-86 (decodificación del QR) | Aprobado |
| B20 | 09 | La evidencia contaba como visibles las partículas ocultas en el lecho | Error en el script de prueba | Contar las ocultas por escala 0 | V-final | Corregido |
| B22 | 09 | Error «Cannot access 'LAYER_NAMES' before initialization» al volver de RA | Si la escena ya estaba cargada, `onSceneReady` se ejecutaba antes de definir una constante (zona muerta temporal) | Llamada diferida con `queueMicrotask` | E-00 (consola limpia en toda la sesión, incluido el regreso de RA) | Corregido |
| B21 | 10 | Dos párrafos del manual quedaron en inglés y un dígito de Re_S era incorrecto | Error de redacción | Traducción y corrección (0.128879) | Contraste con el motor | Corregido |

## C. Pruebas no realizadas (no se declaran aprobadas)

- RA en teléfono real (Android/iOS) con marcador impreso: permisos, detección, estabilidad, pérdida y recuperación, liberación de la cámara.
- Funcionamiento en GitHub Pages bajo HTTPS (no se publicó).
- FPS en un teléfono de gama media.
- Legibilidad en Video Beam.
- QR con la URL real.
- Validación experimental contra una prueba de probeta.
