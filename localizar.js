/* Póker espejo · búsqueda automática de la mesa en la pantalla entera.
 *
 * Una vez por segundo mira toda la imagen y:
 *  1. Busca cartas boca arriba (caras blancas con valor y palo legibles).
 *  2. Las agrupa en filas: la fila de 3 a 5 cartas en el centro es la mesa;
 *     el grupo de 2 (o 4) más abajo son mis cartas.
 *  3. Con el tamaño de esas cartas busca dorsos: rectángulos del mismo tamaño
 *     que no son ni tapete ni blanco ni fondo oscuro, por encima de mis cartas.
 *     Cada grupo de dorsos es el asiento de un rival (izquierda = rival 1, derecha = rival 2).
 *  Devuelve las zonas en píxeles del vídeo; index.html las convierte y las guarda.
 */
(() => {
  'use strict';
  const R = window.Reconocer;
  const lienzo = document.createElement('canvas');
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  const lienzo2 = document.createElement('canvas');
  const ctx2 = lienzo2.getContext('2d', { willReadFrequently: true });
  const mediana = (a) => { const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };

  // Perfiles de mesas conocidas: dónde está cada zona respecto a una referencia fácil de encontrar.
  // Mesa de 3 jugadores: la referencia es el aro de la mesa; las zonas van en fracciones de su ancho y alto
  // (0,0 = esquina superior izquierda del aro; 1,1 = inferior derecha). Medido con un vídeo de ejemplo.
  const PERFIL = {
    r1c: [-0.097, -0.124, 0.071, 0.089], r1d: [-0.111, 0.137, 0.085, 0.263],
    r2c: [0.940, -0.124, 1.108, 0.089], r2d: [0.927, 0.137, 1.122, 0.263],
    mesa: [0.257, 0.263, 0.768, 0.563], yo: [0.401, 0.892, 0.606, 1.116],
  };

  // Cifras (apuestas de cada jugador y bote), en las mismas fracciones del aro.
  // Medidas con el vídeo de ejemplo (aro de 1068 × 507 px en una pantalla de 1920 × 1080).
  const CIFRAS = {
    r1: [0.050, 0.270, 0.181, 0.329], r2: [0.822, 0.270, 0.953, 0.329],
    yo: [0.504, 0.821, 0.644, 0.880], bote: [0.368, 0.203, 0.644, 0.266],
    // Fichas que le quedan a cada uno (la cifra de abajo de su placa).
    f1: [-0.082, 0.191, 0.050, 0.249], f2: [0.962, 0.191, 1.094, 0.249], fyo: [0.434, 1.211, 0.574, 1.268],
  };

  // Recuadro de abajo: «Nivel 2 · Siguiente nivel / 01:33 · 20/40 (5)» (sin margen: hay otras líneas al lado).
  const INFO = {
    nivel: [0.2697, 1.4576, 0.3464, 1.5108], tiempo: [0.2743, 1.5069, 0.3418, 1.5680], siguiente: [0.3633, 1.5069, 0.4850, 1.5680],
  };
  // Botones de acción de abajo a la derecha (solo cuando me toca): el del medio es CHECK o CALL + cifra;
  // el de la derecha, BET + cifra o RAISE A + cifra. Medidos en los dos vídeos (misma posición respecto al aro).
  // caja: la casilla con la cifra elegida para BET / RAISE (encima de los botones, a la izquierda de la barra).
  const BOTONES = { medio: [0.872, 1.42, 1.024, 1.578], derecho: [1.035, 1.42, 1.188, 1.578], caja: [0.712, 1.325, 0.832, 1.41] };
  // Marcas: dónde puede estar el botón «D» de cada jugador y la barra de tiempo bajo su placa (le toca hablar).
  const MARCAS = {
    boton: { r1: [0.0562, 0.2821, 0.0787, 0.3294], r2: [0.9288, 0.2860, 0.9513, 0.3333], yo: [0.3755, 0.9211, 0.3979, 0.9684] },
    turno: { r1: [-0.1002, 0.2426, 0.0684, 0.2663], r2: [0.9438, 0.2426, 1.1124, 0.2663], yo: [0.4148, 1.2623, 0.5927, 1.2860] },
  };

  // Placa de cada jugador: nombre (o «Time: 13» mientras le toca), VPIP (izquierda) y AF (derecha). Y el premio, sobre la mesa.
  const PLACAS = {
    nombre: { r1: [-0.092, 0.134, 0.060, 0.190], r2: [0.951, 0.134, 1.103, 0.190], yo: [0.428, 1.150, 0.580, 1.206] },
    vpip: { r1: [-0.106, 0.074, -0.052, 0.127], r2: [0.936, 0.074, 0.990, 0.127], yo: [0.414, 1.091, 0.468, 1.144] },
    af: { r1: [0.022, 0.074, 0.076, 0.127], r2: [1.062, 0.074, 1.116, 0.127], yo: [0.540, 1.091, 0.594, 1.144] },
  };
  const PREMIO = [0.40, -0.16, 0.61, -0.035];

  // Busca el aro de la mesa por su FORMA, no por su color: una banda fina y lisa, de un solo color (el que sea), que dibuja
  // un óvalo apaisado de proporciones fijas y que se distingue de lo que tiene justo por fuera y justo por dentro.
  // Devuelve la caja de referencia en píxeles de la imagen reducida, o null.
  const FORMA = 0.4843;          // alto / ancho del óvalo
  const GROSOR = 0.0325;         // grosor de la banda respecto al radio horizontal
  const CAJA = [0.9947, 0.9765, 0.0053];  // la caja de referencia de las zonas: un poco menor que el óvalo y un poco más arriba
  const SITIO = [0.4955, 0.479, 0.3615];  // dónde suele estar el óvalo en la ventana de la mesa (centro y radio), si se captura solo esa ventana
  const ANGULOS = Array.from({ length: 120 }, (_, i) => {
    const t = (2 * Math.PI * (i + 0.5)) / 120, c = Math.cos(t), s = Math.sin(t);
    const nx = c * FORMA, ny = s, l = Math.hypot(nx, ny);   // normal al óvalo en ese punto
    return { c, s: s * FORMA, nx: nx / l, ny: ny / l };
  });
  const dif = (d, k, m) => Math.max(Math.abs(d[k] - m[0]), Math.abs(d[k + 1] - m[1]), Math.abs(d[k + 2] - m[2]));

  // Nota de 0 a 1: parte del óvalo (cx, cy, a) en la que se ve la banda lisa con borde por los dos lados.
  function nota(d, W, H, e) {
    const g = GROSOR * e.a, en = (q, f) => {
      const x = Math.round(e.cx + q.c * e.a + q.nx * f * g), y = Math.round(e.cy + q.s * e.a + q.ny * f * g);
      return x < 0 || y < 0 || x >= W || y >= H ? -1 : (y * W + x) * 4;
    };
    const medios = [];
    for (const q of ANGULOS) { const k = en(q, -0.5); if (k >= 0) medios.push(k); }
    if (medios.length < 80) return { n: 0 };
    // Color de la banda: el más repetido a lo largo del óvalo.
    let color = null, mas = 0;
    for (let i = 0; i < medios.length; i += 3) {
      const m = [d[medios[i]], d[medios[i] + 1], d[medios[i] + 2]];
      let n = 0; for (const k of medios) if (dif(d, k, m) < 17) n++;
      if (n > mas) { mas = n; color = m; }
    }
    let bien = 0;
    for (const q of ANGULOS) {
      const m1 = en(q, -0.3), m2 = en(q, -0.7), fuera = en(q, 0.45), dentro = en(q, -1.45);
      if (m1 < 0 || m2 < 0 || dif(d, m1, color) >= 17 || dif(d, m2, color) >= 17) continue;
      if ((fuera < 0 || dif(d, fuera, color) > 19) && (dentro < 0 || dif(d, dentro, color) > 19)) bien++;
    }
    return { n: bien / ANGULOS.length, color };
  }

  // Ajuste fino: mide el borde de fuera en cada ángulo y encaja el óvalo por mínimos cuadrados.
  function afinar(d, W, H, e0, color) {
    let e = { ...e0 };
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const g = GROSOR * e.a, med = [];
      for (const q of ANGULOS) {
        const px = e.cx + q.c * e.a, py = e.cy + q.s * e.a;
        const val = (f) => {
          const x = Math.round(px + q.nx * f), y = Math.round(py + q.ny * f);
          return x < 0 || y < 0 || x >= W || y >= H ? 255 : dif(d, (y * W + x) * 4, color);
        };
        // Desde dentro de la banda hacia fuera, hasta que cambia el color.
        let f = -0.5 * g;
        if (val(f) > 24) continue;
        const paso = 0.5;
        while (f < 1.2 * g && val(f) <= 30) f += paso;
        if (f < 1.2 * g) med.push({ f: f - paso / 2, q });
      }
      if (med.length < 40) return e;
      const orden = med.map((m) => m.f).sort((x, y) => x - y), centro = orden[orden.length >> 1];
      const buenos = vuelta ? med.filter((m) => Math.abs(m.f - centro) < Math.max(1.5, 0.35 * g)) : med;
      // n·(dcx, dcy) + da·(n·p) = f
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0];
      for (const { f, q } of buenos) {
        const v = [q.nx, q.ny, q.nx * q.c + q.ny * q.s];
        for (let i = 0; i < 3; i++) { B[i] += v[i] * f; for (let j = 0; j < 3; j++) A[i][j] += v[i] * v[j]; }
      }
      const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      const D = det(A); if (Math.abs(D) < 1e-6) return e;
      const sol = [0, 1, 2].map((c) => det(A.map((fila, i) => fila.map((x, j) => (j === c ? B[i] : x)))) / D);
      e = { cx: e.cx + sol[0], cy: e.cy + sol[1], a: e.a + sol[2] };
    }
    return e;
  }

  // Candidatos: piezas de color liso (los píxeles vecinos se parecen) y huecas. A cada una se le encaja el óvalo;
  // vale también un trozo de aro, porque las cartas y las placas lo cortan.
  // tol: cuánto pueden cambiar dos píxeles vecinos (con poco, se separa un aro que contrasta poco con lo de al lado).
  function candidatos(d, W, H, tol) {
    const N = W * H, id = new Int32Array(N), cola = new Int32Array(N), res = [];
    const igual = (a, b) => Math.abs(d[a] - d[b]) < tol && Math.abs(d[a + 1] - d[b + 1]) < tol && Math.abs(d[a + 2] - d[b + 2]) < tol;
    let sig = 0;
    for (let i0 = 0; i0 < N; i0++) {
      if (id[i0]) continue;
      sig++; let ini = 0, fin = 0; cola[fin++] = i0; id[i0] = sig;
      const k0 = i0 * 4;
      let x0 = W, x1 = 0, y0 = H, y1 = 0;
      while (ini < fin) {
        const i = cola[ini++], x = i % W, y = (i - x) / W, k = i * 4;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        // Parecido al vecino y también al color de partida, para no colarse por los degradados.
        const prueba = (j) => { const q = j * 4; if (!id[j] && igual(k, q) && Math.abs(d[q] - d[k0]) < 2 * tol && Math.abs(d[q + 1] - d[k0 + 1]) < 2 * tol && Math.abs(d[q + 2] - d[k0 + 2]) < 2 * tol) { id[j] = sig; cola[fin++] = j; } };
        if (x > 0) prueba(i - 1); if (x < W - 1) prueba(i + 1); if (y > 0) prueba(i - W); if (y < H - 1) prueba(i + W);
      }
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      if (fin < 60 || w < 0.03 * W || h < 0.02 * H || fin / (w * h) > 0.45) continue;
      // Círculo por mínimos cuadrados con el alto estirado (el óvalo se vuelve un círculo).
      const paso = Math.max(1, Math.floor(fin / 1500));
      let c = null;
      for (let v = 0; v < 3; v++) {
        let n = 0, sx = 0, sy = 0; const P = [];
        for (let q = 0; q < fin; q += paso) {
          const x = cola[q] % W, y = (cola[q] - x) / W / FORMA;
          if (c && Math.abs(Math.hypot(x - c.x, y - c.y) - c.r) > 0.06 * c.r) continue;
          P.push([x, y]); sx += x; sy += y; n++;
        }
        if (n < 40) { c = null; break; }
        sx /= n; sy /= n;
        let uu = 0, vv = 0, uv = 0, uuu = 0, vvv = 0, uvv = 0, vuu = 0;
        for (const [x, y] of P) { const u = x - sx, t = y - sy; uu += u * u; vv += t * t; uv += u * t; uuu += u * u * u; vvv += t * t * t; uvv += u * t * t; vuu += t * u * u; }
        const D = uu * vv - uv * uv; if (Math.abs(D) < 1e-6) { c = null; break; }
        const p = (uuu + uvv) / 2, q2 = (vvv + vuu) / 2, uc = (p * vv - q2 * uv) / D, vc = (q2 * uu - p * uv) / D;
        c = { x: sx + uc, y: sy + vc, r: Math.sqrt(uc * uc + vc * vc + (uu + vv) / n) };
      }
      if (!c || c.r < 0.04 * W || c.r > 0.75 * W || c.x < 0 || c.x > W || c.y * FORMA < 0 || c.y * FORMA > H) continue;
      res.push({ cx: c.x, cy: c.y * FORMA, a: c.r * (1 + GROSOR * 0.7), area: fin });
    }
    return res.sort((p, q) => q.area - p.area).slice(0, 40);
  }

  let anterior = null;   // dónde estaba el aro la última vez (si sigue ahí, no hace falta buscar)
  const cajaDe = (e) => ({ x0: e.cx - CAJA[0] * e.a, x1: e.cx + CAJA[0] * e.a, y0: e.cy - (CAJA[1] * FORMA + CAJA[2]) * e.a, y1: e.cy + (CAJA[1] * FORMA - CAJA[2]) * e.a });
  // Devuelve el óvalo { cx, cy, a, color } en píxeles de la imagen reducida, o null.
  function aroMesa(d, W, H) {
    if (anterior && anterior.W === W && anterior.H === H && anterior.n > 0.35) {
      const r = nota(d, W, H, anterior.e);
      if (r.n > 0.9 * anterior.n) {
        // Sigue ahí: se vuelve a medir y se promedia, para que la posición no baile ni se quede con un primer encaje malo.
        const m = afinar(d, W, H, anterior.e, r.color), e = {};
        for (const k of ['cx', 'cy', 'a']) e[k] = anterior.e[k] + 0.25 * Math.max(-3, Math.min(3, m[k] - anterior.e[k]));
        if (nota(d, W, H, e).n >= r.n - 0.03) anterior.e = e;
        return { ...anterior.e, color: r.color };
      }
    }
    let mejor = null;
    // Primero el sitio de siempre; si no está ahí, se busca en toda la imagen.
    const siempre = { cx: SITIO[0] * W, cy: SITIO[1] * H, a: SITIO[2] * W, siempre: true };
    const CERCA = [-0.01, 0, 0.01], ANCHA = Array.from({ length: 15 }, (_, i) => (i - 7) / 100);
    const probar = (c, pasosX = CERCA) => {
      // El primer encaje puede quedar corrido unos píxeles: se prueba alrededor.
      let m = null;
      for (const da of [-0.012, 0, 0.012]) for (const dx of pasosX) for (const dy of CERCA) {
        const e = { cx: c.cx + dx * c.a, cy: c.cy + dy * c.a, a: c.a * (1 + da) }, r = nota(d, W, H, e);
        if (!m || r.n > m.n) m = { ...r, e };
      }
      if (m.n < 0.12) return 0;
      const e = afinar(d, W, H, m.e, m.color), r = nota(d, W, H, e);
      // En el sitio de siempre basta con ver una parte (un tapete gris se confunde con el borde de la mesa).
      const cerca = Math.abs(e.cx - siempre.cx) < 0.03 * W && Math.abs(e.cy - siempre.cy) < 0.03 * H && Math.abs(e.a - siempre.a) < 0.03 * W;
      const vale = r.n + (cerca ? 0.15 : 0);
      if (!mejor || vale > mejor.vale) mejor = { ...r, e, vale };
      if (window.__depurarAro) window.__depurarAro.push([Math.round(c.cx), Math.round(c.cy), Math.round(c.a), +m.n.toFixed(2), +r.n.toFixed(2)]);
      return r.n;
    };
    const yaDentro = [], t0 = performance.now();
    for (const c of (function* () { yield siempre; yield* candidatos(d, W, H, 13); if (!mejor || mejor.vale < 0.6) yield* candidatos(d, W, H, 7); })()) {
      // El borde de fuera de la mesa es otro óvalo igual, algo mayor: si lo encontrado puede ser ese, se prueba también el de dentro.
      // Ese borde se ve a trozos y su centro sale corrido a los lados: el de dentro se busca con más holgura.
      if (probar(c) > 0.3 && mejor.n <= 0.7 && !yaDentro.some((e) => Math.abs(e.a - mejor.e.a) < 1 && Math.abs(e.cx - mejor.e.cx) < 2)) {
        const e = { ...mejor.e };
        yaDentro.push(e);
        probar({ ...e, a: 0.914 * e.a }, ANCHA);
      }
      if ((mejor && mejor.n > 0.7) || performance.now() - t0 > 1000) break;   // sin mesa a la vista no se busca más de un segundo
    }
    if (!mejor || mejor.vale < 0.42) { anterior = null; return null; }
    anterior = { W, H, e: mejor.e, n: mejor.n };
    return { ...mejor.e, color: mejor.color };
  }
  // Si la imagen se ha reducido para buscar, se mide otra vez a tamaño real: en una mesa pequeña, dos píxeles ya cortan cifras.
  const lienzoFino = document.createElement('canvas');
  const ctxFino = lienzoFino.getContext('2d', { willReadFrequently: true });
  function cajaFina(fuente, vw, vh, esc, o) {
    const g = { cx: (o.cx + 0.5) / esc - 0.5, cy: (o.cy + 0.5) / esc - 0.5, a: o.a / esc };
    if (esc === 1) return cajaDe(g);
    const x0 = Math.max(0, Math.floor(g.cx - 1.08 * g.a)), y0 = Math.max(0, Math.floor(g.cy - 1.15 * FORMA * g.a));
    const w = Math.min(vw, Math.ceil(g.cx + 1.08 * g.a)) - x0, h = Math.min(vh, Math.ceil(g.cy + 1.15 * FORMA * g.a)) - y0;
    lienzoFino.width = w; lienzoFino.height = h;
    ctxFino.drawImage(fuente, x0, y0, w, h, 0, 0, w, h);
    const d = ctxFino.getImageData(0, 0, w, h).data, e0 = { cx: g.cx - x0, cy: g.cy - y0, a: g.a }, r = nota(d, w, h, e0);
    if (r.n < 0.3) return cajaDe(g);
    const e = afinar(d, w, h, e0, r.color), lejos = Math.max(Math.abs(e.cx - e0.cx), Math.abs(e.cy - e0.cy), Math.abs(e.a - e0.a));
    if (lejos > 4 / esc || nota(d, w, h, e).n < r.n - 0.03) return cajaDe(g);
    return cajaDe({ cx: e.cx + x0, cy: e.cy + y0, a: e.a });
  }

  function analizar(video) {
    // Vale un <video> o una imagen (para las pruebas con fotogramas).
    const vw = video.videoWidth || video.naturalWidth || video.width, vh = video.videoHeight || video.naturalHeight || video.height;
    const esc = Math.min(1, 1280 / vw);
    const W = Math.round(vw * esc), H = Math.round(vh * esc);
    lienzo.width = W; lienzo.height = H;
    ctx.drawImage(video, 0, 0, W, H);
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data, n = W * H;
    const lum = new Uint8Array(n), blanco = new Uint8Array(n);
    for (let i = 0, k = 0; i < n; i++, k += 4) {
      const r = d[k], g = d[k + 1], b = d[k + 2];
      const l = (r * 77 + g * 150 + b * 29) >> 8;
      lum[i] = l;
      if (l > 175 && Math.max(r, g, b) - Math.min(r, g, b) < 80) blanco[i] = 1;
    }

    // 0. ¿Es una mesa conocida? Entonces las zonas salen del perfil, haya o no cartas.
    const aro = aroMesa(d, W, H);
    if (aro) {
      const c = cajaFina(video, vw, vh, esc, aro), aw = c.x1 - c.x0, ah = c.y1 - c.y0, ax = c.x0, ay = c.y0;
      const zonas = {};
      for (const [id, [u0, v0, u1, v1]] of Object.entries(PERFIL)) {
        zonas[id] = { x0: ax + u0 * aw, y0: ay + v0 * ah, x1: ax + u1 * aw, y1: ay + v1 * ah };
      }
      const cifras = {};
      for (const [id, [u0, v0, u1, v1]] of Object.entries(CIFRAS)) {
        // Margen arriba y abajo: el aro puede medirse un par de píxeles distinto según la resolución,
        // y el lector se queda con la fila de cifras de más abajo, así que un poco de sobra no molesta.
        const m = 0.3 * (v1 - v0) * ah;
        cifras[id] = { x0: ax + u0 * aw, y0: ay + v0 * ah - m, x1: ax + u1 * aw, y1: ay + v1 * ah + m };
      }
      const caja = ([u0, v0, u1, v1]) => ({ x0: ax + u0 * aw, y0: ay + v0 * ah, x1: ax + u1 * aw, y1: ay + v1 * ah });
      const info = {}, marcas = { boton: {}, turno: {} };
      for (const [id, f] of Object.entries(INFO)) info[id] = caja(f);
      for (const t of ['boton', 'turno']) for (const [id, f] of Object.entries(MARCAS[t])) marcas[t][id] = caja(f);
      const botones = {};
      for (const [id, f] of Object.entries(BOTONES)) botones[id] = caja(f);
      const placas = {};
      for (const [t, l] of Object.entries(PLACAS)) { placas[t] = {}; for (const [id, f] of Object.entries(l)) placas[t][id] = caja(f); }
      return { perfil: 'mesa', zonas, cifras, info, marcas, botones, placas, premio: caja(PREMIO), aro: { x0: ax, y0: ay, x1: ax + aw, y1: ay + ah }, cartas: [], grupos: [], asientos: [] };
    }

    // 1. Caras de carta y su lectura a tamaño real.
    const labB = new Int32Array(n);
    const { comps } = R.etiquetar(blanco, W, 0, 0, W, H, labB, 0);
    const caras = comps.filter((b) => b.h >= 0.03 * H && b.h <= 0.3 * H && b.w >= 0.3 * b.h && b.w <= 5 * b.h &&
      b.area / (b.w * b.h) > 0.5);
    const cartas = [];
    const sinLeer = [];   // caras blancas sin valor legible: pueden ser dorsos blancos
    for (const b of caras.slice(0, 40)) {
      const sx = Math.max(0, (b.x0 - 2) / esc), sy = Math.max(0, (b.y0 - 2) / esc);
      const sw = Math.min(vw - sx, (b.w + 4) / esc), sh = Math.min(vh - sy, (b.h + 4) / esc);
      const e2 = Math.min(700 / Math.max(sw, sh), Math.max(1, 260 / sh));
      lienzo2.width = Math.max(1, Math.round(sw * e2)); lienzo2.height = Math.max(1, Math.round(sh * e2));
      ctx2.drawImage(video, sx, sy, sw, sh, 0, 0, lienzo2.width, lienzo2.height);
      const res = R.leerZona(ctx2.getImageData(0, 0, lienzo2.width, lienzo2.height));
      if (!res.cartas.length) sinLeer.push(b);
      for (const c of res.cartas) {
        if (!c.ok) continue;
        cartas.push({ r: c.r, s: c.s, x: sx + c.x / e2, y: sy + c.y / e2, w: c.w / e2, h: c.h / e2 });
      }
    }
    if (!cartas.length) return { cartas, grupos: [] };

    // 2. Grupos en fila.
    const ch = mediana(cartas.map((c) => c.h));
    const cw = ch * 0.714;
    const buenas = cartas.filter((c) => Math.abs(c.h - ch) < 0.35 * ch).sort((a, b) => a.x - b.x);
    const grupos = [];
    for (const c of buenas) {
      const cy = c.y + c.h / 2;
      const g = grupos.find((g) => Math.abs((g.y0 + g.y1) / 2 - cy) < 0.5 * ch && c.x - g.x1 < 1.3 * cw && c.x >= g.x0 - 0.2 * cw);
      if (g) {
        g.cartas.push(c);
        g.x1 = Math.max(g.x1, c.x + Math.max(c.w, cw * 0.4)); g.y0 = Math.min(g.y0, c.y); g.y1 = Math.max(g.y1, c.y + c.h);
      } else {
        grupos.push({ cartas: [c], x0: c.x, y0: c.y, x1: c.x + Math.max(c.w, cw * 0.4), y1: c.y + c.h });
      }
    }
    for (const g of grupos) {
      // El ancho real de la última carta es el de una carta entera.
      const ult = g.cartas[g.cartas.length - 1];
      g.x1 = Math.max(g.x1, ult.x + cw);
      g.cy = (g.y0 + g.y1) / 2;
    }

    let mesa = null, yo = null;
    const deMesa = grupos.filter((g) => g.cartas.length >= 3 && g.cartas.length <= 5 && g.cy > 0.2 * vh && g.cy < 0.8 * vh)
      .sort((a, b) => Math.abs(a.cy - vh / 2) - Math.abs(b.cy - vh / 2));
    if (deMesa.length) {
      const g = deMesa[0];
      const xs = g.cartas.map((c) => c.x);
      const paso = xs.length > 1 ? mediana(xs.slice(1).map((x, i) => x - xs[i])) : cw * 1.15;
      mesa = { x0: g.x0 - 0.15 * cw, y0: g.y0 - 0.12 * ch, x1: Math.max(g.x1, g.x0 + 4 * paso + cw) + 0.15 * cw, y1: g.y1 + 0.12 * ch };
    }
    const mios = grupos.filter((g) => g !== deMesa[0] && g.cartas.length >= 2 && g.cartas.length <= 4 && g.cy > 0.45 * vh)
      .sort((a, b) => b.cy - a.cy);
    if (mios.length) {
      const g = mios[0];
      yo = { x0: g.x0 - 0.25 * cw, y0: g.y0 - 0.12 * ch, x1: g.x1 + 0.25 * cw, y1: g.y1 + 0.12 * ch };
    }

    // 3. Dorsos de los rivales.
    // Color del tapete: el más repetido en el centro de la pantalla (sin blancos ni negros).
    const hist = new Map();
    for (let y = Math.floor(H * 0.2); y < H * 0.8; y += 3) for (let x = Math.floor(W * 0.2); x < W * 0.8; x += 3) {
      const i = y * W + x;
      if (blanco[i] || lum[i] < 45) continue;
      const k = ((d[i * 4] >> 4) << 8) | ((d[i * 4 + 1] >> 4) << 4) | (d[i * 4 + 2] >> 4);
      hist.set(k, (hist.get(k) || 0) + 1);
    }
    let modo = 0, mejor = -1;
    for (const [k, v] of hist) if (v > mejor) { mejor = v; modo = k; }
    const fr = ((modo >> 8) << 4) + 8, fg = (((modo >> 4) & 15) << 4) + 8, fb = ((modo & 15) << 4) + 8;

    const otro = new Uint8Array(n);
    for (let i = 0, k = 0; i < n; i++, k += 4) {
      if (blanco[i] || lum[i] < 45) continue;
      const dr = d[k] - fr, dg = d[k + 1] - fg, db = d[k + 2] - fb;
      if (dr * dr + dg * dg + db * db > 70 * 70) otro[i] = 1;
    }
    const labO = new Int32Array(n);
    const { comps: manchas } = R.etiquetar(otro, W, 0, 0, W, H, labO, 0);
    const chD = ch * esc, cwD = cw * esc;
    const ocupado = [...grupos.map((g) => g), mesa, yo].filter(Boolean)
      .map((z) => ({ x0: z.x0 * esc, y0: z.y0 * esc, x1: z.x1 * esc, y1: z.y1 * esc }));
    const cruza = (m, z) => m.x0 < z.x1 && m.x1 > z.x0 && m.y0 < z.y1 && m.y1 > z.y0;
    const techo = yo ? yo.y0 * esc : H * 0.75;
    const dorsos = manchas.concat(sinLeer.map((b) => ({ ...b, blanca: true }))).filter((m) => m.h >= (m.blanca ? 0.45 : 0.6) * chD && m.h <= 1.3 * chD && m.w >= 0.45 * cwD && m.w <= 2.8 * cwD &&
      m.area / (m.w * m.h) > (m.blanca ? 0.6 : 0.8) && m.cy < techo && !ocupado.some((z) => cruza(m, z)) &&
      Math.abs(m.cx - W / 2) > 0.12 * W)   // los rivales se sientan a los lados
      .sort((a, b) => a.x0 - b.x0);
    const asientos = [];
    for (const m of dorsos) {
      const a = asientos.find((s) => m.x0 - s.x1 < 0.6 * cwD && Math.abs(m.cy - (s.y0 + s.y1) / 2) < 0.4 * chD);
      if (a) { a.x1 = Math.max(a.x1, m.x1); a.y0 = Math.min(a.y0, m.y0); a.y1 = Math.max(a.y1, m.y1); a.n++; }
      else asientos.push({ x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1, n: 1 });
    }
    const asientosV = asientos.map((a) => ({
      x0: a.x0 / esc - 0.2 * cw, y0: a.y0 / esc - 0.15 * ch, x1: a.x1 / esc + 0.2 * cw, y1: a.y1 / esc + 0.15 * ch, n: a.n,
    }));

    return { cartas, grupos, mesa, yo, asientos: asientosV, ch, cw, fieltro: [fr, fg, fb] };
  }

  // Tapa en negro los botones «D» que caen dentro de un recorte de cifras (está pegado a la apuesta).
  // ctx: lienzo con el recorte ya dibujado; (sx, sy): esquina del recorte en la imagen; e: escala del recorte.
  function taparBotones(ctx, a, sx, sy, e) {
    if (!a || !a.marcas) return;
    ctx.fillStyle = '#000';
    for (const z of Object.values(a.marcas.boton)) {
      // La zona del botón es su centro; el disco entero mide unas dos veces más.
      const cx = (z.x0 + z.x1) / 2, cy = (z.y0 + z.y1) / 2, r = 1.05 * Math.max(z.x1 - z.x0, z.y1 - z.y0);
      ctx.fillRect((cx - r - sx) * e, (cy - r - sy) * e, 2 * r * e, 2 * r * e);
    }
  }

  window.Localizar = { olvidar: () => { anterior = null; }, analizar, taparBotones };
})();
