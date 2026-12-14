/* Dashboard: acidentes nas rodovias federais ao longo do ano, com feriados.
   Lê data/dados.json e data/uf.geojson (gerados por scripts/etl.py). */
"use strict";

// Esquema branco, preto e vermelho: vermelho marca o destaque (feriados, fins de semana,
// vítimas fatais); preto e cinzas ficam para o resto.
const COR = {
  sage: "#d62828",        // vermelho: série em destaque
  neutra: "#1a1a1a",      // preto: séries de apoio
  sageClaro: "#d6d6d6",   // cinza claro: valores diários
  sageEscuro: "#111111",  // preto: média móvel
  faixaFeriado: "rgba(214, 40, 40, 0.14)",
  texto: "#111111",
  texto2: "#595959",
  grade: "#e8e8e8",
  eixo: "#c4c4c4",
};
const CORES_CLASSE = ["#d62828", "#1a1a1a", "#a6a6a6"];
// Rampa sequencial de um só vermelho, do claro ao escuro. O passo mais claro ainda se
// distingue do fundo branco, para nenhum estado parecer "sem dado".
const RAMPA_VINHO = ["#f6c6c6", "#ee9c9c", "#e26d6d", "#d13d3d", "#a8201f", "#741010"];
const NOME_CURTO = {
  "Confraternização Universal": "Ano Novo",
  "Nossa Senhora Aparecida": "N. Sra. Aparecida",
  "Proclamação da República": "Proclamação",
  "Consciência Negra": "Consc. Negra",
  "Sexta-feira Santa": "Sexta Santa",
};
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const METRICAS = {
  mortos: { col: 3, nome: "Mortes", minus: "mortes", casas: 1 },
  acidentes: { col: 2, nome: "Acidentes", minus: "acidentes", casas: 0 },
  feridos_graves: { col: 4, nome: "Feridos graves", minus: "feridos graves", casas: 1 },
};

const el = (id) => document.getElementById(id);
const S = { d: null, geo: null, charts: {}, cal: null };

/* ---------- Formatação ---------- */
const nf = new Intl.NumberFormat("pt-BR");
const nf1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const media = (v, m) => (METRICAS[m].casas || v < 10 ? nf1.format(v) : nf.format(Math.round(v)));
function compacto(v) {
  if (v >= 1e6) return nf1.format(v / 1e6) + " mi";
  if (v >= 1e4) return nf1.format(v / 1e3) + " mil";
  return nf.format(Math.round(v));
}
const varPct = (a, b) => {
  if (!b) return "–";
  const p = (a / b - 1) * 100;
  return (p >= 0 ? "+" : "−") + nf.format(Math.abs(Math.round(p))) + "%";
};

/* ---------- Calendário ---------- */
function montarCalendario() {
  const d = S.d;
  const [y, m, dd] = d.meta.inicio.split("-").map(Number);
  const ini = Date.UTC(y, m - 1, dd);
  const fimAno = d.meta.anos[d.meta.anos.length - 1];
  const nDias = Math.round((Date.UTC(fimAno, 11, 31) - ini) / 864e5) + 1;
  const ano = new Int16Array(nDias), mes = new Int8Array(nDias), dia = new Int8Array(nDias), sem = new Int8Array(nDias);
  for (let i = 0; i < nDias; i++) {
    const t = new Date(ini + i * 864e5);
    ano[i] = t.getUTCFullYear(); mes[i] = t.getUTCMonth(); dia[i] = t.getUTCDate(); sem[i] = t.getUTCDay();
  }
  const feriadoDoDia = new Array(nDias).fill(null);
  d.feriados.forEach((f) => f.dias.forEach((x) => { if (x >= 0 && x < nDias) feriadoDoDia[x] = f; }));
  S.cal = { nDias, ano, mes, dia, sem, feriadoDoDia };
}

function filtros() {
  return { ano: el("fAno").value ? +el("fAno").value : null, uf: el("fUf").value, metrica: el("fMetrica").value };
}

