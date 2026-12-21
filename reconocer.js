/* Póker espejo · reconocimiento de cartas a partir de la imagen. Sin dependencias.
 *
 * Cómo lee una zona:
 *  1. Busca las caras de carta: manchas grandes de color blanco o crema.
 *  2. Dentro de cada cara, en su mitad de arriba, busca los trazos de tinta (valor y palo).
 *  3. Compara cada trazo con plantillas: letras dibujadas en muchas tipografías y palos
 *     dibujados a mano, más lo que el usuario le haya enseñado (eso pesa más).
 *  4. Empareja cada valor con el palo que tiene debajo o al lado: eso es una carta.
 *  Funciona también con cartas solapadas, porque cada carta deja ver su esquina.
 */
(() => {
  'use strict';

  const N = 20;                       // las formas se comparan en una rejilla de 20 × 20
  const RANGOS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const PALOS = ['s', 'h', 'd', 'c'];  // picas, corazones, diamantes, tréboles
  const SIMBOLO = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const UMBRAL = 0.2;                 // distancia máxima para dar una carta por segura
  const FUENTES = ['Arial', 'Arial Black', 'Segoe UI', 'Verdana', 'Tahoma', 'Georgia', 'Times New Roman',
    'Trebuchet MS', 'Impact', 'Courier New', 'Calibri', 'Cambria', 'Roboto', 'Helvetica', 'system-ui',
    // Estrechas (algunas mesas usan números condensados).
    'Arial Narrow', 'Bahnschrift SemiCondensed', 'Bahnschrift Condensed', 'Agency FB', 'Tw Cen MT Condensed',
    'Franklin Gothic Medium Cond', 'Oswald', 'Roboto Condensed', 'Segoe UI Semibold'];
  const PALOS_POR_COLOR = { negro: ['s', 'c'], rojo: ['h', 'd'], azul: ['d'], verde: ['c'] };

  let plantillas = [];   // { tipo: 'rango'|'palo'|'aux', etiqueta, v: Float32Array, a, aprendida }
  const UNO = new Set([1]);

  // ---------- Palos dibujados (también los usa el espejo para pintar cartas limpias) ----------
  function trazarPalo(ctx, palo, cx, cy, tam, sinTallo = false) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(tam, tam);
    ctx.beginPath();
    if (palo === 'h') {
      ctx.moveTo(0, 0.45);
      ctx.bezierCurveTo(-0.15, 0.3, -0.5, 0.1, -0.5, -0.15);
      ctx.bezierCurveTo(-0.5, -0.42, -0.2, -0.52, 0, -0.26);
      ctx.bezierCurveTo(0.2, -0.52, 0.5, -0.42, 0.5, -0.15);
      ctx.bezierCurveTo(0.5, 0.1, 0.15, 0.3, 0, 0.45);
    } else if (palo === 'd') {
      ctx.moveTo(0, -0.5); ctx.lineTo(0.38, 0); ctx.lineTo(0, 0.5); ctx.lineTo(-0.38, 0);
    } else if (palo === 's') {
      ctx.moveTo(0, -0.5);
      ctx.bezierCurveTo(-0.15, -0.32, -0.5, -0.12, -0.5, 0.12);
      ctx.bezierCurveTo(-0.5, 0.36, -0.2, 0.42, -0.04, 0.22);
      if (!sinTallo) { ctx.lineTo(-0.13, 0.5); ctx.lineTo(0.13, 0.5); }
      ctx.lineTo(0.04, 0.22);
      ctx.bezierCurveTo(0.2, 0.42, 0.5, 0.36, 0.5, 0.12);
      ctx.bezierCurveTo(0.5, -0.12, 0.15, -0.32, 0, -0.5);
    } else if (palo === 'c') {
      const r = 0.21;
      for (const [x, y] of [[0, -0.25], [-0.25, 0.07], [0.25, 0.07], [0, 0.02]]) {
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      if (!sinTallo) { ctx.moveTo(0, 0); ctx.lineTo(0.13, 0.5); ctx.lineTo(-0.13, 0.5); }
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ---------- Utilidades ----------
  // Etiqueta las zonas conectadas de una máscara dentro de un rectángulo.
  function etiquetar(mask, W, rx, ry, rw, rh, lab, primerId) {
    const comps = [];
    const pila = new Int32Array(rw * rh + 4);
    let id = primerId;
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        const i = y * W + x;
        if (!mask[i] || lab[i]) continue;
        id++;
        let sp = 0;
        pila[sp++] = i; lab[i] = id;
        const c = { id, x0: x, y0: y, x1: x, y1: y, area: 0 };
        while (sp) {
          const j = pila[--sp];
          const jx = j % W, jy = (j - jx) / W;
          c.area++;
          if (jx < c.x0) c.x0 = jx; if (jx > c.x1) c.x1 = jx;
          if (jy < c.y0) c.y0 = jy; if (jy > c.y1) c.y1 = jy;
          if (jx > rx) { const k = j - 1; if (mask[k] && !lab[k]) { lab[k] = id; pila[sp++] = k; } }
          if (jx < rx + rw - 1) { const k = j + 1; if (mask[k] && !lab[k]) { lab[k] = id; pila[sp++] = k; } }
          if (jy > ry) { const k = j - W; if (mask[k] && !lab[k]) { lab[k] = id; pila[sp++] = k; } }
          if (jy < ry + rh - 1) { const k = j + W; if (mask[k] && !lab[k]) { lab[k] = id; pila[sp++] = k; } }
        }
        c.w = c.x1 - c.x0 + 1; c.h = c.y1 - c.y0 + 1;
        c.cx = c.x0 + c.w / 2; c.cy = c.y0 + c.h / 2;
        comps.push(c);
      }
    }
    return { comps, ultimo: id };
  }

  // Forma de un trazo, estirada a una rejilla N × N (cada casilla: cuánto está pintada).
  function vectorDe(lab, W, ids, x0, y0, w, h) {
    const v = new Float32Array(N * N);
    for (let j = 0; j < N; j++) {
      const ya = y0 + Math.floor(j * h / N), yb = Math.max(ya + 1, y0 + Math.floor((j + 1) * h / N));
      for (let i = 0; i < N; i++) {
        const xa = x0 + Math.floor(i * w / N), xb = Math.max(xa + 1, x0 + Math.floor((i + 1) * w / N));
        let s = 0, c = 0;
        for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { c++; if (ids.has(lab[y * W + x])) s++; }
        v[j * N + i] = s / c;
      }
    }
    return v;
  }

  function distancia(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s / a.length;
  }

  function tono(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn < 45) return 'negro';
    let h;
    if (mx === r) h = ((g - b) / (mx - mn)) % 6;
    else if (mx === g) h = (b - r) / (mx - mn) + 2;
    else h = (r - g) / (mx - mn) + 4;
    h = (h * 60 + 360) % 360;
    if (h < 65 || h >= 290) return 'rojo';
    if (h < 170) return 'verde';
    return 'azul';
  }

  function clasificar(v, a, color) {
    let mejor = { d: 9, tipo: null, etiqueta: null };
    const permitidos = PALOS_POR_COLOR[color] || PALOS;
    for (const p of plantillas) {
      if (p.tipo === 'palo' && !permitidos.includes(p.etiqueta)) continue;
      let d = distancia(v, p.v) + 0.12 * Math.abs(Math.log(a / p.a));
      if (p.aprendida) d *= 0.85;
      if (d < mejor.d) mejor = { d, tipo: p.tipo, etiqueta: p.etiqueta };
    }
    return mejor;
  }

  // Distancia de un trazo a cada palo (la mejor plantilla de cada uno).
  function distanciasPalo(v, a, color) {
    const permitidos = PALOS_POR_COLOR[color] || PALOS;
    const res = { s: 9, h: 9, d: 9, c: 9 };
    for (const p of plantillas) {
      if (p.tipo !== 'palo' || !permitidos.includes(p.etiqueta)) continue;
      let d = distancia(v, p.v) + 0.12 * Math.abs(Math.log(a / p.a));
      if (p.aprendida) d *= 0.85;
      if (d < res[p.etiqueta]) res[p.etiqueta] = d;
    }
    return res;
  }

  // ---------- Plantillas ----------
  function crearPlantillas(aprendidas) {
    const S = 120;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const lista = [];
    const limpiar = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, S, S); ctx.fillStyle = '#000'; };
    const extraer = () => {
      const d = ctx.getImageData(0, 0, S, S).data;
      const m = new Uint8Array(S * S);
      let x0 = S, y0 = S, x1 = -1, y1 = -1;
      for (let i = 0, k = 0; i < S * S; i++, k += 4) {
        if ((d[k] * 77 + d[k + 1] * 150 + d[k + 2] * 29) >> 8 < 128) {
          m[i] = 1;
          const x = i % S, y = (i - x) / S;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
      if (x1 < 0) return null;
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      return { v: vectorDe(m, S, UNO, x0, y0, w, h), a: w / h };
    };
    const textos = RANGOS.map((r) => ['rango', r, r]).concat([['rango', '10', 'T'], ['aux', '1', '1'], ['aux', '0', '0']]);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of FUENTES) {
      const familia = f === 'system-ui' ? f : `"${f}"`;
      for (const peso of [400, 700]) {
        ctx.font = `${peso} 72px ${familia}`;
        for (const [tipo, etiqueta, txt] of textos) {
          limpiar(); ctx.fillText(txt, S / 2, S / 2);
          const p = extraer(); if (p) lista.push({ tipo, etiqueta, ...p });
        }
        for (const palo of PALOS) {
          limpiar(); ctx.fillText(SIMBOLO[palo], S / 2, S / 2);
          const p = extraer(); if (p) lista.push({ tipo: 'palo', etiqueta: palo, ...p });
        }
      }
    }
    for (const palo of PALOS) {
      limpiar(); trazarPalo(ctx, palo, S / 2, S / 2, 90);
      const p = extraer(); if (p) lista.push({ tipo: 'palo', etiqueta: palo, ...p });
    }
    // Trébol y pica sin rabito: en algunas salas el rabito es tan fino que no se ve.
    for (const palo of ['c', 's']) {
      limpiar(); trazarPalo(ctx, palo, S / 2, S / 2, 90, true);
      const p = extraer(); if (p) lista.push({ tipo: 'palo', etiqueta: palo, ...p });
    }
    // Quita repetidas (tipografías que no existen caen en la misma de reserva).
    const unicas = [];
    for (const p of lista) if (!unicas.some((q) => q.etiqueta === p.etiqueta && distancia(q.v, p.v) < 0.01)) unicas.push(p);
    plantillas = unicas;
    for (const g of aprendidas || []) aprender(g.tipo, g.etiqueta, g.v, g.a);
    return plantillas.length;
  }

  function aprender(tipo, etiqueta, v, a) {
    plantillas.push({ tipo, etiqueta, v: Float32Array.from(v), a, aprendida: true });
  }
  function olvidar() { plantillas = plantillas.filter((p) => !p.aprendida); }

  // ---------- Lectura de una zona ----------
  // Final de mano (algunas mesas): las cartas ganadoras salen con fondo crema y las demás en gris.
  // Si casi toda la superficie de carta es así, la paso a blanco para poder leerla como una carta normal.
  function quitarResaltado(img) {
    const s = img.data;
    let oc = 0, res = 0;
    for (let k = 0; k < s.length; k += 16) {
      const r = s[k], g = s[k + 1], b = s[k + 2];
      const l = (r * 77 + g * 150 + b * 29) >> 8, sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (l > 100 && sat < 90) oc++;
      if ((r > 215 && g > 215 && b < 215 && r - b > 25) || (l > 95 && l < 170 && sat < 25)) res++;
    }
    if (oc < 50 || res / oc < 0.5) return null;
    const d = new Uint8ClampedArray(s);
    for (let k = 0; k < d.length; k += 4) {
      const r = d[k], g = d[k + 1], b = d[k + 2];
      const l = (r * 77 + g * 150 + b * 29) >> 8, sat = Math.max(r, g, b) - Math.min(r, g, b);
      if ((r > 215 && g > 215 && b < 215 && r - b > 25) || (l > 95 && l < 170 && sat < 25)) { d[k] = d[k + 1] = d[k + 2] = 250; }
    }
    return { width: img.width, height: img.height, data: d };
  }

  function leerZona(img) {
    const limpia = quitarResaltado(img);
    if (limpia) {
      // Con el resaltado solo me fío de las cartas leídas con seguridad (un avatar gris no es una carta).
      const r = leerZona2(limpia);
      r.cartas = r.cartas.filter((c) => c.ok);
      r.resaltado = true;
      return r;
    }
    return leerZona2(img);
  }

  function leerZona2(img) {
    const W = img.width, H = img.height, d = img.data, n = W * H;
    const lum = new Uint8Array(n), blanco = new Uint8Array(n);
    for (let i = 0, k = 0; i < n; i++, k += 4) {
      const r = d[k], g = d[k + 1], b = d[k + 2];
      const l = (r * 77 + g * 150 + b * 29) >> 8;
      lum[i] = l;
      if (l > 175 && Math.max(r, g, b) - Math.min(r, g, b) < 80) blanco[i] = 1;
    }
    const labB = new Int32Array(n);
    const { comps: blancos } = etiquetar(blanco, W, 0, 0, W, H, labB, 0);
    const tinta = new Uint8Array(n);
    const labT = new Int32Array(n);
    let ultimoT = 0;
    const cartas = [];
    const depuracion = [];

    for (const b of blancos) {
      if (window.__depurar && b.h >= 10) depuracion.push({ blanco: [b.x0, b.y0, b.w, b.h], fill: +(b.area / (b.w * b.h)).toFixed(2) });
      if (b.h < Math.max(16, 0.22 * H)) continue;              // demasiado bajo para ser una carta
      if (b.area / (b.w * b.h) < 0.4) continue;                 // no es un rectángulo lleno
      if (b.w < 0.3 * b.h) continue;

      // Blanco de referencia de esta carta.
      let sl = 0, cn = 0;
      for (let y = b.y0; y <= b.y1; y += 2) for (let x = b.x0; x <= b.x1; x += 2) {
        const i = y * W + x; if (labB[i] === b.id) { sl += lum[i]; cn++; }
      }
      const ref = sl / Math.max(1, cn);

      // Tinta dentro de la carta.
      const rx = b.x0, ry = b.y0, rw = b.w, rh = b.h;
      // Si la cara es más ancha que alta, algo la tapa por abajo (rótulo de all-in, placa del jugador):
      // calculo el alto real a partir del ancho para no descartar el valor por «demasiado grande».
      const bh = b.h < b.w ? Math.min(1.4 * b.w, 2 * b.h) : b.h;
      for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) {
        const i = y * W + x;
        tinta[i] = labB[i] !== b.id && lum[i] < ref - 70 ? 1 : 0;
      }
      const res = etiquetar(tinta, W, rx, ry, rw, rh, labT, ultimoT);
      ultimoT = res.ultimo;

      const trazos = [];
      for (const t of res.comps) {
        if (t.x0 <= rx || t.y0 <= ry || t.x1 >= rx + rw - 1 || t.y1 >= ry + rh - 1) continue; // toca el borde: no es un signo
        if (t.h < Math.max(5, 0.045 * bh) || t.h > 0.42 * bh) continue;
        if (t.w > 0.5 * bh || t.area < 12) continue;
        // Color medio de la tinta fuerte.
        let sr = 0, sg = 0, sb = 0, sc = 0;
        for (let y = t.y0; y <= t.y1; y++) for (let x = t.x0; x <= t.x1; x++) {
          const i = y * W + x;
          if (labT[i] === t.id && lum[i] < ref - 90) { sr += d[i * 4]; sg += d[i * 4 + 1]; sb += d[i * 4 + 2]; sc++; }
        }
        t.color = sc ? tono(sr / sc, sg / sc, sb / sc) : 'negro';
        t.ids = new Set([t.id]);
        t.v = vectorDe(labT, W, t.ids, t.x0, t.y0, t.w, t.h);
        t.a = t.w / t.h;
        Object.assign(t, clasificar(t.v, t.a, t.color));
        trazos.push(t);
        if (window.__depurar) depuracion.push({ trazo: [t.x0, t.y0, t.w, t.h], tipo: t.tipo, e: t.etiqueta, d: +t.d.toFixed(3), color: t.color });
      }

      // «1» + «0» juntos = 10.
      for (const u of trazos) {
        if (u.etiqueta !== '1' || u.usado) continue;
        const cero = trazos.find((z) => z !== u && !z.usado && (z.etiqueta === '0' || z.etiqueta === 'Q') &&
          z.x0 > u.x0 && z.x0 - u.x1 < 0.6 * u.h && Math.abs(z.y0 - u.y0) < 0.3 * u.h && z.h / u.h > 0.7 && z.h / u.h < 1.4);
        if (!cero) continue;
        cero.usado = true;
        u.ids = new Set([u.id, cero.id]);
        u.x0 = Math.min(u.x0, cero.x0); u.y0 = Math.min(u.y0, cero.y0);
        u.x1 = Math.max(u.x1, cero.x1); u.y1 = Math.max(u.y1, cero.y1);
        u.w = u.x1 - u.x0 + 1; u.h = u.y1 - u.y0 + 1; u.cx = u.x0 + u.w / 2; u.cy = u.y0 + u.h / 2;
        u.v = vectorDe(labT, W, u.ids, u.x0, u.y0, u.w, u.h);
        u.a = u.w / u.h;
        u.tipo = 'rango'; u.etiqueta = '10'; u.d = Math.max(u.d, cero.d);
      }
      // Un «0» suelto arriba en la esquina es una Q de cola corta (algunas mesas).
      for (const z of trazos) {
        if (z.etiqueta === '0' && !z.usado && z.y0 - b.y0 < 0.3 * bh) { z.tipo = 'rango'; z.etiqueta = 'Q'; }
      }

      // El valor siempre va arriba, en la esquina: lo que esté más abajo es dibujo de la carta.
      let valores = trazos.filter((t) => !t.usado && t.tipo === 'rango' && t.d < UMBRAL * 1.3 && t.y0 - b.y0 < 0.3 * bh)
        .sort((p, q) => p.x0 - q.x0);
      // En una misma cara todos los valores miden lo mismo: uno mucho más alto o más bajo es dibujo
      // (la cinta que asoma entre dos cartas, un trozo de figura).
      if (valores.length >= 3) {
        const alturas = valores.map((t) => t.h).sort((p, q) => p - q);
        const med = alturas[Math.floor(alturas.length / 2)];
        valores = valores.filter((t) => Math.abs(t.h - med) <= 0.4 * med);
      }
      const palos = trazos.filter((t) => !t.usado && t.tipo === 'palo' && t.d < UMBRAL * 1.4);
      // Primer pase: qué valores tienen algún palo cerca (para saber cuáles son índices de verdad).
      for (const v of valores) v.parejaOk = palos.some((p) => {
        const dx = p.cx - v.cx, dy = p.cy - v.cy;
        return dx >= -0.6 * v.h && dx <= 2.0 * v.h && dy >= -0.3 * v.h && dy <= 2.9 * v.h && p.h >= 0.35 * v.h && p.h <= 1.9 * v.h;
      });
      valores.forEach((v, k) => {
        let mejor = null, md = Infinity;
        for (const p of palos) {
          if (p.usado) continue;
          const dx = p.cx - v.cx, dy = p.cy - v.cy;
          if (dx < -0.6 * v.h || dx > 2.0 * v.h || dy < -0.3 * v.h || dy > 2.9 * v.h) continue;
          if (p.h < 0.35 * v.h || p.h > 1.9 * v.h) continue;
          const dist = Math.hypot(dx, dy);
          if (dist < md) { md = dist; mejor = p; }
        }
        // Rectángulo de la carta visible, para enseñar la imagen real si hay dudas.
        const x = Math.max(b.x0, Math.round(v.x0 - 0.5 * v.h));
        const sig = valores[k + 1];
        const x2 = sig ? Math.max(x + 4, Math.round(sig.x0 - 0.5 * sig.h)) : b.x1;
        // El palo se decide con todos los símbolos de esta carta (esquina y centro), no con uno solo.
        let palo = null, dPalo = 9;
        if (mejor) {
          const suyos = palos.filter((p) => p === mejor || (!p.usado && p.cx >= x && p.cx <= x2 && p.cy > v.cy &&
            p.color === mejor.color && p.h >= 0.35 * v.h));
          const suma = {};
          for (const p of suyos) {
            p.usado = true;
            const dp = distanciasPalo(p.v, p.a, p.color);
            for (const s of PALOS) suma[s] = (suma[s] || 0) + dp[s];
          }
          for (const s of PALOS) if (suma[s] / suyos.length < dPalo) { dPalo = suma[s] / suyos.length; palo = s; }
        }
        const dist = mejor ? Math.max(v.d, dPalo) : 9;
        // Un valor sin palo solo cuenta si está alineado con los valores de las otras cartas
        // (si no, suele ser parte del dibujo de una figura).
        if (!mejor) {
          const otros = valores.filter((o) => o !== v && o.parejaOk);
          if (otros.length && !otros.some((o) => Math.abs(o.y0 - v.y0) < 0.15 * v.h && Math.abs(o.h - v.h) < 0.25 * v.h)) return;
          if (!otros.length && v.d > UMBRAL) return;
        }
        cartas.push({
          r: v.etiqueta, s: palo, d: dist, ok: !!mejor && dist < UMBRAL,
          x, y: b.y0, w: x2 - x + 1, h: b.h,
          vr: v.v, ar: v.a, vs: mejor ? mejor.v : null, as: mejor ? mejor.a : null,
        });
      });
    }
    cartas.sort((p, q) => p.x - q.x);
    if (window.__depurar) window.__ultimaDepuracion = depuracion;
    return { cartas };
  }

  // Huella pequeña de una zona (8 × 12 colores) para recordar cómo se ve «con cartas tapadas» o «sin cartas».
  function firma(img) {
    const W = img.width, H = img.height, d = img.data, FX = 12, FY = 8;
    const v = new Float32Array(FX * FY * 3);
    for (let j = 0; j < FY; j++) for (let i = 0; i < FX; i++) {
      const x0 = Math.floor(i * W / FX), x1 = Math.max(x0 + 1, Math.floor((i + 1) * W / FX));
      const y0 = Math.floor(j * H / FY), y1 = Math.max(y0 + 1, Math.floor((j + 1) * H / FY));
      let r = 0, g = 0, b = 0, c = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
        const k = (y * W + x) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; c++;
      }
      const o = (j * FX + i) * 3;
      v[o] = r / c / 255; v[o + 1] = g / c / 255; v[o + 2] = b / c / 255;
    }
    return v;
  }

  window.Reconocer = { RANGOS, PALOS, SIMBOLO, UMBRAL, crearPlantillas, aprender, olvidar, leerZona, firma, distancia, trazarPalo, etiquetar };
})();
