# SEDIMENT LAB — SD-101

Simulador científico e interactivo de **sedimentación gravitacional discontinua** con vista 3D y realidad aumentada (marcador Hiro).
Mecánica de Fluidos II · Ingeniería Química · Universidad del Atlántico (2026-2).

Versión: **1.0.0-rc1** (candidata). La aprobación final corresponde al equipo; las pruebas en dispositivo físico están **pendientes** (ver «Estado de verificación»).

> **No está publicado.** Este paquete no se ha subido a GitHub Pages y no existe todavía una URL pública ni un QR definitivo.

---

## 1. Ejecutar en el computador (servidor estático local)

La aplicación es un sitio estático: no necesita backend ni compilación. Hace falta un servidor local porque los navegadores no permiten la cámara ni algunos recursos desde `file://`.

```bash
# desde esta carpeta (la que contiene index.html)
python3 -m http.server 8000
# abrir en el navegador:
http://localhost:8000/index.html
```

Alternativas: `npx http-server -p 8000`, o la extensión «Live Server» de VS Code.
En `localhost` la cámara también funciona (contexto seguro), así que la RA se puede probar con la webcam del computador.

## 2. Estructura del proyecto

| Ruta | Propósito |
|---|---|
| `index.html` | Punto de entrada: simulador 3D, instrumentación, módulos. |
| `ar.html` | Vista de realidad aumentada con marcador Hiro (se abre desde el botón «RA Hiro»). |
| `css/styles.css`, `css/ar.css` | Estilos (paleta §42, escritorio / móvil / sustentación; HUD de RA). |
| `js/config.js` | Condiciones nominales, constantes de modelo, rangos, unidades, tolerancias y referencias (§10, §49, §79). |
| `js/physics.js` | **Motor matemático único** (funciones puras, sin DOM): validación, geometría, fuerzas, Stokes, Schiller–Naumann, Arquímedes, criterio K de McCabe, Richardson–Zaki, tiempos, estado temporal, balances, sensibilidad. |
| `js/simulation.js` | **Reloj único** y estado central: LISTO / EJECUTANDO / PAUSADO / DETENIDO / FINALIZADO / ERROR, velocidad de reproducción, partículas representativas y trazadoras P1–P5, malla de 101 estados. |
| `js/scene.js` | Componentes A-Frame: equipo SD-101 procedural, zonas, partículas instanciadas, capas, cámara orbital, cámara científica (seguimiento de interfase). |
| `js/charts.js` | Gráficas en Canvas (ejes, leyenda, zoom, PNG/CSV). |
| `js/export.js` | CSV compatible con Excel (formato «es» `;` `,` y «int» `,` `.`, con BOM) y configuraciones JSON. |
| `js/validation.js` | Panel de validación ejecutable en el navegador (§84). |
| `js/data/excel-states.js` | 101 estados de referencia del Excel recalculado (solo para validación). |
| `js/ui.js` | Interfaz: controles, instrumentación, módulos (Diseño, Comparador, Gráficas, Balances, Fuerzas, Validación, Fundamentos, Acceso QR), modo sustentación, experiencia guiada. |
| `js/ar.js` | Lógica de RA: activación explícita de cámara, marcador, pérdida → pausa, salida con liberación de cámara. |
| `vendor/` | Dependencias **locales con versión fijada** (ver §4). |
| `tests/` | Pruebas: `run-tests.js` (Node, sin DOM) y `e2e/e2e_navegador.py` (Chrome sin interfaz). |
| `docs/` | Manual técnico, bitácora de co-creación, resultados nominales de referencia. |
| `assets/logo.svg` | Logotipo original. |

## 3. Uso rápido

1. Elija el tipo de sedimentación (I · Libre / III · Obstaculizada) y una experiencia, o ajuste los deslizadores (unidades SI mostradas).
2. **INICIAR**, **PAUSAR**, **REANUDAR**, **DETENER**, **REINICIAR**, **AVANZAR UN PASO** (tf/100), barra temporal e «Ir a 0–100 %».
3. La velocidad de reproducción (0.5×–50×) cambia solo cuánto tiempo simulado transcurre por segundo real; **no cambia la física**.
4. Si modifica parámetros con una corrida activa, la corrida queda en pausa y sin cambios; las lecturas «Predicción» muestran la nueva configuración hasta que pulse «Aplicar configuración».
5. «Sustentación» maximiza el equipo para Video Beam; «?» abre la ayuda y la experiencia guiada opcional.

## 4. Dependencias (copias locales, sin CDN)

| Biblioteca | Versión | Uso |
|---|---|---|
| A-Frame | 1.3.0 (incluye Three.js r137 de supermedium) | Escena 3D / WebGL |
| AR.js (build A-Frame) | 3.4.5 | Seguimiento del marcador Hiro; usa el `THREE` de A-Frame (**un solo Three.js**) |
| KaTeX | 0.16.11 | Ecuaciones |
| qrcode-generator | 1.4.4 | Código QR (solo con URL real confirmada) |