// Série diária (todos os dias do recorte, inclusive os sem acidente)
function serieDiaria(f, { ignorarUf = false } = {}) {
  const { nDias, ano } = S.cal;
  const col = METRICAS[f.metrica].col;
  const ufIdx = f.uf && !ignorarUf ? S.d.ufs.indexOf(f.uf) : -1;
  const v = new Float64Array(nDias);
  for (const r of S.d.dias) {
    if (ufIdx >= 0 && r[1] !== ufIdx) continue;
    v[r[0]] += r[col];
  }
  const dias = [];
  for (let i = 0; i < nDias; i++) if (!f.ano || ano[i] === f.ano) dias.push(i);
  return { v, dias };
}

/* ---------- Chart.js ---------- */
function configurarChartJs() {
  Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.color = COR.texto2;
  Chart.defaults.borderColor = COR.grade;
  Chart.defaults.animation.duration = 250;
  Object.assign(Chart.defaults.plugins.tooltip, {
    backgroundColor: "#ffffff", titleColor: COR.texto2, bodyColor: COR.texto,
    borderColor: "rgba(11,11,11,0.10)", borderWidth: 1, padding: 10,
    bodyFont: { weight: "600" }, usePointStyle: true, boxPadding: 4,
  });
  Object.assign(Chart.defaults.plugins.legend.labels, { usePointStyle: true, boxWidth: 8, boxHeight: 8 });
}

const fonte = (peso = 400, tam = 12) => `${peso} ${tam}px system-ui, -apple-system, "Segoe UI", sans-serif`;

// Valor na ponta das barras (série única)
const rotuloNaPonta = {
  id: "rotuloNaPonta",
  afterDatasetsDraw(chart, _a, o) {
    if (!o || !o.ativo) return;
    const { ctx } = chart;
    const h = chart.options.indexAxis === "y";
    ctx.save();
    ctx.font = fonte(600, 12);
    ctx.fillStyle = COR.texto;
    chart.getDatasetMeta(0).data.forEach((bar, i) => {
      const t = o.formato(chart.data.datasets[0].data[i]);
      const [x, y] = h ? [bar.x + 6, bar.y] : [bar.x, bar.y - 4];
      ctx.textAlign = h ? "left" : "center";
      ctx.textBaseline = h ? "middle" : "bottom";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 4;
      ctx.lineJoin = "round";
      ctx.strokeText(t, x, y); // halo branco: o rótulo fica legível sobre as linhas de referência
      ctx.fillText(t, x, y);
    });
    ctx.restore();
  },
};

// Linhas de referência tracejadas, com nome e valor
const linhasReferencia = {
  id: "linhasReferencia",
  afterDatasetsDraw(chart, _a, o) {
    if (!o || !o.linhas) return;
    const { ctx, chartArea: ca } = chart;
    const h = chart.options.indexAxis === "y";
    const escala = h ? chart.scales.x : chart.scales.y;
    ctx.save();
    o.linhas.forEach((l, i) => {
      const p = escala.getPixelForValue(l.valor);
      ctx.strokeStyle = COR.texto2;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      if (h) { ctx.moveTo(p, ca.top); ctx.lineTo(p, ca.bottom); } else { ctx.moveTo(ca.left, p); ctx.lineTo(ca.right, p); }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = fonte(600, 11);
      ctx.fillStyle = COR.texto2;
      if (h) {
        ctx.textAlign = "center";
        ctx.textBaseline = i % 2 ? "top" : "bottom";
        ctx.fillText(l.rotulo, p, i % 2 ? ca.bottom + 4 : ca.top - 4);
      } else {
        ctx.textAlign = "right"; ctx.textBaseline = "bottom";
        ctx.fillText(l.rotulo, ca.right, p - 3);
      }
    });
    ctx.restore();
  },
};

