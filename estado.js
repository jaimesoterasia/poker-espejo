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

  // Turno: barra de tiempo verde o amarilla bajo la placa.
  function turno(fuente, a) {
    if (!a || !a.marcas) return null;
    let mejor = null, max = 0.04;
    for (const [id, z] of Object.entries(a.marcas.turno)) {
      const f = fraccion(fuente, z, (r, g, b) => g > 120 && b < 100 && g - b > 70);
      if (f > max) { max = f; mejor = id; }
    }
    return mejor;
  }

  // Nivel de ciegas: número de nivel, tiempo que queda y ciegas del nivel siguiente.
  // La confianza se mide solo en las cifras que se usan (las letras de «Nivel» no cuentan) y cada dato se comprueba
  // con su forma: nivel entre 1 y 60, segundos por debajo de 60, ciega grande = el doble de la pequeña.
  function info(fuente, a) {
    if (!a || !a.info || !window.Numeros) return null;
    const linea = (id) => window.Numeros.leerLinea(recorte(fuente, a.info[id], 64), true);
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
      if ((c.length === 3 || c.length === 4) && Number(c.slice(-2)) < 60) res.tiempo = c.slice(0, -2).padStart(2, '0') + ':' + c.slice(-2);
    }
    const s = linea('siguiente');
    if (s && dCifras(s) < 0.4) {
      const m = s.texto.match(/(\d+)\s*\/\s*(\d+)\D*(\d+)?\D*$/);
      // en la mesa la ciega grande es siempre el doble de la pequeña: si solo difiere una cifra, se corrige.
      const doble = m ? String(2 * Number(m[1])) : '';
      const unaCifra = m && doble.length === m[2].length && [...doble].filter((c, i) => c !== m[2][i]).length <= 1;
      if (m && unaCifra) res.siguiente = { cp: Number(m[1]), cg: Number(doble), ante: m[3] ? Number(m[3]) : null };
    }
    return res;
  }

  // Posiciones: botón, ciega pequeña y ciega grande, en el orden de reparto (rival 1 → rival 2 → yo → rival 1).
  // ocupados: jugadores que siguen en la mesa. Con dos, el botón es también la ciega pequeña.
  function posiciones(btn, ocupados) {
    const orden = ['r1', 'r2', 'yo'].filter((id) => ocupados.includes(id));
    if (!btn || !orden.includes(btn) || orden.length < 2) return {};
    const i = orden.indexOf(btn), sig = (k) => orden[(i + k) % orden.length];
    if (orden.length === 2) return { [btn]: 'BT/CP', [sig(1)]: 'CG' };
    return { [btn]: 'BT', [sig(1)]: 'CP', [sig(2)]: 'CG' };
  }

  window.EstadoMesa = { boton, turno, info, posiciones };
})();
