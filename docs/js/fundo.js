/* Plano de fundo: para-brisa à noite, com gotas de chuva e semáforos vermelhos desfocados.
   Tudo desenhado em canvas, sem imagens externas. Duas camadas:
   - "vidro": a cena desfocada + gotas paradas (redesenhada só no início e onde uma gota escorre);
   - "gotas": as gotas que escorrem (limpa e redesenha a cada quadro, ~30 fps).
   Com prefers-reduced-motion o fundo fica parado. */
"use strict";
(() => {
  const vidro = document.getElementById("fundoVidro");
  const camadaGotas = document.getElementById("fundoGotas");
  if (!vidro || !camadaGotas || !vidro.getContext) return;
  const cV = vidro.getContext("2d");
  const cG = camadaGotas.getContext("2d");
  const parado = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;

  let W = 0, H = 0, dpr = 1, larguraCss = 0, alturaCss = 0;
  let cena = null, cenaNitida = null; // cena desfocada (fundo) e menos desfocada (refração das gotas)
  let moveis = [];
  let raf = 0, ultimo = 0;

  function novaTela(w, h) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  function luz(ctx, x, y, r, rgb, alfa) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${alfa})`);
    g.addColorStop(0.3, `rgba(${rgb},${alfa * 0.6})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }

  function retArred(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Rua molhada à noite: céu escuro, semáforos no vermelho e luzes distantes, com reflexos no asfalto
  function desenharBase(w, h) {
    const base = novaTela(w, h);
    const c = base.getContext("2d");
    const ceu = c.createLinearGradient(0, 0, 0, h);
    ceu.addColorStop(0, "#06070b");
    ceu.addColorStop(0.55, "#0d0e15");
    ceu.addColorStop(1, "#14090b");
    c.fillStyle = ceu;
    c.fillRect(0, 0, w, h);

    const u = Math.min(w, h) * 0.06;
    const horizonte = h * 0.6;

    // brilho avermelhado baixo, como a rua refletindo os sinais
    luz(c, w * 0.5, horizonte, Math.max(w, h) * 0.6, "120,16,20", 0.35);

    // luzes distantes (faróis traseiros e sinais ao fundo)
    const nDist = Math.round((w * h) / (u * u * 6));
    for (let i = 0; i < nDist; i++) {
      const x = rnd(0, w), y = rnd(h * 0.32, horizonte + u);
      const quente = Math.random() < 0.18;
      luz(c, x, y, rnd(u * 0.25, u * 0.9), quente ? "255,170,120" : "255,40,40", rnd(0.12, quente ? 0.25 : 0.45));
    }

    // semáforos: caixa escura, vermelho aceso, amarelo e verde apagados
    const semaforos = [
      { x: 0.14, y: 0.2, s: 1.25 },
      { x: 0.8, y: 0.14, s: 1.5 },
      { x: 0.5, y: 0.3, s: 0.75 },
      { x: 0.32, y: 0.36, s: 0.55 },
      { x: 0.93, y: 0.4, s: 0.6 },
    ];
    for (const s of semaforos) {
      const x = s.x * w, y = s.y * h, k = u * s.s;
      // poste
      c.fillStyle = "#040406";
      c.fillRect(x - k * 0.08, y + k * 2.4, k * 0.16, h);
      // caixa
      retArred(c, x - k * 0.55, y - k * 0.6, k * 1.1, k * 3, k * 0.2);
      c.fill();
      // vermelho aceso
      luz(c, x, y, k * 3.2, "255,30,30", 0.5);
      luz(c, x, y, k * 0.9, "255,90,80", 0.9);
      c.fillStyle = "#ff4a3d";
      c.beginPath(); c.arc(x, y, k * 0.34, 0, TAU); c.fill();
      // amarelo e verde apagados
      c.fillStyle = "rgba(70,48,12,0.75)";
      c.beginPath(); c.arc(x, y + k * 0.9, k * 0.3, 0, TAU); c.fill();
      c.fillStyle = "rgba(14,48,30,0.75)";
      c.beginPath(); c.arc(x, y + k * 1.8, k * 0.3, 0, TAU); c.fill();
      // reflexo do vermelho no asfalto molhado
      const ry = Math.max(horizonte, y + k * 3);
      const ref = c.createLinearGradient(0, ry, 0, h);
      ref.addColorStop(0, "rgba(255,40,40,0.28)");
      ref.addColorStop(1, "rgba(255,40,40,0)");
      c.fillStyle = ref;
      c.fillRect(x - k * 0.35, ry, k * 0.7, h - ry);
    }
    return base;
  }

  function desfocar(base, px, extra = "") {
    const t = novaTela(base.width, base.height);
    const c = t.getContext("2d");
    c.filter = `blur(${px}px) ${extra}`;
    c.drawImage(base, 0, 0);
    c.filter = "none";
    return t;
  }

  // Uma gota funciona como lente: mostra a cena ao redor, invertida e encolhida
  function gota(ctx, x, y, r, alongar = 1) {
    const ry = r * alongar;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y, r, ry, 0, 0, TAU);
    ctx.clip();
    const k = 9; // a gota "enxerga" uma área bem maior que ela, como uma lente grande-angular
    const sw = r * 2 * k, sh = ry * 2 * k;
    const sx = Math.max(0, Math.min(W - sw, x - sw / 2));
    const sy = Math.max(0, Math.min(H - sh, y - sh / 2));
    ctx.translate(x, y);
    ctx.scale(1, -1);
    ctx.drawImage(cenaNitida, sx, sy, Math.min(sw, W), Math.min(sh, H), -r, -ry, r * 2, ry * 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // borda escura e brilho
    ctx.fillStyle = "rgba(255,235,235,0.07)";
    ctx.fillRect(x - r, y - ry, r * 2, ry * 2);
    const borda = ctx.createRadialGradient(x, y - ry * 0.15, r * 0.6, x, y, Math.max(r, ry));
    borda.addColorStop(0, "rgba(0,0,0,0)");
    borda.addColorStop(1, "rgba(0,0,0,0.38)");
    ctx.fillStyle = borda;
    ctx.fillRect(x - r, y - ry, r * 2, ry * 2);
    ctx.restore();
    if (r > 2 * dpr) {
      // aro claro embaixo (a luz se concentra na base da gota) e reflexo em cima
      ctx.strokeStyle = "rgba(255,190,190,0.35)";
      ctx.lineWidth = Math.max(1, r * 0.12);
      ctx.beginPath();
      ctx.ellipse(x, y, r * 0.86, ry * 0.86, 0, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.beginPath();
      ctx.ellipse(x - r * 0.32, y - ry * 0.42, r * 0.2, ry * 0.13, -0.6, 0, TAU);
      ctx.fill();
    }
  }

  function gotaParada(ctx) {
    const sorte = Math.random();
    const r = (sorte < 0.1 ? rnd(6, 11) : sorte < 0.45 ? rnd(3, 6) : rnd(1.2, 3)) * dpr;
    gota(ctx, rnd(0, W), rnd(0, H), r, rnd(1, 1.15));
  }

  function novaMovel(noTopo) {
    return {
      x: rnd(0, W),
      y: noTopo ? rnd(-H * 0.2, 0) : rnd(0, H * 0.7),
      r: rnd(6, 11) * dpr,
      v: 0,
      pausa: rnd(0, 60),
    };
  }

  function montar() {
    dpr = Math.min(window.devicePixelRatio || 1, innerWidth < 760 ? 1 : 1.5);
    larguraCss = document.documentElement.clientWidth;
    alturaCss = Math.max(innerHeight, alturaCss);
    W = Math.round(larguraCss * dpr);
    H = Math.round(alturaCss * dpr);
    for (const cv of [vidro, camadaGotas]) { cv.width = W; cv.height = H; }

    const base = desenharBase(W, H);
    cena = desfocar(base, 16 * dpr);
    cenaNitida = desfocar(base, 3 * dpr, "brightness(1.9) saturate(1.3)");

    cV.drawImage(cena, 0, 0);
    // névoa fina de gotículas
    const nNevoa = Math.round((W * H) / (dpr * dpr * 900));
    for (let i = 0; i < nNevoa; i++) {
      cV.fillStyle = "rgba(255,220,220,0.06)";
      cV.beginPath(); cV.arc(rnd(0, W), rnd(0, H), rnd(0.4, 1.1) * dpr, 0, TAU); cV.fill();
    }
    const nGotas = Math.round((W * H) / (dpr * dpr * 3200));
    for (let i = 0; i < nGotas; i++) gotaParada(cV);

    const nMoveis = parado ? 0 : innerWidth < 760 ? 5 : 11;
    moveis = Array.from({ length: nMoveis }, () => novaMovel(false));
    cG.clearRect(0, 0, W, H);
    if (parado) for (let i = 0; i < 8; i++) gota(cV, rnd(0, W), rnd(0, H), rnd(6, 11) * dpr, 1.15);
  }

  function quadro(t) {
    raf = requestAnimationFrame(quadro);
    if (t - ultimo < 33) return; // ~30 fps
    ultimo = t;
    cG.clearRect(0, 0, W, H);
    for (const m of moveis) {
      if (m.pausa > 0) { m.pausa--; }
      else {
        m.v = Math.min(3.2 * dpr, Math.max(0, m.v + rnd(-0.08, 0.16) * dpr));
        if (Math.random() < 0.01) m.pausa = rnd(10, 50);
        const anterior = m.y;
        m.y += m.v;
        m.x += rnd(-0.35, 0.35) * dpr;
        // rastro: a gota limpa o vidro por onde passa
        if (m.y > anterior) {
          cV.save();
          cV.beginPath();
          cV.ellipse(m.x, m.y - m.r * 0.6, m.r * 0.55, m.r * 0.9, 0, 0, TAU);
          cV.clip();
          cV.drawImage(cena, 0, 0);
          cV.restore();
          if (Math.random() < 0.06) gota(cV, m.x + rnd(-1, 1) * dpr, m.y - m.r * 1.6, m.r * rnd(0.18, 0.3));
        }
      }
      if (m.y - m.r > H) Object.assign(m, novaMovel(true));
      gota(cG, m.x, m.y, m.r, 1.18);
    }
    // a chuva continua: novas gotas pequenas aparecem no vidro
    if (Math.random() < 0.7) gotaParada(cV);
  }

  function iniciar() {
    cancelAnimationFrame(raf);
    montar();
    if (!parado && !document.hidden) raf = requestAnimationFrame(quadro);
  }

  let espera = 0;
  addEventListener("resize", () => {
    // no celular, a barra de endereço muda a altura ao rolar: só remonta se a largura mudar
    // ou se a tela crescer de verdade
    if (document.documentElement.clientWidth === larguraCss && innerHeight <= alturaCss) return;
    clearTimeout(espera);
    espera = setTimeout(() => { if (document.documentElement.clientWidth !== larguraCss) alturaCss = 0; iniciar(); }, 200);
  });
  document.addEventListener("visibilitychange", () => {
    cancelAnimationFrame(raf);
    if (!document.hidden && !parado) raf = requestAnimationFrame(quadro);
  });

  iniciar();
})();