// Faixas dos feriados no gráfico diário
const faixasFeriado = {
  id: "faixasFeriado",
  beforeDatasetsDraw(chart, _a, o) {
    if (!o || !o.indices) return;
    const { ctx, chartArea: ca, scales } = chart;
    const passo = (scales.x.getPixelForValue(1) - scales.x.getPixelForValue(0)) || 2;
    ctx.save();
    ctx.fillStyle = COR.faixaFeriado;
    o.indices.forEach((i) => {
      const x = scales.x.getPixelForValue(i);
      ctx.fillRect(x - passo / 2, ca.top, passo, ca.bottom - ca.top);
    });
    ctx.restore();
  },
};

function desenhar(id, config) {
  if (S.charts[id]) S.charts[id].destroy();
  config.plugins = [faixasFeriado, linhasReferencia, rotuloNaPonta];
  S.charts[id] = new Chart(el(id), config);
}
const eixoValor = (fmt) => ({ beginAtZero: true, grid: { color: COR.grade }, border: { display: false }, ticks: { callback: fmt, maxTicksLimit: 6 } });
const eixoCategoria = { grid: { display: false }, border: { color: COR.eixo } };

/* ---------- Tabelas (textContent sempre) ---------- */
function tabela(container, cab, linhas, numericas = [], destaque = null) {
  const t = document.createElement("table");
  const hr = t.createTHead().insertRow();
  cab.forEach((h, i) => {
    const th = document.createElement("th");
    th.textContent = h;
    if (numericas.includes(i)) th.className = "num";
    hr.appendChild(th);
  });
  const tb = t.createTBody();
  linhas.forEach((l, li) => {
    const tr = tb.insertRow();
    if (destaque === li) tr.className = "sel";
    l.forEach((v, i) => {
      const td = tr.insertCell();
      td.textContent = v;
      if (numericas.includes(i)) td.className = "num";
    });
  });
  container.replaceChildren(t);
}

/* ---------- Seções ---------- */
function analisarFeriados(f, serie) {
  const { feriadoDoDia, sem } = S.cal;
  let sC = 0, nC = 0, sF = 0, nF = 0, sW = 0, nW = 0;
  const porNome = new Map();
  for (const i of serie.dias) {
    const v = serie.v[i];
    const fer = feriadoDoDia[i];
    if (fer) {
      sF += v; nF++;
      if (!porNome.has(fer.nome)) porNome.set(fer.nome, { soma: 0, dias: 0, vezes: new Set() });
      const p = porNome.get(fer.nome);
      p.soma += v; p.dias++; p.vezes.add(fer.ano);
    } else {
      sC += v; nC++;
      if (sem[i] === 0 || sem[i] === 6) { sW += v; nW++; }
    }
  }
  const lista = [...porNome.entries()]
    .map(([nome, p]) => ({ nome, media: p.soma / p.dias, soma: p.soma, dias: p.dias, vezes: p.vezes.size }))
    .sort((a, b) => b.media - a.media);
  return { comum: nC ? sC / nC : 0, fds: nW ? sW / nW : 0, feriado: nF ? sF / nF : 0, lista };
}