El patrón `patt.hiro`, los parámetros de cámara `camera_para.dat` y la imagen del marcador oficial vienen del repositorio AR-js-org/AR.js, etiqueta 3.4.5 (`vendor/arjs-3.4.5/data/`). Las licencias están en cada carpeta.

## 5. Pruebas

```bash
# Motor físico, reloj, exportación y panel de validación (Node ≥ 16, sin dependencias)
node tests/run-tests.js                    # → 296 pruebas
node tests/run-tests.js --json salida.json

# Integración en navegador (requiere: pip install playwright pillow zxing-cpp; ffmpeg para RA)
python3 -m http.server 8765 &
python3 tests/e2e/e2e_navegador.py --url http://localhost:8765 --chrome /ruta/a/chrome
```

Resultados de la última ejecución: `tests/RESULTADOS_PRUEBAS_NODE.json`, `tests/e2e/RESULTADOS_E2E.json` y capturas en `tests/e2e/capturas/`.

## 6. Publicar en GitHub Pages (instrucciones; **no realizado**)

1. **Crear el repositorio**: en github.com → *New repository* → nombre, por ejemplo `sediment-lab-sd101` → *Public* (GitHub Pages gratuito requiere repositorio público en cuentas personales gratuitas).
2. **Cargar los archivos**: suba el **contenido** de esta carpeta (que `index.html` quede en la raíz del repositorio), por ejemplo con *Add file → Upload files*, o con git:
   ```bash
   git init && git add . && git commit -m "SEDIMENT LAB SD-101 v1.0.0-rc1"
   git branch -M main
   git remote add origin https://github.com/<usuario>/<repositorio>.git
   git push -u origin main
   ```
3. **Configurar Pages**: *Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save*.
4. **Obtener la URL pública**: tras uno o dos minutos, la misma página muestra «Your site is live at `https://<usuario>.github.io/<repositorio>/`».
5. **Verificar HTTPS**: en *Settings → Pages* marque *Enforce HTTPS* (activo por defecto en `github.io`). La dirección debe empezar por `https://`.
6. **Abrir en el computador**: visite la URL; compruebe que el panel «Validación» muestre 0 pruebas fallidas.
7. **Abrir en el celular**: escriba la URL o use el QR (paso 10).
8. **Permisos de cámara**: pulse «RA Hiro» → «Activar cámara» → *Permitir*. Si se negó: Chrome Android → candado de la barra → Permisos → Cámara; Safari iOS → «aA» → Configuración del sitio web → Cámara.
9. **Probar el marcador Hiro**: imprima `vendor/arjs-3.4.5/data/images/hiro.png` en blanco y negro (8–12 cm, borde blanco amplio, papel mate, buena luz sin reflejos) y apunte la cámara a 20–60 cm.
10. **Generar el QR definitivo**: en el módulo «Acceso QR», pegue la URL real (o «Usar esta URL» cuando ya esté abierta desde GitHub Pages), marque la confirmación y pulse «Generar QR»; luego «Descargar QR (PNG)» o «Imprimir QR». Mientras no se haga, el módulo muestra «URL pública pendiente de configuración».
11. **Video Beam**: abra la URL en el computador conectado al proyector y active «Sustentación».

Todas las rutas del proyecto son relativas, así que funciona igual en `localhost` y en `https://<usuario>.github.io/<repositorio>/`.

## 7. Estado de verificación (resumen)

- **Ejecutado y aprobado**: 296/296 pruebas Node (motor, reloj, exportación, panel de validación); 39/39 pruebas automáticas de navegador (controles §81, herramientas §40/§56/§57, comprobaciones visuales numéricas §82, interfaz adaptable §69, sustentación §70, API §72, QR §86, sin solicitudes externas, RA con **cámara simulada** §64–§67).
- **Pendiente (requiere dispositivo físico o publicación)**: permisos y detección con teléfono real, estabilidad del anclaje con marcador impreso, liberación de cámara observada en el sistema operativo, HTTPS en GitHub Pages, FPS en gama media, legibilidad en Video Beam, QR con la URL real.
- **Validación experimental**: no realizada. La verificación numérica contra el Excel no equivale a validación experimental.

Detalle completo: `docs/MANUAL_TECNICO.md` §14 y la matriz de trazabilidad entregada con la fase 09.

## 8. Créditos y fuentes

Proyecto de aula, Mecánica de Fluidos II (prof. Pedro Iván Orozco Cury), Universidad del Atlántico.
Fuente principal verificada: McCabe, Smith y Harriott, *Operaciones unitarias en ingeniería química*, 7.ª ed. (caps. 7 y 29). Referencias no consultadas directamente se identifican como tales en el manual.
Desarrollo co-creado con asistencia de IA (Claude); ver `docs/BITACORA_COCREACION.md`.
