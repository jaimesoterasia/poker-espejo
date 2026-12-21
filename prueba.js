/* Póker espejo · mesa inventada para probar sin el programa (index.html?prueba).
 * Alterna dos barajas distintas, solapa mis cartas en una de ellas, hace que el rival 2
 * se retire a veces y que los rivales enseñen sus cartas al final de cada mano.
 * window.__verdad guarda lo que hay de verdad en la mesa, para medir aciertos. */
(() => {
  'use strict';
  const W = 1280, H = 720;
  const PALOS = ['s', 'h', 'd', 'c'], SIM = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const VALORES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const DURACION = 14;

  function rectRedondo(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  window.zonasDePrueba = () => ({
    r1c:  { x: 0.258, y: 0.086, w: 0.114, h: 0.142 },
    r1d:  { x: 0.227, y: 0.225, w: 0.177, h: 0.083 },
    r2c:  { x: 0.628, y: 0.086, w: 0.114, h: 0.142 },
    r2d:  { x: 0.597, y: 0.225, w: 0.177, h: 0.083 },
    mesa: { x: 0.332, y: 0.375, w: 0.336, h: 0.169 },
    yo:   { x: 0.422, y: 0.617, w: 0.156, h: 0.144 },
  });

  window.crearPrueba = () => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    let mano, inicio, numero = 0;

    const repartir = () => {
      numero++;
      const baraja = [];
      PALOS.forEach((p) => VALORES.forEach((v) => baraja.push({ v, p })));
      baraja.sort(() => Math.random() - 0.5);
      const dos = () => [baraja.pop(), baraja.pop()];
      mano = {
        estilo: numero % 2 ? 'A' : 'B',
        mias: dos(), r1: dos(), r2: dos(), mesa: [1, 2, 3, 4, 5].map(() => baraja.pop()),
        r2Retira: Math.random() < 0.4,
        fichas: [0, 1, 2].map(() => Math.round(800 + Math.random() * 1500)),
        bote: Math.round(40 + Math.random() * 300),
      };
      inicio = performance.now();
    };
    repartir();

    const rojo = (p) => p === 'h' || p === 'd';
    const cara = (x, y, w, h, k, estilo) => {
      rectRedondo(ctx, x, y, w, h, 7);
      ctx.fillStyle = estilo === 'A' ? '#fbfaf6' : '#f6f1e4'; ctx.fill();
      ctx.strokeStyle = '#b9b2a2'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = rojo(k.p) ? '#c8102e' : '#111';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      if (estilo === 'A') {
        ctx.font = `700 ${h * 0.3}px system-ui`;
        ctx.fillText(k.v, x + 7, y + 6);
        ctx.font = `${h * 0.42}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(SIM[k.p], x + w / 2, y + h * 0.62);
      } else {
        ctx.font = `700 ${h * 0.26}px Constantia, "Palatino Linotype", serif`;
        ctx.fillText(k.v, x + 6, y + 5);
        ctx.font = `${h * 0.17}px "Segoe UI Symbol", sans-serif`;
        ctx.fillText(SIM[k.p], x + 7, y + 5 + h * 0.29);
        ctx.font = `${h * 0.4}px "Segoe UI Symbol", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(SIM[k.p], x + w * 0.6, y + h * 0.68);
      }
      ctx.textAlign = 'left';
    };
    const dorso = (x, y, w, h) => {
      rectRedondo(ctx, x, y, w, h, 7);
      ctx.fillStyle = '#8a1c2b'; ctx.fill();
      ctx.strokeStyle = '#f2e6c8'; ctx.lineWidth = 3; ctx.stroke();
      ctx.save(); rectRedondo(ctx, x + 6, y + 6, w - 12, h - 12, 4); ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2;
      for (let i = -h; i < w; i += 9) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i + h, y + h); ctx.stroke(); }
      ctx.restore();
    };
    // modo: 'tapadas' | 'vistas' | 'nada'
    const jugador = (cx, y, nombre, fichas, cartas, modo, paso = 70) => {
      const cw = 62, ch = 88;
      if (modo !== 'nada') cartas.forEach((k, i) => {
        const x = cx - cw - 4 + i * paso;
        if (modo === 'tapadas') dorso(x, y, cw, ch); else cara(x, y, cw, ch, k, mano.estilo);
      });
      rectRedondo(ctx, cx - 110, y + ch + 8, 220, 52, 26);
      ctx.fillStyle = '#16181d'; ctx.fill();
      ctx.strokeStyle = '#3b4150'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '600 18px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(nombre, cx, y + ch + 30);
      ctx.fillStyle = '#f5c542'; ctx.font = '600 16px system-ui';
      ctx.fillText(modo === 'nada' ? 'Se retira' : fichas.toLocaleString('es-ES') + ' fichas', cx, y + ch + 51);
      ctx.textAlign = 'left';
    };
    const etiqueta = (k) => k.v + k.p;

    const pintar = () => {
      const t = (performance.now() - inicio) / 1000;
      if (t > DURACION) repartir();
      const visibles = t < 3 ? 0 : t < 6 ? 3 : t < 8.5 ? 4 : 5;
      const ensenan = t >= 10.5;
      const modo1 = ensenan ? 'vistas' : 'tapadas';
      const modo2 = mano.r2Retira && t >= 4.5 ? 'nada' : ensenan ? 'vistas' : 'tapadas';

      // Lo que no interesa: menús, vestíbulo, chat, botones y publicidad.
      ctx.fillStyle = '#1b1f27'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#262b36'; ctx.fillRect(0, 0, W, 34);
      ctx.fillStyle = '#9aa3b5'; ctx.font = '14px system-ui'; ctx.textBaseline = 'middle';
      ctx.fillText('Archivo   Mesas   Torneos   Cajero   Ayuda', 14, 17);
      ctx.fillStyle = '#ffcf33'; ctx.fillRect(W - 230, 6, 216, 22);
      ctx.fillStyle = '#222'; ctx.fillText('¡BONO 200 %! Deposita ya', W - 220, 17);

      ctx.fillStyle = '#5b3a1e';
      ctx.beginPath(); ctx.ellipse(W / 2, H * 0.47, 470, 260, 0, 0, Math.PI * 2); ctx.fill();
      const tap = ctx.createRadialGradient(W / 2, H * 0.47, 20, W / 2, H * 0.47, 450);
      tap.addColorStop(0, '#1f7a4d'); tap.addColorStop(1, '#0f4a2d');
      ctx.fillStyle = tap;
      ctx.beginPath(); ctx.ellipse(W / 2, H * 0.47, 446, 238, 0, 0, Math.PI * 2); ctx.fill();

      jugador(W * 0.315, 70, 'Rival_Ana', mano.fichas[0], mano.r1, modo1);
      jugador(W * 0.685, 70, 'Lobo23', mano.fichas[1], mano.r2, modo2);
      jugador(W * 0.5, 452, 'Yo', mano.fichas[2], mano.mias, 'vistas', mano.estilo === 'B' ? 40 : 70);

      const cw = 74, ch = 104, x0 = W / 2 - (5 * cw + 4 * 10) / 2, y0 = 278;
      mano.mesa.forEach((k, i) => {
        if (i < visibles) cara(x0 + i * (cw + 10), y0, cw, ch, k, mano.estilo);
        else { rectRedondo(ctx, x0 + i * (cw + 10), y0, cw, ch, 7); ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2; ctx.stroke(); }
      });
      ctx.fillStyle = '#fff'; ctx.font = '600 16px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('Bote: ' + mano.bote + ' fichas', W / 2, y0 + ch + 26);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#12151b'; ctx.fillRect(10, H - 150, 330, 140);
      ctx.fillStyle = '#7d8699'; ctx.font = '13px system-ui';
      ['Lobo23: suerte a todos', 'Rival_Ana: gg', 'Mesa: mano #' + numero + ' (baraja ' + mano.estilo + ')']
        .forEach((l, i) => ctx.fillText(l, 22, H - 128 + i * 22));
      [['Retirarse', '#a33'], ['Igualar', '#2a6fd6'], ['Subir', '#2a9d55']].forEach(([txt, col], i) => {
        rectRedondo(ctx, W - 470 + i * 152, H - 76, 140, 54, 10); ctx.fillStyle = col; ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = '600 18px system-ui'; ctx.textAlign = 'center';
        ctx.fillText(txt, W - 400 + i * 152, H - 43); ctx.textAlign = 'left';
      });

      const comoVe = (modo, cartas) => modo === 'vistas' ? cartas.map(etiqueta) : modo;
      window.__verdad = {
        mano: numero, t,
        r1: comoVe(modo1, mano.r1), r2: comoVe(modo2, mano.r2),
        mesa: mano.mesa.slice(0, visibles).map(etiqueta), yo: mano.mias.map(etiqueta),
      };
      requestAnimationFrame(pintar);
    };
    pintar();
    return c.captureStream(30);
  };
})();