function renderFeriados(f, an) {
  const m = f.metrica;
  const nomeM = METRICAS[m].minus;
  desenhar("cFeriados", {
    type: "bar",
    data: {
      labels: an.lista.map((x) => x.nome),
      datasets: [{ data: an.lista.map((x) => x.media), backgroundColor: COR.sage, borderRadius: 4, borderSkipped: "start", maxBarThickness: 18 }],
    },
    options: {
      indexAxis: "y",
      maintainAspectRatio: false,
      layout: { padding: { right: 44, top: 18, bottom: 18 } },
      plugins: {
        legend: { display: false },
        rotuloNaPonta: { ativo: true, formato: (v) => media(v, m) },
        linhasReferencia: {
          linhas: [
            { valor: an.comum, rotulo: `Dias comuns ${media(an.comum, m)}` },
            { valor: an.fds, rotulo: `Fins de semana comuns ${media(an.fds, m)}` },
          ],
        },
        tooltip: {
          callbacks: {
            label: (c) => {
              const x = an.lista[c.dataIndex];
              return ` ${media(x.media, m)} ${nomeM} por dia · ${x.dias} dias em ${x.vezes} ano(s)`;
            },
          },
        },
      },
      scales: {
        x: { ...eixoValor((v) => nf.format(v)), display: false, suggestedMax: Math.max(an.fds, an.comum) * 1.05 },
        y: {
          ...eixoCategoria,
          border: { display: false },
          // Em telas estreitas, nomes longos ganham uma versão curta
          ticks: { autoSkip: false, callback: (_v, i) => (innerWidth < 600 ? (NOME_CURTO[an.lista[i].nome] || an.lista[i].nome) : an.lista[i].nome) },
        },
      },
    },
  });
  const acima = an.lista.filter((x) => x.media > an.fds).map((x) => x.nome);
  el("leadFeriados").textContent = acima.length
    ? `Acima até dos fins de semana comuns: ${acima.join(", ")}.`
    : `Nenhum feriado passa da média dos fins de semana comuns (${media(an.fds, m)} por dia).`;
  tabela(el("tblFeriados"), ["Feriado", "Dias", "Total", "Por dia", "vs. dias comuns", "vs. fins de semana"],
    an.lista.map((x) => [x.nome, x.dias, nf.format(x.soma), media(x.media, m), varPct(x.media, an.comum), varPct(x.media, an.fds)]),
    [1, 2, 3, 4, 5]);
}

function renderKpis(f, an) {
  const d = S.d;
  const ufIdx = f.uf ? d.ufs.indexOf(f.uf) : -1;
  let acc = 0, mort = 0, fatais = 0;
  for (const r of d.dias) {
    if (ufIdx >= 0 && r[1] !== ufIdx) continue;
    if (f.ano && S.cal.ano[r[0]] !== f.ano) continue;
    acc += r[2]; mort += r[3]; fatais += r[6];
  }
  const nDias = f.ano ? (f.ano % 4 === 0 ? 366 : 365) : S.cal.nDias;
  el("kAcidentes").textContent = compacto(acc);
  el("kAcidentes").title = nf.format(acc);
  el("kAcidentesSub").textContent = `${nf.format(Math.round(acc / nDias))} por dia em média`;
  el("kMortos").textContent = compacto(mort);
  el("kMortos").title = nf.format(mort);
  el("kMortosSub").textContent = acc ? `1 morte a cada ${nf.format(Math.round(acc / Math.max(mort, 1)))} acidentes` : "";
  const m = f.metrica;
  el("kFeriado").textContent = `${media(an.feriado, m)}/dia`;
  el("kFeriadoSub").textContent =
    `${METRICAS[m].nome} por dia nos feriadões: ${varPct(an.feriado, an.comum)} vs. dias comuns e ${varPct(an.feriado, an.fds)} vs. fins de semana comuns`;
  const pior = an.lista[0];
  el("kPior").textContent = pior ? pior.nome : "–";
  el("kPiorSub").textContent = pior ? `${media(pior.media, m)} ${METRICAS[m].minus} por dia (${varPct(pior.media, an.comum)} vs. dias comuns)` : "";
}

