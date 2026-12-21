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
  // la mesa (3 jugadores): la referencia es el aro rosa de la mesa; las zonas van en fracciones de su ancho y alto
  // (0,0 = esquina superior izquierda del aro; 1,1 = inferior derecha). Medido con un vídeo de ejemplo.
  const PERFIL_MESA = {
    r1c: [-0.097, -0.124, 0.071, 0.089], r1d: [-0.111, 0.137, 0.085, 0.263],
    r2c: [0.940, -0.124, 1.108, 0.089], r2d: [0.927, 0.137, 1.122, 0.263],
    mesa: [0.257, 0.263, 0.768, 0.563], yo: [0.401, 0.892, 0.606, 1.116],
  };

  // Cifras de la mesa (apuestas de cada jugador y bote), en las mismas fracciones del aro.
  // Medidas con el vídeo de ejemplo (aro de 1068 × 507 px en una pantalla de 1920 × 1080).
  const CIFRAS_MESA = {
    r1: [0.050, 0.270, 0.181, 0.329], r2: [0.822, 0.270, 0.953, 0.329],
    yo: [0.504, 0.821, 0.644, 0.880], bote: [0.368, 0.203, 0.644, 0.266],
    // Fichas que le quedan a cada uno (la cifra de abajo de su placa).
    f1: [-0.082, 0.191, 0.050, 0.249], f2: [0.962, 0.191, 1.094, 0.249], fyo: [0.434, 1.211, 0.574, 1.268],
  };

  // Recuadro de abajo: «Nivel 2 · Siguiente nivel / 01:33 · 20/40 (5)» (sin margen: hay otras líneas al lado).
  const INFO_MESA = {
    nivel: [0.2697, 1.4576, 0.3464, 1.5108], tiempo: [0.2743, 1.5069, 0.3418, 1.5680], siguiente: [0.3633, 1.5069, 0.4850, 1.5680],
  };
  // Botones de acción de abajo a la derecha (solo cuando me toca): el del medio es CHECK o CALL + cifra;
  // el de la derecha, BET + cifra o RAISE A + cifra. Medidos en los dos vídeos (misma posición respecto al aro).
  // caja: la casilla con la cifra elegida para BET / RAISE (encima de los botones, a la izquierda de la barra).
  const BOTONES_MESA = { medio: [0.872, 1.42, 1.024, 1.578], derecho: [1.035, 1.42, 1.188, 1.578], caja: [0.712, 1.325, 0.832, 1.41] };
  // Marcas: dónde puede estar el botón «D» de cada jugador y la barra de tiempo bajo su placa (le toca hablar).
  const MARCAS_MESA = {
    boton: { r1: [0.0562, 0.2821, 0.0787, 0.3294], r2: [0.9288, 0.2860, 0.9513, 0.3333], yo: [0.3755, 0.9211, 0.3979, 0.9684] },
    turno: { r1: [-0.1002, 0.2426, 0.0684, 0.2663], r2: [0.9438, 0.2426, 1.1124, 0.2663], yo: [0.4148, 1.2623, 0.5927, 1.2860] },
  };

  // Busca el aro de color de la mesa (rosa o azul, según el tema). Devuelve su caja en píxeles de la imagen reducida, o null.
  function aroRosa(d, W, H) {
    let x0 = W, x1 = -1, y0 = H, y1 = -1, n = 0;
    const N = W * H, color = new Uint8Array(N), unido = new Uint8Array(N);
    for (let i = 0, k = 0; i < N; i++, k += 4) {
      const r = d[k], g = d[k + 1], b = d[k + 2];
      // Aro rosa (tema morado del vídeo de ejemplo) o aro azul (tema azul de la partida real).
      if ((r > 190 && g < 90 && b > 150) || (b > 200 && r < 60 && g > 70 && g < 170)) color[i] = 1;
    }
    // Se engorda un píxel para que el aro fino (mesa pequeña en una pantalla grande) quede de una pieza.
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (color[i] || color[i - 1] || color[i + 1] || color[i - W] || color[i + W]) unido[i] = 1;
    }
    // Piezas de ese color. El aro es un contorno hueco y apaisado; así no cuentan las cosas del mismo
    // color que haya en otras ventanas (barras, botones, iconos) ni los rombos azules de las cartas.
    const lab = new Int32Array(N);
    const { comps } = R.etiquetar(unido, W, 0, 0, W, H, lab, 0);
    // Las cartas y las placas suelen cortar el aro en trozos (dos medias lunas, un arco arriba...):
    // se juntan los trozos huecos que están lado a lado y a la misma altura.
    const trozos = comps.filter((c) => c.w >= 0.02 * W && c.h >= 0.015 * H && c.area / (c.w * c.h) < 0.35)
      .map((c) => ({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, ids: [c.id] }));
    for (let junto = true; junto;) {
      junto = false;
      for (let i = 0; i < trozos.length && !junto; i++) for (let j = i + 1; j < trozos.length && !junto; j++) {
        const a = trozos[i], b = trozos[j];
        const ha = a.y1 - a.y0 + 1, hb = b.y1 - b.y0 + 1;
        const hueco = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1);
        const solape = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 1;
        if (hueco < 0.6 * Math.max(ha, hb) && solape >= 0.5 * Math.min(ha, hb)) {
          a.x0 = Math.min(a.x0, b.x0); a.y0 = Math.min(a.y0, b.y0); a.x1 = Math.max(a.x1, b.x1); a.y1 = Math.max(a.y1, b.y1);
          a.ids.push(...b.ids); trozos.splice(j, 1); junto = true;
        }
      }
    }
    const aros = trozos.filter((t) => { const w = t.x1 - t.x0 + 1, h = t.y1 - t.y0 + 1; return w >= 0.08 * W && w / h >= 1.4 && w / h <= 6; })
      .sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0));
    if (!aros.length) return null;
    const ids = new Set(aros[0].ids);
    const xs = [], ys = [];
    for (let i = 0; i < N; i++) if (color[i] && ids.has(lab[i])) { const x = i % W; xs.push(x); ys.push((i - x) / W); n++; }
    if (n < 1.5 * (aros[0].x1 - aros[0].x0)) return null;
    const px = xs.slice(), py = ys.slice();   // parejas (x, y) sin ordenar
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    // Percentiles para que un píxel rosa suelto (una ficha, un botón) no estire la caja.
    x0 = xs[Math.floor(n * 0.004)]; x1 = xs[Math.ceil(n * 0.996) - 1];
    y0 = ys[Math.floor(n * 0.004)]; y1 = ys[Math.ceil(n * 0.996) - 1];
    const w = x1 - x0;
    // A veces algo tapa el borde de arriba o de abajo del aro (una placa resaltada, un rótulo).
    // Los lados no se tapan: el centro vertical sale de donde el aro toca los lados y el alto, del ancho.
    const ALTO_ANCHO = 507 / 1068;
    // También puede salir demasiado alto si algo del mismo color asoma por fuera (los rombos azules de la baraja de 4 colores).
    if (Math.abs(y1 - y0 - ALTO_ANCHO * w) > 0.005 * ALTO_ANCHO * w) {
      const lados = [];
      for (let i = 0; i < n; i++) if (px[i] <= x0 + 0.018 * w || px[i] >= x1 - 0.018 * w) lados.push(py[i]);
      if (lados.length >= 10) {
        lados.sort((a, b) => a - b);
        const cy = lados[lados.length >> 1], alto = ALTO_ANCHO * w;
        // Se conserva el borde que cuadra con ese centro (el que no está tapado ni estirado).
        if (Math.abs(cy - (y0 + alto / 2)) <= Math.abs(cy - (y1 - alto / 2))) y1 = y0 + alto; else y0 = y1 - alto;
      }
    }
    const h = y1 - y0;
    // La mesa puede ocupar solo una parte de la pantalla (ventana pequeña o pantalla grande).
    if (w < 0.08 * W || w / h < 1.5 || w / h > 2.8) return null;
    return { x0, y0, x1, y1 };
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
    const aro = aroRosa(d, W, H);
    if (aro) {
      const aw = (aro.x1 - aro.x0) / esc, ah = (aro.y1 - aro.y0) / esc, ax = aro.x0 / esc, ay = aro.y0 / esc;
      const zonas = {};
      for (const [id, [u0, v0, u1, v1]] of Object.entries(PERFIL_MESA)) {
        zonas[id] = { x0: ax + u0 * aw, y0: ay + v0 * ah, x1: ax + u1 * aw, y1: ay + v1 * ah };
      }
      const cifras = {};
      for (const [id, [u0, v0, u1, v1]] of Object.entries(CIFRAS_MESA)) {
        // Margen arriba y abajo: el aro puede medirse un par de píxeles distinto según la resolución,
        // y el lector se queda con la fila de cifras de más abajo, así que un poco de sobra no molesta.
        const m = 0.3 * (v1 - v0) * ah;
        cifras[id] = { x0: ax + u0 * aw, y0: ay + v0 * ah - m, x1: ax + u1 * aw, y1: ay + v1 * ah + m };
      }
      const caja = ([u0, v0, u1, v1]) => ({ x0: ax + u0 * aw, y0: ay + v0 * ah, x1: ax + u1 * aw, y1: ay + v1 * ah });
      const info = {}, marcas = { boton: {}, turno: {} };
      for (const [id, f] of Object.entries(INFO_MESA)) info[id] = caja(f);
      for (const t of ['boton', 'turno']) for (const [id, f] of Object.entries(MARCAS_MESA[t])) marcas[t][id] = caja(f);
      const botones = {};
      for (const [id, f] of Object.entries(BOTONES_MESA)) botones[id] = caja(f);
      return { perfil: 'mesa', zonas, cifras, info, marcas, botones, aro: { x0: ax, y0: ay, x1: ax + aw, y1: ay + ah }, cartas: [], grupos: [], asientos: [] };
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

  // Tapa en negro los botones «D» que caen dentro de un recorte de cifras (la mesa lo pone pegado a la apuesta).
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

  window.Localizar = { analizar, taparBotones };
})();
