/* Póker espejo · lector de cifras (apuestas y bote). Sin dependencias.
 *
 * Lee números blancos sobre fondo oscuro, como las pastillas de apuesta
 * («30», «1,255») o el rótulo «Bote: 405».
 *  1. Marca los píxeles claros (texto) y separa cada signo.
 *  2. Se queda con la fila de signos más baja y de altura parecida (encima suele haber fichas).
 *  3. Compara cada signo con cifras dibujadas en varias tipografías (y con las letras de «Bote»).
 *  4. Los puntos y comas de los miles se ignoran: «1,255» = 1255.
 * Devuelve { valor, texto, d } o null si no hay número claro.
 */
(() => {
  'use strict';
  const GX = 12, GY = 16;
  const FUENTES = ['Segoe UI', 'Arial', 'Tahoma', 'Verdana', 'Calibri', 'Trebuchet MS', 'Roboto', 'Open Sans',
    'Bahnschrift', 'Segoe UI Semibold', 'Helvetica', 'system-ui'];
  const SIGNOS = '0123456789'.split('').concat(['B', 'o', 't', 'e', 'A', 'L', 'I', 'N', '/', '(', ')']);
  let plantillas = null;

  // Vector de forma: qué parte de cada celda de una rejilla GX × GY está ocupada.
  function vector(mask, W, x0, y0, w, h, lab, id) {
    const v = new Float32Array(GX * GY);
    for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
      const xa = x0 + (gx * w) / GX, xb = x0 + ((gx + 1) * w) / GX;
      const ya = y0 + (gy * h) / GY, yb = y0 + ((gy + 1) * h) / GY;
      let s = 0, n = 0;
      for (let y = Math.floor(ya); y < Math.max(Math.floor(ya) + 1, Math.ceil(yb)); y++)
        for (let x = Math.floor(xa); x < Math.max(Math.floor(xa) + 1, Math.ceil(xb)); x++) {
          const i = y * W + x;
          s += lab ? (id.has(lab[i]) ? 1 : 0) : mask[i]; n++;
        }
      v[gy * GX + gx] = n ? s / n : 0;
    }
    return v;
  }

  function crearPlantillas() {
    plantillas = [];
    for (const p of window.NUMEROS_MESA || []) plantillas.push({ sig: p.sig, v: Float32Array.from(p.v), a: p.a, aprendida: true });
    const S = 96;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    for (const f of FUENTES) for (const peso of ['700', '600']) for (const sig of SIGNOS) {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#fff'; ctx.font = `${peso} 64px "${f}"`;
      ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.fillText(sig, S / 2, S / 2);
      const d = ctx.getImageData(0, 0, S, S).data;
      const m = new Uint8Array(S * S);
      let x0 = S, y0 = S, x1 = -1, y1 = -1;
      for (let i = 0; i < S * S; i++) if (d[i * 4] > 127) {
        m[i] = 1; const x = i % S, y = (i / S) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      if (x1 < 0) continue;
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      plantillas.push({ sig, v: vector(m, S, x0, y0, w, h), a: w / h });
    }
  }

  function clasificar(v, a) {
    let mejor = null, md = Infinity;
    for (const p of plantillas) {
      let s = 0;
      for (let i = 0; i < v.length; i++) s += Math.abs(v[i] - p.v[i]);
      const d = s / v.length + 0.25 * Math.abs(Math.log(a / p.a));
      if (d < md) { md = d; mejor = p.sig; }
    }
    return { sig: mejor, d: md };
  }

  // img: ImageData del recorte (mejor ampliado para que el texto mida 30-60 px de alto).
  // conPrefijo: true si el número va detrás de un texto («Bote: 405»).
  // Separa los signos de la fila de texto. Devuelve [{ v, a, c }] de izquierda a derecha (sin el prefijo «Bote:»).
  // adaptativo: el texto puede ser gris (placa de un jugador retirado): el umbral sale del propio recorte.
  function segmentar(img, conPrefijo = false, adaptativo = false) {
    const W = img.width, H = img.height, s = img.data, n = W * H;
    const lum = new Uint8Array(n);
    for (let i = 0, k = 0; i < n; i++, k += 4) lum[i] = (s[k] * 77 + s[k + 1] * 150 + s[k + 2] * 29) >> 8;
    let umbral = 160;
    if (adaptativo) {
      const orden = Array.from(lum).sort((p, q) => p - q);
      const fondo = orden[Math.floor(n * 0.5)], alto = orden[Math.floor(n * 0.995)];
      if (alto - fondo < 35) return [];                // no hay texto (asiento vacío)
      umbral = fondo + 0.5 * (alto - fondo);
    }
    const mask = new Uint8Array(n);
    for (let i = 0, k = 0; i < n; i++, k += 4) {
      const r = s[k], g = s[k + 1], b = s[k + 2];
      if (lum[i] > umbral && Math.max(r, g, b) - Math.min(r, g, b) < 80) mask[i] = 1;
    }
    const lab = new Int32Array(n);
    const { comps: crudos } = window.Reconocer.etiquetar(mask, W, 0, 0, W, H, lab, 0);
    // Une los trozos de una misma cifra: en placas pequeñas el trazo fino del 5 se pierde y su raya de arriba queda suelta.
    const comps = crudos.filter((c) => c.area >= 4).map((c) => ({ ...c, ids: new Set([c.id]) }));
    for (let cambio = true; cambio;) {
      cambio = false;
      for (let i = 0; i < comps.length && !cambio; i++) for (let j = i + 1; j < comps.length && !cambio; j++) {
        const p = comps[i], q = comps[j];
        const solapeX = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) + 1;
        const hueco = Math.max(p.y0, q.y0) - Math.min(p.y1, q.y1);
        // Solo un trozo pequeño (la raya del 5) junto a uno grande, no dos signos enteros (una letra del nombre encima de una cifra).
        const [gr, pq] = p.h >= q.h ? [p, q] : [q, p];
        const altoJunto = Math.max(p.y1, q.y1) - Math.min(p.y0, q.y0) + 1;
        // Además: grueso (no una línea fina de la placa), dentro del ancho de la cifra, y una sola unión por cifra.
        const dentro = pq.x0 >= gr.x0 - 0.15 * gr.w && pq.x1 <= gr.x1 + 0.15 * gr.w;
        const esTrozo = !p.unido && !q.unido && pq.h < 0.35 * gr.h && pq.h >= 0.12 * gr.h && dentro && altoJunto <= 1.7 * gr.h;
        if (esTrozo && solapeX > 0.5 * Math.min(p.w, q.w) && hueco < 0.2 * H) {
          p.x0 = Math.min(p.x0, q.x0); p.y0 = Math.min(p.y0, q.y0); p.x1 = Math.max(p.x1, q.x1); p.y1 = Math.max(p.y1, q.y1);
          p.w = p.x1 - p.x0 + 1; p.h = p.y1 - p.y0 + 1; p.area += q.area; q.ids.forEach((k) => p.ids.add(k));
          p.unido = true; comps.splice(j, 1); cambio = true;
        }
      }
    }
    // Cifras pegadas (texto gris y borroso): un bloque más ancho que alto se corta por sus columnas más vacías.
    for (let i = comps.length - 1; i >= 0; i--) {
      const c = comps[i];
      if (c.h < 0.25 * H || c.w <= 0.95 * c.h) continue;
      const k = Math.round(c.w / (0.62 * c.h));
      if (k < 2 || k > 6) continue;
      const col = new Array(c.w).fill(0);
      for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (c.ids.has(lab[y * W + x])) col[x - c.x0]++;
      const cortes = [];
      for (let j = 1; j < k; j++) {
        const centro = Math.round((j * c.w) / k), r = Math.round(c.w / (3 * k));
        let mejor = centro;
        for (let x = Math.max(1, centro - r); x <= Math.min(c.w - 2, centro + r); x++) if (col[x] < col[mejor]) mejor = x;
        cortes.push(mejor);
      }
      const bordes = [0, ...cortes, c.w];
      const trozos = [];
      for (let j = 0; j < k; j++) {
        const xa = c.x0 + bordes[j], xb = c.x0 + bordes[j + 1] - 1;
        let y0 = H, y1 = -1, area = 0;
        for (let y = c.y0; y <= c.y1; y++) for (let x = xa; x <= xb; x++) if (c.ids.has(lab[y * W + x])) { area++; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (area) trozos.push({ ids: c.ids, x0: xa, x1: xb, y0, y1, w: xb - xa + 1, h: y1 - y0 + 1, area });
      }
      comps.splice(i, 1, ...trozos);
    }
    // Signos: ni motas ni manchas grandes; que no toquen el borde de arriba o abajo (fichas cortadas).
    let signos = comps.filter((c) => c.h >= 0.25 * H && c.h <= 0.9 * H && c.w <= 1.2 * c.h && c.area >= 12 &&
      c.y0 > 0 && c.y1 < H - 1);
    if (!signos.length) return [];
    // La fila de texto: la más baja con altura parecida a la mayor de ella.
    signos.sort((p, q) => q.y1 - p.y1);
    const base = signos[0];
    const fila = signos.filter((c) => Math.abs(c.y1 - base.y1) < 0.35 * base.h || Math.abs((c.y0 + c.y1) / 2 - (base.y0 + base.y1) / 2) < 0.3 * base.h);
    const hMax = Math.max(...fila.map((c) => c.h));
    const letras = fila.filter((c) => c.h >= 0.5 * hMax).sort((p, q) => p.x0 - q.x0);
    const leidos = letras.map((c) => ({ v: vector(mask, W, c.x0, c.y0, c.w, c.h, lab, c.ids), a: c.w / c.h, c }));
    let partes = leidos;
    if (conPrefijo && leidos.length > 1) {
      // «Bote: 405»: el número empieza tras el hueco más grande (los dos puntos y el espacio).
      let corte = 0, hueco = -1;
      for (let i = 1; i < leidos.length; i++) {
        const g = leidos[i].c.x0 - leidos[i - 1].c.x1;
        if (g > hueco) { hueco = g; corte = i; }
      }
      partes = leidos.slice(corte);
    }
    return partes;
  }

  function leer(img, conPrefijo = false, adaptativo = false) {
    if (!plantillas) crearPlantillas();
    let partes = segmentar(img, conPrefijo, adaptativo).map((p) => ({ ...p, ...clasificar(p.v, p.a) }));
    if (!partes.length) return null;
    // Junto a la cifra puede asomar otra cosa separada por un hueco grande (el botón «D», una ficha):
    // se parte en bloques por esos huecos y se quitan los bloques de los extremos que no son cifras.
    if (!conPrefijo && partes.length > 1) {
      const hMax = Math.max(...partes.map((p) => p.c.h));
      const bloques = [[partes[0]]];
      for (let i = 1; i < partes.length; i++) {
        if (partes[i].c.x0 - partes[i - 1].c.x1 > 0.9 * hMax) bloques.push([]);
        bloques[bloques.length - 1].push(partes[i]);
      }
      const cifras = (b) => b.every((l) => /\d/.test(l.sig));
      while (bloques.length > 1 && !cifras(bloques[0])) bloques.shift();
      while (bloques.length > 1 && !cifras(bloques[bloques.length - 1])) bloques.pop();
      partes = bloques.flat();
    }
    let texto = '', dMax = 0;
    // «ALL-IN» en lugar de una cifra.
    if (!conPrefijo && partes.filter((l) => 'ALIN'.includes(l.sig)).length >= 3) return { valor: 'ALL-IN', texto: 'ALL-IN', d: 0, ok: true };
    for (const l of partes) {
      if (!/\d/.test(l.sig)) return null;
      texto += l.sig; dMax = Math.max(dMax, l.d);
    }
    if (!texto || texto.length > 7) return null;
    return { valor: Number(texto), texto, d: dMax, ok: dMax < 0.25 };
  }

  // Una línea de texto con sus signos y espacios donde hay hueco: «20/40 (5)», «01 33» (los dos puntos son motas y se saltan).
  function leerLinea(img, adaptativo = true) {
    if (!plantillas) crearPlantillas();
    const partes = segmentar(img, false, adaptativo).map((p) => ({ ...p, ...clasificar(p.v, p.a) }));
    if (!partes.length) return null;
    const hMax = Math.max(...partes.map((p) => p.c.h));
    let texto = '', dMax = 0;
    partes.forEach((p, i) => {
      if (i && p.c.x0 - partes[i - 1].c.x1 > 0.45 * hMax) texto += ' ';
      texto += p.sig; dMax = Math.max(dMax, p.d);
    });
    return { texto, d: dMax, partes: partes.map((p) => ({ sig: p.sig, d: p.d })) };
  }

  // Entrenamiento: con un recorte y la cifra que pone de verdad, devuelve cómo dibuja esa sala cada cifra.
  function muestras(img, verdad, conPrefijo = false, adaptativo = false) {
    const texto = String(verdad).replace(/\s/g, '');
    if (!texto || texto === 'ALL-IN') return [];
    const partes = segmentar(img, conPrefijo, adaptativo);
    if (partes.length !== texto.length) return [];
    return partes.map((p, i) => ({ sig: texto[i], v: Array.from(p.v), a: p.a }));
  }
  // Añade plantillas ya aprendidas (las de numeros-mesa.js).
  function cargar(lista) {
    if (!plantillas) crearPlantillas();
    for (const p of lista || []) plantillas.push({ sig: p.sig, v: Float32Array.from(p.v), a: p.a, aprendida: true });
  }
  const aprendidas = () => plantillas ? plantillas.filter((p) => p.aprendida).length : 0;

  // Lee la misma cifra a dos tamaños (y a un tercero si no coinciden) y solo vale lo que sale igual dos veces: así un píxel
  // de desvío no convierte un 5 en un 3. dibujar(alto) devuelve el recorte con ese alto.
  function leerSeguro(dibujar, conPrefijo = false, adaptativo = false) {
    const vistos = [];
    let ultimo = null;
    for (const alto of [64, 72, 80]) {
      const r = leer(dibujar(alto), conPrefijo, adaptativo), // Ninguna cifra de la mesa empieza por 0 (salvo unas fichas a cero): si sale así, se ha perdido la primera.
        v = r && r.ok && (!/^\D*0/.test(String(r.texto)) || (adaptativo && r.valor === 0)) ? r.valor : null;
      if (r) ultimo = r;
      if (vistos.some((x) => x.v === v)) return v === null ? (ultimo && { ...ultimo, ok: false }) : r;
      vistos.push({ v });
    }
    return ultimo && { ...ultimo, ok: false };
  }

  window.Numeros = { leer, leerSeguro, leerLinea, muestras, cargar, aprendidas, crearPlantillas, _segmentar: segmentar };
})();