function renderClasse(f) {
  const d = S.d;
  const ufIdx = f.uf ? d.ufs.indexOf(f.uf) : -1;
  const tot = [0, 0, 0];
  for (const [ano, ui, ci, n] of d.por_classe) {
    if ((f.ano && ano !== f.ano) || (ufIdx >= 0 && ui !== ufIdx)) continue;
    tot[ci] += n;
  }
  const soma = tot.reduce((a, b) => a + b, 0) || 1;
  desenhar("cClasse", {
    type: "doughnut",
    data: { labels: d.classificacoes, datasets: [{ data: tot, backgroundColor: CORES_CLASSE, borderColor: "#ffffff", borderWidth: 2, hoverOffset: 4 }] },
    options: {
      cutout: "62%",
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${nf.format(c.parsed)} (${nf1.format((c.parsed / soma) * 100)}%)` } } },
    },
  });
  const ul = el("legClasse");
  ul.replaceChildren();
  d.classificacoes.forEach((c, i) => {
    const li = document.createElement("li");
    const sw = document.createElement("span");
    sw.className = "sw";
    sw.style.background = CORES_CLASSE[i];
    const box = document.createElement("div");
    const st = document.createElement("strong");
    st.textContent = `${nf1.format((tot[i] / soma) * 100)}%`;
    const lb = document.createElement("span");
    lb.className = "lbl";
    lb.textContent = `${c.charAt(0) + c.slice(1).toLowerCase()} · ${compacto(tot[i])}`;
    box.append(st, lb);
    li.append(sw, box);
    ul.appendChild(li);
  });
}

function projetar(geo) {
  let minX = 180, maxX = -180, minY = 90, maxY = -90;
  const anel = (cb) => geo.features.forEach((ft) => {
    const g = ft.geometry;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    polys.forEach((p) => p.forEach((r) => r.forEach(cb)));
  });
  anel(([x, y]) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); });
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const W = 600, esc = W / ((maxX - minX) * k), H = (maxY - minY) * esc;
  const px = ([x, y]) => [((x - minX) * k * esc).toFixed(1), ((maxY - y) * esc).toFixed(1)];
  const caminhos = geo.features.map((ft) => {
    const g = ft.geometry;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    const dAttr = polys.map((p) => p.map((r) => "M" + r.map((c) => px(c).join(",")).join("L") + "Z").join("")).join("");
    return { uf: ft.properties.uf, d: dAttr };
  });
  return { W, H: Math.ceil(H), caminhos };
}

function renderMapa(f) {
  const d = S.d;
  const serieUf = new Map(d.ufs.map((u) => [u, 0]));
  const col = METRICAS[f.metrica].col;
  for (const r of d.dias) {
    if (f.ano && S.cal.ano[r[0]] !== f.ano) continue;
    serieUf.set(d.ufs[r[1]], serieUf.get(d.ufs[r[1]]) + r[col]);
  }
  const max = Math.max(...serieUf.values()) || 1;
  // Classes por quantis: cada tom reúne cerca do mesmo número de estados. Com escala
  // linear, MG, PR e BA puxavam o máximo e quase metade do mapa ficava no tom mais claro.
  const ordenados = [...serieUf.values()].sort((a, b) => a - b);
  const nC = RAMPA_VINHO.length;
  const cortes = [];
  for (let k = 1; k < nC; k++) cortes.push(ordenados[Math.floor((k * ordenados.length) / nC)]);
  const cor = (v) => { let k = 0; while (k < cortes.length && v >= cortes[k]) k++; return RAMPA_VINHO[k]; };

  if (!S.mapa) S.mapa = projetar(S.geo);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${S.mapa.W} ${S.mapa.H}`);
  const tip = el("tip");
  for (const c of S.mapa.caminhos) {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", c.d);
    const v = serieUf.get(c.uf) || 0;
    p.setAttribute("fill", cor(v));
    p.setAttribute("tabindex", "0");
    p.setAttribute("aria-label", `${c.uf}: ${nf.format(v)} ${METRICAS[f.metrica].minus}`);
    if (f.uf === c.uf) p.classList.add("sel");
    const mostrar = (x, y) => {
      tip.replaceChildren();
      const s = document.createElement("strong");
      s.textContent = `${nf.format(v)} ${METRICAS[f.metrica].minus}`;
      tip.append(s, `${c.uf} · clique para filtrar`);
      tip.hidden = false;
      tip.style.left = Math.min(x + 14, innerWidth - tip.offsetWidth - 8) + "px";
      tip.style.top = y + 14 + "px";
    };
    p.addEventListener("pointermove", (e) => mostrar(e.clientX, e.clientY));
    p.addEventListener("focus", () => { const b = p.getBoundingClientRect(); mostrar(b.right, b.top); });
    p.addEventListener("pointerleave", () => { tip.hidden = true; });
    p.addEventListener("blur", () => { tip.hidden = true; });
    const escolher = () => { el("fUf").value = f.uf === c.uf ? "" : c.uf; tip.hidden = true; render(); };
    p.addEventListener("click", escolher);
    p.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); escolher(); } });
    svg.appendChild(p);
  }
  el("mapa").replaceChildren(svg);

  const esc = el("mapaEscala");
  esc.replaceChildren();
  // Legenda em degraus, igual ao mapa: cada caixa é um tom, com o limite inferior embaixo
  const limites = [ordenados[0], ...cortes];
  RAMPA_VINHO.forEach((c, k) => {
    const passo = document.createElement("span");
    passo.className = "passo";
    const sw = document.createElement("i");
    sw.style.background = c;
    const val = document.createElement("small");
    val.textContent = (k ? "≥ " : "") + compacto(limites[k]);
    passo.append(sw, val);
    esc.appendChild(passo);
  });
  esc.parentElement.querySelector(".map-note")?.remove();
  const nota = document.createElement("p");
  nota.className = "map-note";
  nota.textContent = `Cada tom reúne cerca de ${Math.round(ordenados.length / nC)} estados. Maior valor: ${nf.format(max)}.`;
  esc.after(nota);

  const ranking = [...serieUf.entries()].sort((a, b) => b[1] - a[1]);
  const total = ranking.reduce((a, [, v]) => a + v, 0) || 1;
  const sel = ranking.findIndex(([u]) => u === f.uf);
  tabela(el("tblUf"), ["#", "Estado", METRICAS[f.metrica].nome, "% do Brasil"],
    ranking.map(([u, v], i) => [i + 1, u, nf.format(v), nf1.format((v / total) * 100) + "%"]), [0, 2, 3], sel >= 0 ? sel : null);
}

