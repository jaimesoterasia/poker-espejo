/* Póker espejo · porcentajes VPIP y AF de cada jugador (las dos etiquetas de color sobre su placa).
 *
 * El texto es blanco, estrecho y pequeño, sobre un fondo de cualquier color. Se mide con el canal más bajo de cada píxel
 * (el blanco lo tiene alto; cualquier color, bajo). El «%» del final está siempre: desde él se cuentan las cifras hacia la izquierda.
 * Si pone «VPIP» o «AF» (aún sin datos) o no hay nadie, devuelve null.
 */
(() => {
  'use strict';
  const GX = 10, GY = 14;
  let plantillas = null;
  function signos(img) {
    const W = img.width, H = img.height, d = img.data, n = W * H, m = new Uint8Array(n);
    for (let i = 0, k = 0; i < n; i++, k += 4) m[i] = Math.min(d[k], d[k + 1], d[k + 2]);
    const ya = Math.round(0.16 * H), yb = Math.round(0.86 * H);          // sin los bordes de arriba y abajo (cartas y placa)
    const s = Array.from(m.subarray(ya * W, yb * W)).sort((p, q) => p - q), fondo = s[s.length >> 1], alto = s[Math.floor(s.length * 0.98)];
    if (alto - fondo < 45) return null;
    const u = fondo + 0.55 * (alto - fondo), mask = new Uint8Array(n);
    // Tono de 0 (fondo de esa fila) a 1 (blanco): el hueco del 0 es tan estrecho que en blanco y negro parece un 8.
    const tono = new Float32Array(n);
    for (let y = 0; y < H; y++) {
      const fila = Array.from(m.subarray(y * W, (y + 1) * W)).sort((p, q) => p - q), f = fila[Math.floor(W * 0.15)], r = Math.max(30, alto - f);
      for (let x = 0; x < W; x++) tono[y * W + x] = Math.max(0, Math.min(1, (m[y * W + x] - f) / r));
    }
    for (let i = ya * W; i < yb * W; i++) if (m[i] > u) mask[i] = 1;
    const cs = window.Reconocer.etiquetar(mask, W, 0, 0, W, H, new Int32Array(n), 0).comps.filter((c) => c.area >= 8);
    const gr = cs.filter((c) => c.h >= 0.35 * H);
    if (!gr.length || cs.some((c) => c.w > 0.8 * W)) return null;
    const y0 = Math.min(...gr.map((c) => c.y0)), y1 = Math.max(...gr.map((c) => c.y1)), h = y1 - y0 + 1;
    const x0 = Math.min(...gr.map((c) => c.x0)), x1 = Math.max(...cs.filter((c) => c.h >= 0.12 * H).map((c) => c.x1));
    const col = (x) => { let t = 0; for (let y = y0; y <= y1; y++) t += mask[y * W + x] || 0; return t; };
    const corte = (x) => { let b = Math.round(x), r = Math.round(0.09 * h), mb = b; for (let k = b - r; k <= b + r; k++) if (k > 0 && k < W && (col(k) < col(mb) || (col(k) === col(mb) && Math.abs(k - b) < Math.abs(mb - b)))) mb = k; return mb; };
    const vector = (xa, xb) => {
      while (xa < xb && !col(xa)) xa++; while (xb > xa && !col(xb)) xb--;
      const w = xb - xa + 1, v = new Float32Array(GX * GY);
      if (w < 3) return null;
      for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
        const p0 = Math.floor(xa + (gx * w) / GX), p1 = Math.max(p0 + 1, Math.ceil(xa + ((gx + 1) * w) / GX));
        const q0 = Math.floor(y0 + (gy * h) / GY), q1 = Math.max(q0 + 1, Math.ceil(y0 + ((gy + 1) * h) / GY));
        let t = 0; for (let y = q0; y < q1; y++) for (let x = p0; x < p1; x++) t += tono[y * W + x];
        v[gy * GX + gx] = t / ((p1 - p0) * (q1 - q0));
      }
      return { v, a: w / h };
    };
    const fin = corte(x1 + 1 - 0.95 * h), res = [];
    const pct = vector(fin, x1); if (!pct) return null;
    for (let der = fin; der - x0 > 0.2 * h && res.length < 4;) {
      const izq = der - x0 < 0.72 * h ? x0 : corte(der - 0.57 * h), c = vector(izq, der - 1);
      if (!c) break;
      res.unshift(c); der = izq;
    }
    return { cifras: res, pct };
  }
  const distancia = (c, p) => { let s = 0; for (let i = 0; i < c.v.length; i++) s += Math.abs(c.v[i] - p.v[i]); return s / c.v.length + 0.2 * Math.abs(Math.log(c.a / p.a)); };
  // El 8 se junta en el centro; el 0 está igual de hueco en toda su altura.
  const CINTURA = 0.2;
  function cintura(v) {
    const m = (ys) => { let t = 0; for (const y of ys) t += v[y * GX + 4] + v[y * GX + 5]; return t / (2 * ys.length); };
    return m([6, 7]) - (m([3, 4]) + m([9, 10])) / 2;
  }
  function leer(img) {
    if (!plantillas) plantillas = (window.PLANTILLAS_HUD || []).map((p) => ({ ...p, v: Float32Array.from(p.v) }));
    const s = signos(img);
    if (!s || !s.cifras.length || s.cifras.length > 3 || !plantillas.length) return null;
    const pct = distancia(s.pct, plantillas.find((p) => p.sig === '%'));
    let texto = '', d = 0;
    for (const c of s.cifras) {
      const orden = plantillas.filter((p) => p.sig !== '%').map((p) => [distancia(c, p), p.sig]).sort((p, q) => p[0] - q[0]);
      let sig = orden[0][1];
      if (sig === '0' || sig === '8') sig = cintura(c.v) > CINTURA ? '8' : '0';
      texto += sig; d = Math.max(d, orden[0][0]);
    }
    const valor = Number(texto);
    return { valor, d, pct, ok: d < 0.3 && pct < 0.3 && valor <= 100 && String(valor) === texto };
  }
  window.Hud = { leer, signos, cintura };
})();
