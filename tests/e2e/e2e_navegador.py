#!/usr/bin/env python3
"""
SEDIMENT LAB — SD-101 · Pruebas de integración en navegador (Fase 08/09).

Ejecuta, en Chrome/Chromium sin interfaz (Playwright), las pruebas automatizables de:
  §81 controles · §82 visuales (comprobaciones numéricas sobre la escena) · §69 interfaz adaptable
  §64–§67 RA con cámara SIMULADA (video del marcador Hiro inyectado como cámara falsa).

No sustituye las pruebas manuales en dispositivo físico (§83): esas quedan PENDIENTES.

Uso:
  pip install playwright pillow   (y ffmpeg en el PATH para las pruebas de RA)
  python3 -m http.server 8765      (desde la carpeta app/)
  python3 tests/e2e/e2e_navegador.py --url http://localhost:8765 --chrome /usr/bin/google-chrome
Salida: tests/e2e/RESULTADOS_E2E.json y capturas en tests/e2e/capturas/
"""
import argparse, asyncio, json, os, shutil, subprocess, sys, tempfile, time, platform
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.abspath(os.path.join(HERE, '..', '..'))
SHOTS = os.path.join(HERE, 'capturas')
RESULTS = []


def rec(rid, req, desc, ok, evidence, state=None):
    RESULTS.append({'id': rid, 'requisito': req, 'descripcion': desc,
                    'estado': state or ('APROBADO' if ok else 'FALLIDO'), 'evidencia': evidence})
    print(f"  {'OK   ' if (state or ('APROBADO' if ok else 'FALLIDO')) == 'APROBADO' else (state or 'FALLA')} {rid} {desc} — {evidence}")


SNAP = """(()=>{const s=SD101App.sim.snapshot();return {st:s.status,t:s.t,zi:s.state?s.state.zi:null,hb:s.state?s.state.hb:null,
  pend:s.pendingChanges,tf:s.design&&s.design.times?s.design.times.tf:null,run:s.runId,pb:s.playback}})()"""


def make_marker_videos(tmp):
    """Genera videos Y4M con el marcador Hiro oficial (vendor/) para la cámara falsa de Chrome."""
    if not shutil.which('ffmpeg'):
        return None
    from PIL import Image
    import numpy as np
    hiro = Image.open(os.path.join(APP, 'vendor/arjs-3.4.5/data/images/hiro.png')).convert('RGB').resize((400, 400))
    W, H = 640, 480
    dst = [(250, 330), (390, 330), (450, 440), (190, 440)]  # marcador «sobre la mesa» (perspectiva)
    src = [(0, 0), (400, 0), (400, 400), (0, 400)]
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); B.append(v)
    c = tuple(np.linalg.solve(np.array(A, float), np.array(B, float)))
    bgc = (200, 190, 175)
    frame = Image.new('RGB', (W, H), bgc)
    warped = hiro.transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC, fillcolor=bgc)
    mask = Image.new('L', (400, 400), 255).transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC, fillcolor=0)
    frame.paste(warped, (0, 0), mask)
    fm = os.path.join(tmp, 'marker.png'); frame.save(fm)
    blank = os.path.join(tmp, 'blank.png'); Image.new('RGB', (W, H), bgc).save(blank)
    out = os.path.join(tmp, 'hiro_on_off_on.y4m')
    # 8 s con marcador → 4 s sin marcador → 30 s con marcador (prueba de pérdida y recuperación)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-t', '8', '-i', fm, '-loop', '1', '-t', '4', '-i', blank,
                    '-loop', '1', '-t', '30', '-i', fm, '-filter_complex', '[0][1][2]concat=n=3:v=1:a=0,fps=15,format=yuv420p', out], check=True)
    return out