function renderAno(f, serie) {
  const { mes, dia, feriadoDoDia, ano } = S.cal;
  const m = f.metrica;
  let labels, valores, faixas, nomes;
  if (f.ano) {
    labels = serie.dias.map((i) => `${String(dia[i]).padStart(2, "0")}/${MESES[mes[i]]}`);
    valores = serie.dias.map((i) => serie.v[i]);
    nomes = serie.dias.map((i) => (feriadoDoDia[i] ? feriadoDoDia[i].nome : null));
    faixas = serie.dias.map((i, k) => (feriadoDoDia[i] ? k : -1)).filter((k) => k >= 0);
    el("leadAno").textContent = "Faixas vermelhas: feriadões. Barras: valor de cada dia; linha: média móvel de 7 dias.";
  } else {
    // Média de cada data do calendário (dd/mm) entre os anos; 29/02 fica de fora
    const soma = new Map(), qtd = new Map();
    for (const i of serie.dias) {
      if (mes[i] === 1 && dia[i] === 29) continue;
      const k = mes[i] * 100 + dia[i];
      soma.set(k, (soma.get(k) || 0) + serie.v[i]);
      qtd.set(k, (qtd.get(k) || 0) + 1);
    }
    const chaves = [...soma.keys()].sort((a, b) => a - b);
    labels = chaves.map((k) => `${String(k % 100).padStart(2, "0")}/${MESES[Math.floor(k / 100)]}`);
    valores = chaves.map((k) => soma.get(k) / qtd.get(k));
    const fixos = { 1: "Confraternização Universal", 321: "Tiradentes", 401: "Dia do Trabalho", 807: "Independência",
      912: "Nossa Senhora Aparecida", 1002: "Finados", 1015: "Proclamação da República", 1125: "Natal" };
    nomes = chaves.map((k) => fixos[k] || null);
    faixas = nomes.map((n, k) => (n ? k : -1)).filter((k) => k >= 0);
    el("leadAno").textContent = "Média de cada data entre 2017 e 2025. Faixas: feriados de data fixa (escolha um ano para ver também Carnaval, Semana Santa e Corpus Christi).";
  }
  const mm7 = valores.map((_, i) => {
    const a = valores.slice(Math.max(0, i - 3), i + 4);
    return a.reduce((x, y) => x + y, 0) / a.length;
  });
  desenhar("cAno", {
    type: "bar",
    data: {
      labels,
      datasets: [
        { type: "bar", label: f.ano ? "Valor do dia" : "Média da data", data: valores, backgroundColor: COR.sageClaro, barPercentage: 1, categoryPercentage: 1, order: 2 },
        { type: "line", label: "Média móvel de 7 dias", data: mm7, borderColor: COR.sageEscuro, backgroundColor: COR.sageEscuro, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, order: 1 },
      ],
    },
    options: {
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", align: "start" },
        faixasFeriado: { indices: faixas },
        tooltip: {
          callbacks: {
            title: (it) => it[0].label + (nomes[it[0].dataIndex] ? ` · ${nomes[it[0].dataIndex]}` : ""),
            label: (c) => ` ${media(c.parsed.y, m)}  ${c.dataset.label}`,
          },
        },
      },
      scales: {
        x: {
          ...eixoCategoria,
          ticks: { autoSkip: false, maxRotation: 0, callback: (_v, i) => (labels[i].startsWith("01/") ? labels[i].slice(3) : "") },
        },
        y: eixoValor((v) => nf.format(v)),
      },
    },
  });

  // Tabela mensal
  const somaMes = new Array(12).fill(0), diasMes = new Array(12).fill(0);
  for (const i of serie.dias) { somaMes[mes[i]] += serie.v[i]; diasMes[mes[i]]++; }
  tabela(el("tblMes"), ["Mês", "Total", "Média por dia"],
    MESES.map((nm, i) => [nm, nf.format(somaMes[i]), media(diasMes[i] ? somaMes[i] / diasMes[i] : 0, m)]), [1, 2]);
  return { somaMes, diasMes };
}

