/* Póker espejo · estado de la mesa: botón, turno y nivel de ciegas.
 *
 * Usa las marcas que da Localizar.analizar (en píxeles de la imagen analizada):
 *  - botón «D»: disco blanco en uno de los tres sitios fijos (junto a cada jugador);
 *  - turno: la barra de tiempo verde o amarilla bajo la placa del jugador al que le toca;
 *  - nivel: el recuadro de abajo («Nivel 2 · 01:33 · Siguiente nivel 20/40 (5)»).
 */
(() => {
  'use strict';
  const lienzo = document.createElement('canvas');
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });

  function recorte(fuente, z, alto) {
    const sw = Math.max(1, z.x1 - z.x0), sh = Math.max(1, z.y1 - z.y0);
    const e = alto ? alto / sh : 1;
    lienzo.width = Math.max(1, Math.round(sw * e)); lienzo.height = Math.max(1, Math.round(sh * e));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(fuente, z.x0, z.y0, sw, sh, 0, 0, lienzo.width, lienzo.height);
    return ctx.getImageData(0, 0, lienzo.width, lienzo.height);
  }

  // Qué parte de la zona cumple la condición de color.
  function fraccion(fuente, z, cumple) {
    const d = recorte(fuente, z).data;
    let n = 0, t = 0;
    for (let k = 0; k < d.length; k += 4) { t++; if (cumple(d[k], d[k + 1], d[k + 2])) n++; }
    return t ? n / t : 0;
  }

  // Botón: disco blanco o gris claro. Devuelve el jugador o null si está tapado.
  function boton(fuente, a) {
    if (!a || !a.marcas) return null;
    let mejor = null, max = 0.25;
    for (const [id, z] of Object.entries(a.marcas.boton)) {
      const f = fraccion(fuente, z, (r, g, b) => {
        const l = (r * 77 + g * 150 + b * 29) >> 8;
        return l > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 40;
      });
      if (f > max) { max = f; mejor = id; }
    }
    return mejor;
  }

  // Turno: barra de tiempo verde o amarilla bajo la placa. En los últimos segundos se pone naranja y roja, como los bordes de la placa
  // de quien va all-in: por eso el rojo solo vale para el jugador al que ya le tocaba (previo).
  function turno(fuente, a, previo = null) {
    if (!a || !a.marcas) return null;
    let mejor = null, max = 0.04;
    for (const [id, z] of Object.entries(a.marcas.turno)) {
      const deBarra = (r, g, b) => g > 120 && b < 100 && g - b > 70, h = z.y1 - z.y0;
      let f = fraccion(fuente, z, deBarra);
      // Si justo debajo hay el mismo color, es el tapete o el fondo, no la barra.
      if (f > max) f -= fraccion(fuente, { ...z, y0: z.y0 + 2 * h, y1: z.y1 + 2 * h }, deBarra);
      if (f > max) { max = f; mejor = id; }
    }
    if (!mejor && previo && a.marcas.turno[previo]) {
      const z = a.marcas.turno[previo], w = z.x1 - z.x0;
      const dentro = { ...z, x0: z.x0 + 0.2 * w, x1: z.x1 - 0.08 * w };   // sin los bordes de la placa
      if (fraccion(fuente, dentro, (r, g, b) => r > 105 && b < 70 && r - g > 45 && r - b > 70) > 0.03) mejor = previo;
    }
    return mejor;
  }

  // Segundos que le quedan al jugador al que le toca: su placa pone «Time: 13» en lugar del nombre.
  function segundos(fuente, a, id) {
    const z = a && a.placas && a.placas.nombre[id];
    if (!z || !window.Numeros) return null;
    const n = window.Numeros.leerSeguro((alto) => recorte(fuente, z, alto), true, true);
    return n && n.ok && typeof n.valor === 'number' && n.valor <= 99 ? n.valor : null;
  }
  // ¿La placa pone «Time: 13» y no el nombre? Tras los dos puntos queda un hueco y después solo una o dos cifras.
  function esTiempo(fuente, a, id) {
    const z = a && a.placas && a.placas.nombre[id];
    const l = z && window.Numeros ? window.Numeros.leerLinea(recorte(fuente, z, 72)) : null;
    return !!l && / \d{1,2}$/.test(l.texto);
  }
  // Porcentajes de cada jugador: VPIP y AF.
  function porcentajes(fuente, a) {
    if (!a || !a.placas || !window.Hud) return null;
    const res = {};
    for (const id of ['r1', 'r2', 'yo']) {
      const uno = (z) => { const n = window.Hud.leer(recorte(fuente, z, 80)); return n && n.ok ? n.valor : null; };
      res[id] = { vpip: uno(a.placas.vpip[id]), af: uno(a.placas.af[id]) };
    }
    return res;
  }
  // Premio («Pozo: €2»): su altura cambia según el cartel, así que se busca la línea de texto más baja de la zona.
  function premio(fuente, a) {
    if (!a || !a.premio) return null;
    const z = a.premio, y0 = Math.max(0, z.y0), alto = z.y1 - y0;
    if (alto < 8) return null;
    const img = recorte(fuente, { ...z, y0 }), W = img.width, H = img.height, d = img.data, claros = [];
    for (let y = 0; y < H; y++) {
      let n = 0; for (let x = 0; x < W * 0.55; x++) { const k = (y * W + x) * 4; if (d[k] > 170 && d[k + 1] > 75) n++; }
      claros.push(n >= 3);
    }
    const hAro = a.aro.y1 - a.aro.y0;
    for (let y = H - 1; y > 0; y--) {
      if (!claros[y]) continue;
      let ini = y; while (ini > 0 && claros[ini - 1] && y - ini < 0.05 * hAro) ini--;
      const h = y - ini + 1;
      if (h >= 0.018 * hAro) {
        // Solo el ancho del texto (blanco y dorado).
        let xa = W, xb = -1;
        for (let x = 0; x < W; x++) for (let v = ini; v <= y; v++) { const k = (v * W + x) * 4; if (d[k] > 170 && d[k + 1] > 75) { xa = Math.min(xa, x); xb = Math.max(xb, x); } }
        return { x0: z.x0 + xa - 0.2 * h, x1: z.x0 + xb + 1 + 0.2 * h, y0: y0 + ini - 0.15 * h, y1: y0 + y + 1 + 0.15 * h };
      }
      y = ini;
    }
    return null;
  }

  // Mi jugada con las cartas que se ven: la mejor combinación de cinco.
  const ORDEN = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const UNO = ['dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'jota', 'reina', 'rey', 'as'];
  const VARIOS = ['doses', 'treses', 'cuatros', 'cincos', 'seises', 'sietes', 'ochos', 'nueves', 'dieces', 'jotas', 'reinas', 'reyes', 'ases'];
  function jugada(cartas) {
    const cs = cartas.filter((c) => c && c.ok && c.s && ORDEN.includes(String(c.r).replace('T', '10'))).map((c) => ({ v: ORDEN.indexOf(String(c.r).replace('T', '10')), s: c.s }));
    if (cs.length < 2) return null;
    // Carta más alta de la escalera que forman esos valores (el as también vale por debajo del dos), o -1.
    const escalera = (vs) => { const t = new Set(vs); if (t.has(12)) t.add(-1); for (let a = 12; a >= 3; a--) if ([0, 1, 2, 3, 4].every((i) => t.has(a - i))) return a; return -1; };
    const n = {}, palos = {};
    for (const c of cs) { n[c.v] = (n[c.v] || 0) + 1; (palos[c.s] = palos[c.s] || []).push(c.v); }
    const de = (k) => Object.keys(n).map(Number).filter((v) => n[v] >= k).sort((p, q) => q - p);
    const color = Object.values(palos).find((l) => l.length >= 5);
    const ec = color ? escalera(color) : -1, e = escalera(cs.map((c) => c.v));
    const pareja = de(2), trio = de(3), poker = de(4);
    if (ec >= 0) return ec === 12 ? 'Escalera real' : 'Escalera de color ' + aLa(ec);
    if (poker.length) return 'Póker de ' + VARIOS[poker[0]];
    if (trio.length && pareja.length > 1) return `Full de ${VARIOS[trio[0]]} y ${VARIOS[pareja.find((v) => v !== trio[0])]}`;
    if (color) return 'Color ' + aLa(Math.max(...color));
    if (e >= 0) return 'Escalera ' + aLa(e);
    if (trio.length) return 'Trío de ' + VARIOS[trio[0]];
    if (pareja.length > 1) return `Dobles parejas de ${VARIOS[pareja[0]]} y ${VARIOS[pareja[1]]}`;
    if (pareja.length) return 'Pareja de ' + VARIOS[pareja[0]];
    return 'Carta alta: ' + UNO[de(1)[0]];
  }
  const aLa = (v) => (v === 9 || v === 10 ? 'a la ' : 'al ') + UNO[v];

  // Nivel de ciegas: número de nivel, tiempo que queda y ciegas del nivel siguiente.
  // La confianza se mide solo en las cifras que se usan (las letras de «Nivel» no cuentan) y cada dato se comprueba
  // con su forma: nivel entre 1 y 60, segundos por debajo de 60, ciega grande = el doble de la pequeña.
  // Se lee cinco veces, algo desplazado y a distinto tamaño, y vale lo que más se repite: el texto es pequeño y un píxel de
  // desvío en la posición de la mesa puede cortar una cifra.
  function info(fuente, a) {
    if (!a || !a.info || !window.Numeros) return null;
    const alto = a.info.tiempo.y1 - a.info.tiempo.y0, res = {};
    const lecturas = [[0, 64], [0.05, 72], [-0.05, 80], [0.1, 64], [-0.1, 72]].map(([f, px]) => infoEn(fuente, a, f * alto, px));
    for (const k of ['nivel', 'tiempo', 'siguiente']) {
      const votos = {};
      let mejor = null;
      for (const l of lecturas) {
        if (l[k] === null) continue;
        const c = JSON.stringify(l[k]); votos[c] = (votos[c] || 0) + 1;
        if (!mejor || votos[c] > votos[mejor]) mejor = c;
      }
      res[k] = mejor ? JSON.parse(mejor) : null;
    }
    return res;
  }
  function infoEn(fuente, a, dy, px) {
    const linea = (id) => window.Numeros.leerLinea(recorte(fuente, { ...a.info[id], y0: a.info[id].y0 + dy, y1: a.info[id].y1 + dy }, px), true);
    const dCifras = (L, desde = 0) => Math.max(0, ...L.partes.slice(desde).filter((p) => /\d/.test(p.sig)).map((p) => p.d));
    const res = { nivel: null, tiempo: null, siguiente: null };
    const n = linea('nivel');
    if (n) {
      const m = n.texto.replace(/\s+$/, '').match(/(\d+)$/);
      const d = Math.max(0, ...n.partes.slice(-(m ? m[1].length : 1)).map((p) => p.d));
      if (m && d < 0.35 && Number(m[1]) >= 1 && Number(m[1]) <= 60) res.nivel = Number(m[1]);
    }
    const t = linea('tiempo');
    if (t && !/[^\d\s]/.test(t.texto) && dCifras(t) < 0.4) {
      const c = t.texto.replace(/\D/g, '');
      if (c.length === 4 && Number(c.slice(-2)) < 60) res.tiempo = c.slice(0, 2) + ':' + c.slice(-2);
    }
    const s = linea('siguiente');
    if (s && dCifras(s) < 0.4) {
      const m = s.texto.match(/(\d+)\s*\/\s*(\d+)\D*(\d+)?\D*$/);
      // La ciega grande es siempre el doble de la pequeña: si solo difiere una cifra, se corrige la que se ha leído peor.
      const cambios = (p, q) => p.length === q.length ? [...p].filter((c, i) => c !== q[i]).length : 9;
      if (m) {
        const cp = Number(m[1]), cg = Number(m[2]), barra = s.partes.findIndex((p) => p.sig === '/');
        const peor = (l) => Math.max(0, ...l.map((p) => p.d));
        const dcp = peor(s.partes.slice(0, barra)), dcg = peor(s.partes.slice(barra + 1, barra + 1 + m[2].length));
        const porGrande = cg % 2 === 0 && cambios(String(cg / 2), m[1]) <= 1, porPequena = cambios(String(2 * cp), m[2]) <= 1;
        const pequena = porGrande && (!porPequena || dcp > dcg) ? cg / 2 : porPequena ? cp : null;
        if (pequena) res.siguiente = { cp: pequena, cg: 2 * pequena, ante: m[3] ? Number(m[3]) : null };
      }
    }
    return res;
  }

  // Botones de acción (cuando me toca). Cada botón tiene una línea (CHECK, FOLD) o dos (CALL / 30, BET / 60, RAISE A / 120).
  // Devuelve { medio, derecho }, cada uno null (no hay botón) o { filas, letras, valor } con la cifra de la segunda línea.
  function botones(fuente, a) {
    if (!a || !a.botones || !window.Numeros) return null;
    const W0 = fuente.videoWidth || fuente.naturalWidth || fuente.width, H0 = fuente.videoHeight || fuente.naturalHeight || fuente.height;
    const res = {};
    for (const [id, z0] of Object.entries(a.botones)) {
      if (id === 'caja') continue;
      const z = { x0: Math.max(0, z0.x0), y0: Math.max(0, z0.y0), x1: Math.min(W0, z0.x1), y1: Math.min(H0, z0.y1) };
      res[id] = null;
      if (z.x1 - z.x0 < 8 || z.y1 - z.y0 < 8) continue;
      const img = recorte(fuente, z, 120), W = img.width, H = img.height, d = img.data;
      // Fondo del botón: casi negro en su mayor parte (si no, no hay botón: es la mesa o las casillas de preacción).
      let oscuro = 0;
      const mask = new Uint8Array(W * H);
      for (let i = 0, k = 0; i < W * H; i++, k += 4) {
        const r = d[k], g = d[k + 1], b = d[k + 2], l = (r * 77 + g * 150 + b * 29) >> 8;
        if (l < 45) oscuro++;
        if (l > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 60) mask[i] = 1;
      }
      if (oscuro < 0.45 * W * H) continue;
      const lab = new Int32Array(W * H);
      const { comps } = window.Reconocer.etiquetar(mask, W, 0, 0, W, H, lab, 0);
      const signos = comps.filter((c) => c.area >= 6 && c.h >= 0.07 * H && c.h <= 0.4 * H && c.y0 > 0 && c.y1 < H - 1 && c.w <= 1.5 * c.h);
      if (!signos.length) continue;
      // Filas de texto por su centro vertical.
      signos.sort((p, q) => (p.y0 + p.y1) - (q.y0 + q.y1));
      const filas = [];
      for (const c of signos) {
        const cy = (c.y0 + c.y1) / 2, f = filas[filas.length - 1];
        if (f && Math.abs(cy - f.cy) < 0.5 * Math.max(f.h, c.h)) { f.c.push(c); f.y0 = Math.min(f.y0, c.y0); f.y1 = Math.max(f.y1, c.y1); f.h = f.y1 - f.y0 + 1; }
        else filas.push({ cy, y0: c.y0, y1: c.y1, h: c.h, c: [c] });
      }
      const buenas = filas.filter((f) => f.c.length >= 1);
      if (!buenas.length) continue;
      const r = { filas: buenas.length, letras: buenas[0].c.length, valor: null };
      if (buenas.length >= 2) {
        const f = buenas[buenas.length - 1], m = Math.round(0.35 * f.h);
        const y0 = Math.max(0, f.y0 - m), y1 = Math.min(H, f.y1 + m + 1);
        const sub = ctx.getImageData(0, y0, W, y1 - y0);
        const n = window.Numeros.leer(sub);
        if (n && n.ok) r.valor = n.valor;
      }
      res[id] = r;
    }
    res.caja = null;
    const zc = a.botones.caja;
    if (zc && (res.derecho || res.medio)) {
      const z = { x0: Math.max(0, zc.x0), y0: Math.max(0, zc.y0), x1: Math.min(W0, zc.x1), y1: Math.min(H0, zc.y1) };
      if (z.x1 - z.x0 > 8 && z.y1 - z.y0 > 4) {
        const n = window.Numeros.leer(recorte(fuente, z, 64));
        if (n && n.ok && typeof n.valor === 'number') res.caja = n.valor;
      }
    }
    return res;
  }

  // Posiciones: botón  // Posiciones: botón, ciega pequeña y ciega grande, en el orden de reparto (rival 1 → rival 2 → yo → rival 1).
  // ocupados: jugadores que siguen en la mesa. Con dos, el botón es también la ciega pequeña.
  function posiciones(btn, ocupados) {
    const orden = ['r1', 'r2', 'yo'].filter((id) => ocupados.includes(id));
    if (!btn || !orden.includes(btn) || orden.length < 2) return {};
    const i = orden.indexOf(btn), sig = (k) => orden[(i + k) % orden.length];
    if (orden.length === 2) return { [btn]: 'BT/CP', [sig(1)]: 'CG' };
    return { [btn]: 'BT', [sig(1)]: 'CP', [sig(2)]: 'CG' };
  }

  window.EstadoMesa = { boton, turno, segundos, esTiempo, porcentajes, premio, jugada, info, botones, posiciones };
})();