async def main(args):
    from playwright.async_api import async_playwright
    os.makedirs(SHOTS, exist_ok=True)
    base = args.url.rstrip('/')
    gl = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    errors = []
    async with async_playwright() as p:
        launch = dict(args=gl)
        if args.chrome: launch['executable_path'] = args.chrome
        b = await p.chromium.launch(**launch)
        browser_version = b.version
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        external = []
        pg.on('pageerror', lambda e: errors.append(f'index: {e}'))
        pg.on('console', lambda m: errors.append(f'index console.error: {m.text}') if m.type == 'error' else None)
        pg.on('request', lambda r: external.append(r.url) if not r.url.startswith(base) and not r.url.startswith(('data:', 'blob:')) else None)
        await pg.goto(base + '/index.html'); await pg.wait_for_timeout(3000)
        S = lambda: pg.evaluate(SNAP)

        print('§81 Controles')
        s0 = await S()
        rec('C-00', '§81', 'Carga inicial: estado LISTO, t = 0, zi = H0', s0['st'] == 'LISTO' and s0['t'] == 0 and abs(s0['zi'] - 0.5) < 1e-15, json.dumps(s0))
        await pg.click('#bStart'); await pg.wait_for_timeout(1500); s1 = await S()
        rec('C-01', '§81', 'Iniciar: EJECUTANDO y t avanza', s1['st'] == 'EJECUTANDO' and s1['t'] > 0, f"t={s1['t']:.4f} s")
        await pg.click('#bPause'); a = await S(); await pg.wait_for_timeout(1200); b2 = await S()
        rec('C-02', '§81', 'Pausar congela la dinámica (t y zi constantes 1.2 s)', a['st'] == 'PAUSADO' and a['t'] == b2['t'] and a['zi'] == b2['zi'], f"t={a['t']:.6f} → {b2['t']:.6f}")
        t_before = time.time(); await pg.click('#bResume'); r = await S(); dt_wall = time.time() - t_before
        rec('C-03', '§81', 'Reanudar sin salto (Δt ≤ factor·Δt_real)', r['st'] == 'EJECUTANDO' and 0 <= r['t'] - b2['t'] <= r['pb'] * dt_wall + 0.05, f"Δt_sim={r['t'] - b2['t']:.4f} s; Δt_real={dt_wall:.3f} s")
        await pg.wait_for_timeout(500); await pg.click('#bStop'); st1 = await S(); await pg.wait_for_timeout(600); st2 = await S()
        rec('C-04', '§81', 'Detener conserva el estado', st1['st'] == 'DETENIDO' and st1['t'] == st2['t'] and st1['t'] > 0, f"t={st1['t']:.4f} s")
        await pg.click('#bReset'); rs = await S()
        rec('C-05', '§81', 'Reiniciar recupera el estado inicial', rs['st'] == 'LISTO' and rs['t'] == 0 and rs['zi'] == 0.5, json.dumps(rs))
        await pg.evaluate("SD101App.sim.setSelected({dp: 80e-6})")
        await pg.click('#btnNominal'); await pg.wait_for_timeout(300); n = await S()
        rec('C-06', '§81', 'Restaurar nominal reproduce tf del Excel (225.761691878656 s)', abs(n['tf'] - 225.761691878656) <= 1e-9 * 225.76, f"tf={n['tf']!r}")
        await pg.click('#bStep'); stp = await S()
        rec('C-07', '§81', 'Avanzar un paso = tf/100', abs(stp['t'] - stp['tf'] / 100) < 1e-12 and stp['st'] == 'PAUSADO', f"t={stp['t']!r}")
        await pg.click('button[data-q="0.5"]'); await pg.wait_for_timeout(200)
        chk = await pg.evaluate("""(()=>{const s=SD101App.sim.snapshot();const e=SD101Physics.calculateStateAtTime(s.design,s.t);return {t:s.t,zi:s.state.zi,ziRef:e.zi,hb:s.state.hb,hbRef:e.hb}})()""")
        rec('C-08', '§81', 'Barra temporal consulta estados calculados (50 %)', chk['zi'] == chk['ziRef'] and chk['hb'] == chk['hbRef'], json.dumps(chk))
        pb = await pg.evaluate("""(()=>{const sim=SD101App.sim;const out=[];for(const f of [0.5,1,10,50]){sim.setPlayback(f);const s=sim.snapshot();out.push([f,s.design.times.tf,SD101Physics.calculateStateAtTime(s.design,100).zi]);}sim.setPlayback(1);return out})()""")
        rec('C-09', '§81', 'Cambiar la velocidad de reproducción no altera la física', len({(x[1], x[2]) for x in pb}) == 1, json.dumps(pb))
        before = await S()
        await pg.evaluate("""(()=>{const o=document.querySelector('#cam').components['sd-orbit'];for(const v of ['frontal','lateral','superior','isometrica','interior'])o.setView(v);o.zoom(0.5);o.reset();
          const m=document.querySelector('#model');for(const q of ['bajo','alto','medio'])m.setAttribute('sd101-model','quality',q);for(const md of ['exterior','corte','interior'])m.setAttribute('sd101-model','mode',md);})()""")
        await pg.wait_for_timeout(400); after = await S()
        rec('C-10', '§81/§74', 'Cámaras, calidad y modo de corte no alteran resultados', before == after, f"antes={before} después={after}")
        tm = await S()
        for m in ['diseno', 'comparador', 'graficas', 'balances', 'fuerzas', 'validacion', 'fundamentos', 'qr', 'simulacion']:
            await pg.evaluate(f"SD101App.openModule('{m}')"); await pg.wait_for_timeout(250)
        tm2 = await S()
        rec('C-11', '§81', 'Cambiar de módulo (9 módulos) no pierde el estado', tm == tm2, f"{tm} → {tm2}")
        await pg.click('#bResume'); await pg.wait_for_timeout(300)
        act = await S()
        await pg.evaluate("SD101App.sim.setSelected({dp: 100e-6})"); ch = await S()
        rec('C-12', '§81', 'Cambiar parámetros no modifica la corrida activa (pausa + cambios pendientes)', ch['tf'] == act['tf'] and ch['pend'] is True and ch['st'] == 'PAUSADO', json.dumps(ch))
        await pg.click('#btnNominal'); await pg.click('#bReset')
        inv = await pg.evaluate("""(()=>{const sim=SD101App.sim;sim.setSelected({fluidMode:'personalizado',rhoP:900,rhoF:997});sim.reset();const r=sim.start();const s=sim.snapshot();const o={ret:r,st:s.status,t:s.t};sim.restoreNominal();sim.reset();return o})()""")
        rec('C-13', '§81', 'Configuración inválida (ρp < ρf) bloquea el inicio', inv['st'] in ('ERROR', 'LISTO') and inv['t'] == 0, json.dumps(inv))

        print('§82 Visual (comprobaciones numéricas sobre la escena)')
        await pg.evaluate("SD101App.openModule('simulacion')")
        for frac, tag in [(0, 'inicio'), (0.5, 'mitad'), (1.0, 'final')]:
            await pg.evaluate(f"(()=>{{const s=SD101App.sim;const d=s.designActive;s.seek({frac}*d.times.tf)}})()"); await pg.wait_for_timeout(700)
            v = await pg.evaluate("""(()=>{const m=document.querySelector('#model').components['sd101-model'];const g=m.g;const s=SD101App.sim.snapshot();const d=s.design;
              const R=d.inputs.D/2,H0=d.inputs.H0;const M=new THREE.Matrix4(),P=new THREE.Vector3(),Sc=new THREE.Vector3();let out=0,maxr=0,below=0,above=0,vis=0,hid=0;
              for(let i=0;i<g.particles.count;i++){g.particles.getMatrixAt(i,M);Sc.setFromMatrixScale(M);if(Sc.x===0){hid++;continue;}P.setFromMatrixPosition(M);vis++;const r=Math.hypot(P.x,P.z);maxr=Math.max(maxr,r);if(r+0.0011>R+1e-9)out++;if(P.y<-1e-9)below++;if(P.y>H0+1e-9)above++;}
              return {zi:s.state.zi,ifaceY:g.iface.position.y,surfY:g.surface.position.y,H0,bedY:g.bedRing.position.y,hb:s.state.hb,vis,ocultasEnLecho:hid,out,below,above,maxr,R,st:s.status}})()""")
            await pg.screenshot(path=os.path.join(SHOTS, f'escena_{tag}.png'))
            rec(f'V-{tag}', '§82', f'Estado {tag}: interfase y lecho en su posición, superficie constante, ninguna partícula atraviesa paredes',
                v['ifaceY'] == v['zi'] and v['surfY'] == v['H0'] and v['bedY'] == v['hb'] and v['out'] == 0 and v['below'] == 0 and v['above'] == 0,
                json.dumps(v) + f"; captura capturas/escena_{tag}.png")
        lupa = await pg.evaluate("(()=>{const c=document.querySelector('#model').components['sd-sci-cam'];return c.info?{mag:c.info.mag,regionH:c.info.regionH,y:c.info.yTarget}:null})()")
        rec('V-lupa', '§82', 'Cámara científica con escala declarada (aumento y región observada)', bool(lupa) and lupa['mag'] > 0 and lupa['regionH'] > 0, json.dumps(lupa))
        await pg.click('#bReset')

        print('§40 §56 §57 Herramientas')
        await pg.evaluate("SD101App.openModule('simulacion')"); await pg.click('#bReset')
        await pg.fill('#mt1', '10'); await pg.fill('#mt2', '100'); await pg.click('#mtGo')
        mt = await pg.evaluate("document.querySelector('#mtOut').textContent")
        import re as _re
        mm = _re.search(r'w medida = ([0-9.]+) mm/s · w del modelo = ([0-9.]+) mm/s', mt)
        rec('H-40', '§40', 'Herramienta de medición: w = −Δzi/Δt coincide con w del modelo (t₁ = 10 s, t₂ = 100 s)', bool(mm) and mm.group(1) == mm.group(2), mt[:160])
        ex = await pg.evaluate("""(()=>{const A=SD101App,P=SD101Physics,out=[];for(const e of A.experiences){if(e.id==='personalizada')continue;A.loadExperience(e.id);
          if(e.cmp){const a=P.computeDesign(P.makeInputs(e.cmp[0])),b=P.computeDesign(P.makeInputs(e.cmp[1]));out.push({id:e.id,cmp:true,ok:A.Cmp.A.times.tf===a.times.tf&&A.Cmp.B.times.tf===b.times.tf,tfA:A.Cmp.A.times.tf,tfB:A.Cmp.B.times.tf});A.openModule('simulacion');}
          else{const d=A.sim.designActive,ref=P.computeDesign(P.makeInputs(e.cfg));out.push({id:e.id,ok:d.canRun&&d.times.tf===ref.times.tf&&A.sim.status==='LISTO',tf:d.times.tf,mode:d.mode});}}
          A.sim.restoreNominal();A.sim.reset();return out})()""")
        rec('H-56', '§56', '10 experiencias preconfiguradas cargan la configuración exacta (7 directas + 3 en el comparador)', len(ex) == 10 and all(x['ok'] for x in ex), json.dumps(ex))
        cm = await pg.evaluate("""(async()=>{const A=SD101App,P=SD101Physics;A.openModule('comparador');A.Cmp.load({}, {alpha0:0.05},'prueba');const C=A.Cmp;
          C.run=false;C.t=150;C.draw();const s1=document.querySelector('#cT').textContent;
          const a=P.calculateStateAtTime(C.A,C.t),b=P.calculateStateAtTime(C.B,C.t);
          C.t=240;C.draw();const a2=P.calculateStateAtTime(C.A,C.t),b2=P.calculateStateAtTime(C.B,C.t);
          C.t=0;C.speed=10;C.last=performance.now();C.run=true;const r0=performance.now();await new Promise(r=>setTimeout(r,1000));const dt=(performance.now()-r0)/1000;const tt=C.t;C.run=false;
          A.openModule('simulacion');
          return {etiqueta:s1,ziA150:a.zi,ziB150:b.zi,estadoA240:a2.status,estadoB240:b2.status,tfA:C.A.times.tf,tfB:C.B.times.tf,tTras1s:tt,dtReal:dt}})()""")
        rec('H-57', '§57', 'Comparador con reloj común: un solo t para A y B; A termina antes (225.8 s) y conserva su estado final mientras B sigue',
            cm['etiqueta'] == 't = 150.00 s' and cm['estadoA240'] == 'FINALIZADO' and cm['estadoB240'] == 'SEDIMENTANDO' and cm['ziA150'] < cm['ziB150'] and 0 < cm['tTras1s'] <= 10 * cm['dtReal'] + 0.5,
            json.dumps(cm))

        print('§69/§70 Interfaz adaptable y sustentación')
        await pg.click('#bStart'); await pg.wait_for_timeout(400); await pg.click('#bPause'); keep = await S()
        for (w, h, name) in [(1440, 900, 'escritorio'), (1024, 768, 'portatil'), (768, 1024, 'tableta'), (390, 844, 'movil_vertical'), (844, 390, 'movil_horizontal')]:
            await pg.set_viewport_size({'width': w, 'height': h}); await pg.wait_for_timeout(600)
            o = await pg.evaluate("({sw:document.documentElement.scrollWidth,iw:innerWidth,sh:document.documentElement.scrollHeight,ih:innerHeight})")
            k2 = await S()
            await pg.screenshot(path=os.path.join(SHOTS, f'vista_{name}.png'))
            rec(f'U-{name}', '§69', f'{name} {w}×{h}: sin desplazamiento horizontal ni pérdida de estado', o['sw'] <= o['iw'] and o['sh'] <= o['ih'] and k2 == keep, json.dumps(o))
        await pg.set_viewport_size({'width': 390, 'height': 844})
        tabs_ok = True
        for t in ['simular', 'parametros', 'resultados', 'graficas', 'mas', 'simular']:
            try:
                await pg.click(f'button[data-tab="{t}"]', timeout=4000)
            except Exception:
                tabs_ok = False
        rec('U-tabs', '§69', 'Pestañas inferiores Simular/Parámetros/Resultados/Gráficas/Más accesibles en móvil', tabs_ok, 'clic en las 5 pestañas')
        await pg.set_viewport_size({'width': 1280, 'height': 720}); await pg.wait_for_timeout(300)
        await pg.click('#btnSust'); await pg.wait_for_timeout(500)
        await pg.evaluate("!document.querySelector('#modal').hidden && document.querySelector('.modal-x').click()")
        await pg.wait_for_timeout(500)
        su = await pg.evaluate("""(()=>{const c=document.querySelector('#center').getBoundingClientRect();const p=document.querySelector('#bPause').getBoundingClientRect();return {w:c.width,h:c.height,pause:p.width>0,sust:document.body.classList.contains('sust')}})()""")
        await pg.screenshot(path=os.path.join(SHOTS, 'modo_sustentacion.png'))
        rec('U-sust', '§70', 'Modo sustentación: equipo maximizado (≥ 60 % del ancho) y pausa visible', su['sust'] and su['w'] >= 0.6 * 1280 and su['pause'], json.dumps(su))
        await pg.click('#btnSust')

        print('§72 API')
        api = await pg.evaluate("""(()=>{const A=SD101App,P=SD101Physics,S=SD101Simulation,V=SD101Validation;const need={P:['validateInputs','calculateGeometry','calculateParticleProperties','calculateForces','calculateStokesVelocity','solveTerminalVelocity','calculateRichardsonZaki','calculateSettlingTimes','calculateStateAtTime','calculateMassBalances','calculateParticlePosition','generateSensitivityCurves'],
          S:['generateTimeSeries'],A:['updateScene','updateInterfaceTracking','updateParticleTracking','updateIndicators','updateCharts','startSimulation','pauseSimulation','resumeSimulation','stopSimulation','resetSimulation','enterAR','runValidationTests','exportCSV']};
          const miss=[];for(const k of need.P)if(typeof P[k]!=='function')miss.push(k);for(const k of need.S)if(typeof S[k]!=='function')miss.push(k);for(const k of need.A)if(typeof A[k]!=='function')miss.push(k);
          const csv=A.exportCSV('resultados','es');return {miss,csvLen:csv.length,bom:csv.charCodeAt(0)===0xFEFF}})()""")
        rec('A-72', '§72', 'Funciones equivalentes de §72 disponibles (exitAR en ar.html)', not api['miss'] and api['bom'], json.dumps(api))
        val = await pg.evaluate("(()=>{const r=SD101App.runValidationTests();const c={};r.forEach(x=>c[x.state]=(c[x.state]||0)+1);return c})()")
        rec('A-84', '§84', 'Panel de validación en el navegador sin pruebas FALLIDO', val.get('FALLIDO', 0) == 0 and val.get('APROBADO', 0) > 0, json.dumps(val))
        await pg.evaluate("SD101App.openModule('qr')"); await pg.wait_for_timeout(300)
        q0 = await pg.evaluate("document.querySelector('#qrStatus').textContent")
        await pg.fill('#qrUrl', 'https://ejemplo.invalid/sd101/'); await pg.click('#qrGo'); await pg.wait_for_timeout(200)
        q1 = await pg.evaluate("!!document.querySelector('#qrOut img')")
        await pg.check('#qrOk'); await pg.click('#qrGo'); await pg.wait_for_timeout(300)
        src = await pg.evaluate("(document.querySelector('#qrOut img')||{}).src||''")
        decoded = None
        try:
            import base64, io, zxingcpp
            from PIL import Image
            im = Image.open(io.BytesIO(base64.b64decode(src.split(',', 1)[1])))
            res = zxingcpp.read_barcodes(im); decoded = res[0].text if res else None
        except Exception as e:
            decoded = f'(no decodificado: {e.__class__.__name__})'
        rec('A-86', '§86/§68', 'Centro QR: «URL pública pendiente de configuración», sin QR sin confirmación, PNG con la URL exacta',
            q0.strip() == 'URL pública pendiente de configuración' and not q1 and src.startswith('data:image/png') and decoded == 'https://ejemplo.invalid/sd101/',
            json.dumps({'estadoInicial': q0, 'qrSinConfirmar': q1, 'decodificado': decoded, 'nota': 'URL de prueba .invalid; no es la URL pública'}))
        await pg.evaluate("SD101App.openModule('simulacion')")
        rec('A-71', '§71', 'Sin solicitudes a dominios externos (todo local, versiones fijadas)', not external, json.dumps(external[:5]))
        await pg.close()

        # ---------------- RA con cámara simulada ----------------
        print('§64–§67 RA (cámara simulada; no equivale a prueba en dispositivo)')
        tmp = tempfile.mkdtemp()
        video = None
        try:
            video = make_marker_videos(tmp)
        except Exception as e:
            print('  no se pudo generar el video:', e)
        await b.close()
        if not video:
            for rid in ['R-01', 'R-02', 'R-03', 'R-04', 'R-05']:
                rec(rid, '§83', 'RA con cámara simulada', False, 'ffmpeg/Pillow no disponibles', state='NO EJECUTADA')
        else:
            b = await p.chromium.launch(**{**launch, 'args': gl + ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', f'--use-file-for-fake-video-capture={video}']})
            ctx = await b.new_context(viewport={'width': 900, 'height': 700}, permissions=['camera'])
            pg = await ctx.new_page()
            pg.on('pageerror', lambda e: errors.append(f'ar: {e}'))
            await pg.goto(base + '/index.html'); await pg.wait_for_timeout(2500)
            await pg.click('button[data-q="0.25"]'); t0 = await pg.evaluate("SD101App.sim.tSim")
            await pg.click('#btnAR'); await pg.wait_for_timeout(2500)
            tr = await pg.evaluate("({t:SD101AR.sim.tSim,s:SD101AR.sim.status,p:SD101AR.sim.pendingChanges,cam:SD101AR.state.camera})")
            rec('R-01', '§67', 'Entrada a RA conserva configuración y t; la cámara no se abre antes del botón', tr['t'] == t0 and tr['s'] == 'PAUSADO' and not tr['p'] and tr['cam'] == 'inactiva', json.dumps(tr))
            await pg.click('#bActivate')
            found = None
            for i in range(40):
                await pg.wait_for_timeout(250)
                stt = await pg.evaluate("SD101AR.state")
                if stt['marker'] == 'detectado': found = i * 0.25; break
            await pg.wait_for_timeout(600)
            await pg.screenshot(path=os.path.join(SHOTS, 'ra_marcador_detectado.png'))
            rec('R-02', '§64', 'Cámara activa y marcador Hiro detectado (video simulado)', found is not None, f'detectado a {found} s; captura capturas/ra_marcador_detectado.png')
            await pg.click('#bResume'); await pg.wait_for_timeout(800)
            run = await pg.evaluate("({s:SD101AR.sim.status,t:SD101AR.sim.tSim})")
            rec('R-03', '§65', 'Animación y reloj en RA (reanudar desde t guardado)', run['s'] == 'EJECUTANDO' and run['t'] > t0, json.dumps(run))
            lost = None
            for i in range(60):
                await pg.wait_for_timeout(250)
                stt = await pg.evaluate("SD101AR.state")
                if stt['marker'] == 'no detectado':
                    lost = await pg.evaluate("({s:SD101AR.sim.status,msg:!document.querySelector('#lostMsg').hidden})"); break
            rec('R-04', '§66', 'Pérdida del marcador: pausa y aviso', bool(lost) and lost['s'] == 'PAUSADO' and lost['msg'], json.dumps(lost))
            ref = None
            for i in range(60):
                await pg.wait_for_timeout(250)
                stt = await pg.evaluate("SD101AR.state")
                if stt['marker'] == 'detectado':
                    await pg.wait_for_timeout(800); ref = await pg.evaluate("({s:SD101AR.sim.status})"); break
            rec('R-05', '§66', 'Recuperación del marcador sin reanudación automática', bool(ref) and ref['s'] == 'PAUSADO', json.dumps(ref))
            tb = await pg.evaluate("SD101AR.sim.tSim")
            await pg.click('#bExit'); await pg.wait_for_timeout(2500)
            back = await pg.evaluate("({t:SD101App.sim.tSim,s:SD101App.sim.status,p:SD101App.sim.pendingChanges})")
            rec('R-06', '§67', 'Salida de RA: vuelve al simulador con el mismo t, en pausa, sin cambios pendientes', back['t'] == tb and back['s'] == 'PAUSADO' and not back['p'], json.dumps(back))
            await b.close()
        shutil.rmtree(tmp, ignore_errors=True)

    rec('E-00', 'general', 'Sin errores de JavaScript ni console.error en toda la sesión', not errors, json.dumps(errors[:5]))
    manual = [('M-RA-01', 'Permisos de cámara en teléfono real (Android/iOS)'), ('M-RA-02', 'Estabilidad del anclaje con marcador impreso e iluminación real'),
              ('M-RA-03', 'Liberación de cámara al salir (indicador del sistema operativo)'), ('M-RA-04', 'Funcionamiento bajo HTTPS en GitHub Pages'),
              ('M-RA-05', 'Rendimiento (FPS) en teléfono de gama media'), ('M-VB-01', 'Legibilidad en Video Beam (modo sustentación)'),
              ('M-QR-01', 'QR generado con la URL real publicada abre el simulador')]
    for rid, d in manual:
        rec(rid, '§83/§70', d, False, 'Requiere dispositivo físico o publicación; no ejecutada en este entorno', state='PENDIENTE')
    summary = {}
    for r in RESULTS: summary[r['estado']] = summary.get(r['estado'], 0) + 1
    out = {'fecha': datetime.now(timezone.utc).isoformat(), 'navegador': f'Chromium {browser_version} (sin interfaz, WebGL por SwiftShader)',
           'sistema': platform.platform(), 'url': base, 'resumen': summary, 'resultados': RESULTS,
           'nota': 'WebGL por software: los tiempos y FPS no representan dispositivos reales. La RA se probó con cámara simulada (video del marcador Hiro oficial).'}
    with open(os.path.join(HERE, 'RESULTADOS_E2E.json'), 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)
    print('\nResumen:', summary)
    return 1 if summary.get('FALLIDO') else 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://localhost:8765')
    ap.add_argument('--chrome', default=None, help='ruta del ejecutable de Chrome/Chromium (opcional)')
    sys.exit(asyncio.run(main(ap.parse_args())))