function renderMes(f, porMes) {
  const m = f.metrica;
  const vals = porMes.somaMes.map((s, i) => (porMes.diasMes[i] ? s / porMes.diasMes[i] : 0));
  desenhar("cMes", {
    type: "bar",
    data: { labels: MESES, datasets: [{ data: vals, backgroundColor: COR.neutra, borderRadius: 4, borderSkipped: "start", maxBarThickness: 22 }] },
    options: {
      maintainAspectRatio: false,
      layout: { padding: { top: 18 } },
      plugins: { legend: { display: false }, rotuloNaPonta: { ativo: true, formato: (v) => media(v, m) },
        tooltip: { callbacks: { label: (c) => ` ${media(c.parsed.y, m)} por dia` } } },
      scales: { x: eixoCategoria, y: { ...eixoValor((v) => nf.format(v)), display: false } },
    },
  });
}

function renderSemana(f, serie) {
  const m = f.metrica;
  const { sem, feriadoDoDia } = S.cal;
  const s = new Array(7).fill(0), n = new Array(7).fill(0);
  for (const i of serie.dias) { if (feriadoDoDia[i]) continue; s[sem[i]] += serie.v[i]; n[sem[i]]++; }
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  const vals = ordem.map((w) => (n[w] ? s[w] / n[w] : 0));
  desenhar("cSemana", {
    type: "bar",
    data: { labels: ordem.map((w) => SEMANA[w]), datasets: [{ data: vals, backgroundColor: ordem.map((w) => (w === 0 || w === 6 ? COR.sage : COR.neutra)), borderRadius: 4, borderSkipped: "start", maxBarThickness: 26 }] },
    options: {
      maintainAspectRatio: false,
      layout: { padding: { top: 18 } },
      plugins: { legend: { display: false }, rotuloNaPonta: { ativo: true, formato: (v) => media(v, m) },
        tooltip: { callbacks: { label: (c) => ` ${media(c.parsed.y, m)} por dia (sem feriados)` } } },
      scales: { x: eixoCategoria, y: { ...eixoValor((v) => nf.format(v)), display: false } },
    },
  });
}

function renderTipo(f) {
  const d = S.d;
  const ufIdx = f.uf ? d.ufs.indexOf(f.uf) : -1;
  const col = { acidentes: 3, mortos: 4, feridos_graves: 5 }[f.metrica];
  const soma = new Array(d.tipos.length).fill(0);
  for (const r of d.por_tipo) {
    if ((f.ano && r[0] !== f.ano) || (ufIdx >= 0 && r[1] !== ufIdx)) continue;
    soma[r[2]] += r[col];
  }
  const top = soma.map((v, i) => [d.tipos[i], v]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 7);
  desenhar("cTipo", {
    type: "bar",
    data: { labels: top.map(([t]) => t), datasets: [{ data: top.map(([, v]) => v), backgroundColor: COR.neutra, borderRadius: 4, borderSkipped: "start", maxBarThickness: 16 }] },
    options: {
      indexAxis: "y",
      maintainAspectRatio: false,
      layout: { padding: { right: 52 } },
      plugins: { legend: { display: false }, rotuloNaPonta: { ativo: true, formato: (v) => compacto(v) },
        tooltip: { callbacks: { label: (c) => ` ${nf.format(c.parsed.x)}` } } },
      scales: { x: { ...eixoValor((v) => nf.format(v)), display: false }, y: { ...eixoCategoria, border: { display: false }, ticks: { autoSkip: false } } },
    },
  });
}

/* ---------- Orquestração ---------- */
function render() {
  const f = filtros();
  el("periodoLabel").textContent = f.ano ? String(f.ano) : "2017–2025";
  document.querySelectorAll(".js-metrica").forEach((s) => { s.textContent = METRICAS[f.metrica].nome; });
  const serie = serieDiaria(f);
  const an = analisarFeriados(f, serie);
  renderKpis(f, an);
  renderFeriados(f, an);
  renderClasse(f);
  renderMapa(f);
  const porMes = renderAno(f, serie);
  renderMes(f, porMes);
  renderSemana(f, serie);
  renderTipo(f);
}

function opcao(sel, v, t) { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); }

function montarInterface() {
  S.d.meta.anos.forEach((a) => opcao(el("fAno"), a, a));
  S.d.ufs.forEach((u) => opcao(el("fUf"), u, u));
  el("filtros").addEventListener("change", render);
  el("filtros").addEventListener("reset", () => setTimeout(render));
  document.querySelectorAll(".btn-table").forEach((b) => {
    b.setAttribute("aria-expanded", "false");
    const rotulo = b.textContent;
    b.addEventListener("click", () => {
      const alvo = el(b.dataset.table);
      alvo.hidden = !alvo.hidden;
      b.setAttribute("aria-expanded", String(!alvo.hidden));
      b.textContent = alvo.hidden ? rotulo : "Ocultar";
    });
  });
  el("metaRegistros").textContent = nf.format(S.d.meta.registros);
  el("metaGerado").textContent = new Date(S.d.meta.gerado_em + "T12:00:00").toLocaleDateString("pt-BR");
}

async function iniciar() {
  document.body.classList.add("loading");
  try {
    const [r1, r2] = await Promise.all([fetch("data/dados.json"), fetch("data/uf.geojson")]);
    if (!r1.ok || !r2.ok) throw new Error("HTTP");
    [S.d, S.geo] = await Promise.all([r1.json(), r2.json()]);
  } catch (e) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "Não foi possível carregar os dados. Abra o dashboard por um servidor web (por exemplo: python -m http.server, dentro da pasta docs).";
    el("conteudo").replaceChildren(p);
    document.body.classList.remove("loading");
    return;
  }
  if (typeof Chart === "undefined") {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "Não foi possível carregar a biblioteca de gráficos (Chart.js). Verifique a conexão e recarregue a página.";
    el("conteudo").replaceChildren(p);
    document.body.classList.remove("loading");
    return;
  }
  montarCalendario();
  configurarChartJs();
  montarInterface();
  render();
  document.body.classList.remove("loading");
}

document.addEventListener("DOMContentLoaded", iniciar);
