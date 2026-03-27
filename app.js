/* ============================================================
   Loteria da Sorte — app.js
   Consome a API pública da Caixa Econômica Federal
   ============================================================ */

'use strict';

// ────────────────────────────────────────────────
// Configuração por loteria
// ────────────────────────────────────────────────
const LOTERIAS = {
  megasena:      { nome: 'Mega-Sena',    qtd: 6,  min: 1,  max: 60  },
  lotofacil:     { nome: 'Lotofácil',    qtd: 15, min: 1,  max: 25  },
  quina:         { nome: 'Quina',        qtd: 5,  min: 1,  max: 80  },
  lotomania:     { nome: 'Lotomania',    qtd: 20, min: 1,  max: 100 },
  duplasena:     { nome: 'Dupla Sena',   qtd: 6,  min: 1,  max: 50  },
  diadesorte:    { nome: 'Dia de Sorte', qtd: 7,  min: 1,  max: 31  },
  supersete:     { nome: 'Super Sete',   qtd: 7,  min: 0,  max: 9   },
  maismilionaria:{ nome: '+Milionária',  qtd: 6,  min: 1,  max: 50  },
  timemania:     { nome: 'Timemania',    qtd: 7,  min: 1,  max: 80  },
};

// Feature 5: Prize tier thresholds per lottery
const FAIXAS_LOTERIA = {
  megasena:       [{faixa:1,acertos:6},{faixa:2,acertos:5},{faixa:3,acertos:4}],
  lotofacil:      [{faixa:1,acertos:15},{faixa:2,acertos:14},{faixa:3,acertos:13},{faixa:4,acertos:12},{faixa:5,acertos:11}],
  quina:          [{faixa:1,acertos:5},{faixa:2,acertos:4},{faixa:3,acertos:3}],
  lotomania:      [{faixa:1,acertos:20},{faixa:2,acertos:19},{faixa:3,acertos:18},{faixa:4,acertos:17},{faixa:5,acertos:16},{faixa:6,acertos:15},{faixa:7,acertos:0}],
  duplasena:      [{faixa:1,acertos:6},{faixa:2,acertos:5},{faixa:3,acertos:4}],
  diadesorte:     [{faixa:1,acertos:7},{faixa:2,acertos:6},{faixa:3,acertos:5},{faixa:4,acertos:4}],
  supersete:      [{faixa:1,acertos:7},{faixa:2,acertos:6},{faixa:3,acertos:5},{faixa:4,acertos:4},{faixa:5,acertos:3},{faixa:6,acertos:2},{faixa:7,acertos:1}],
  maismilionaria: [{faixa:1,acertos:6},{faixa:2,acertos:5},{faixa:3,acertos:4},{faixa:4,acertos:3},{faixa:5,acertos:2}],
  timemania:      [{faixa:1,acertos:7},{faixa:2,acertos:6},{faixa:3,acertos:5},{faixa:4,acertos:4},{faixa:5,acertos:3}],
};

// Feature 5: Ticket costs per lottery (BRL)
const CUSTO_BILHETE = {
  megasena: 5, lotofacil: 3, quina: 2.5, lotomania: 3,
  duplasena: 2.5, diadesorte: 2, supersete: 2.5,
  maismilionaria: 6, timemania: 3,
};

// API comunitária com histórico completo (desde o concurso 1)
const API_BASE  = 'https://loteriascaixa-api.herokuapp.com/api';
const API_BASE2 = 'https://servicebus2.caixa.gov.br/portaldeloterias/api'; // fallback
const PROXY     = 'https://corsproxy.io/?url=';

// ────────────────────────────────────────────────
// Normaliza a resposta da API para um formato uniforme
// Suporta formato da API comunitária e da Caixa direta
// ────────────────────────────────────────────────
function normalizar(raw) {
  const dezenas  = raw.dezenas     || raw.listaDezenas  || [];
  const trevos   = raw.trevos      || raw.listaTrevos   || [];
  const mesSorte = raw.mesSorte
    || (raw.nomeTimeCoracaoMesSorte || '').replace(/\0/g, '').trim()
    || null;

  const premiacoes = (raw.premiacoes || raw.listaRateioPremio || []).map(p => ({
    faixa:       p.faixa,
    descricao:   p.descricao   || p.descricaoFaixa || '',
    ganhadores:  p.ganhadores  ?? p.numeroDeGanhadores ?? 0,
    valorPremio: p.valorPremio ?? 0,
  }));

  return {
    concurso:    raw.concurso  || raw.numero || 0,
    data:        raw.data      || raw.dataApuracao || '',
    local:       raw.local     || [raw.localSorteio, raw.nomeMunicipioUFSorteio].filter(Boolean).join(' — ') || '',
    acumulou:    raw.acumulou  ?? raw.acumulado ?? false,
    dezenas,
    trevos,
    mesSorte,
    premiacoes,
    proximoConcurso:              raw.proximoConcurso || raw.numeroConcursoProximo || 0,
    valorEstimadoProximoConcurso: raw.valorEstimadoProximoConcurso || 0,
  };
}

// ────────────────────────────────────────────────
// Estado global
// ────────────────────────────────────────────────
let dadosCarregados = [];
let frequencia      = {};
let loteriaAtual    = '';

// ────────────────────────────────────────────────
// Elementos do DOM
// ────────────────────────────────────────────────
const selLoteria     = document.getElementById('loteria-select');
const inputConcursos = document.getElementById('concursos-input');
const btnAnalisar    = document.getElementById('btn-analisar');
const loader         = document.getElementById('loader');
const loaderText     = document.getElementById('loader-text');
const erroDiv        = document.getElementById('erro');

const secUltimo         = document.getElementById('ultimo-resultado');
const secEstat          = document.getElementById('estatisticas');
const secSugestao       = document.getElementById('sugestao');
const secAtraso         = document.getElementById('atraso-section');
const secParidade       = document.getElementById('paridade-section');
const secConsecutivos   = document.getElementById('consecutivos-section');
const secPares          = document.getElementById('pares-section');
const secRoi            = document.getElementById('roi-section');

// ────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────
function mostrar(el)  { el.classList.remove('hidden'); }
function esconder(el) { el.classList.add('hidden'); }

function mostrarErro(msg) { erroDiv.textContent = msg; mostrar(erroDiv); }
function limparErro()     { esconder(erroDiv); erroDiv.textContent = ''; }

function setLoader(ativo, texto = 'Carregando resultados...') {
  loaderText.textContent = texto;
  ativo ? mostrar(loader) : esconder(loader);
}

function criarBola(numero, classe = '') {
  const b = document.createElement('div');
  b.className = 'bola' + (classe ? ' ' + classe : '');
  b.textContent = String(numero).padStart(2, '0');
  return b;
}

function brlFormat(valor) {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ────────────────────────────────────────────────
// Fetch com fallback para proxy CORS
// ────────────────────────────────────────────────
async function fetchJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function fetchConcurso(loteria, numero = '') {
  const sufixo = numero ? `/${numero}` : '/latest';
  const url    = `${API_BASE}/${loteria}${sufixo}`;

  // Tenta API comunitária diretamente
  try {
    return normalizar(await fetchJson(url));
  } catch (_) { /* tenta proxy */ }

  // Fallback: via proxy CORS
  try {
    return normalizar(await fetchJson(PROXY + encodeURIComponent(url)));
  } catch (_) { /* tenta API da Caixa */ }

  // Último recurso: API oficial da Caixa
  const urlCaixa = `${API_BASE2}/${loteria}${numero ? '/' + numero : ''}`;
  return normalizar(await fetchJson(PROXY + encodeURIComponent(urlCaixa)));
}

// ────────────────────────────────────────────────
// Renderizar último resultado
// ────────────────────────────────────────────────
function renderUltimoResultado(d) {
  document.getElementById('resultado-info').innerHTML = `
    <span><strong>Concurso:</strong> ${d.concurso}</span>
    <span><strong>Data:</strong> ${d.data}</span>
    <span><strong>Local:</strong> ${d.local || '–'}</span>
    <span><strong>Acumulou:</strong> ${d.acumulou ? 'Sim' : 'Não'}</span>
  `;

  const dezWrap = document.getElementById('resultado-dezenas');
  dezWrap.innerHTML = '';
  d.dezenas.forEach(n => dezWrap.appendChild(criarBola(n)));

  const extras = document.getElementById('resultado-extras');
  extras.innerHTML = '';

  if (d.trevos.length) {
    extras.insertAdjacentHTML('beforeend', '<p style="font-size:.85rem;color:var(--gray);margin:.5rem 0 .25rem">Trevos:</p>');
    const w = document.createElement('div'); w.className = 'dezenas';
    d.trevos.forEach(t => w.appendChild(criarBola(t, 'trevo')));
    extras.appendChild(w);
  }

  if (d.mesSorte) {
    extras.insertAdjacentHTML('beforeend', `<p style="font-size:.85rem;color:var(--gray);margin:.5rem 0 .25rem">Mês/Time: <strong>${d.mesSorte}</strong></p>`);
  }

  const faixa1 = d.premiacoes.find(p => p.faixa === 1);
  const premioEl = document.getElementById('resultado-premio');
  if (faixa1) {
    const txt = d.acumulou
      ? `Acumulado — Próximo estimado: <strong>${brlFormat(d.valorEstimadoProximoConcurso)}</strong>`
      : `${faixa1.ganhadores} ganhador(es) — <strong>${brlFormat(faixa1.valorPremio)}</strong> cada`;
    premioEl.innerHTML = `Prêmio principal: ${txt}`;
  }

  mostrar(secUltimo);
}

// ────────────────────────────────────────────────
// Frequência
// ────────────────────────────────────────────────
function calcularFrequencia(resultados) {
  const freq = {};
  resultados.forEach(r => {
    r.dezenas.forEach(n => {
      const num = parseInt(n, 10);
      freq[num] = (freq[num] || 0) + 1;
    });
  });
  return freq;
}

// ────────────────────────────────────────────────
// Renderizar estatísticas
// ────────────────────────────────────────────────
function renderEstatisticas(freq, total) {
  document.getElementById('stat-concursos-count').textContent = total;

  const sorted = Object.entries(freq)
    .map(([n, c]) => ({ num: parseInt(n, 10), count: c }))
    .sort((a, b) => b.count - a.count);

  const maxCount = sorted[0]?.count || 1;

  // Feature 1: calculate delay map before rendering lists
  const delayMap = calcularAtraso(dadosCarregados);

  renderNumList(document.getElementById('mais-sorteados'), sorted.slice(0, 10), maxCount, 'quente', delayMap);
  renderNumList(document.getElementById('menos-sorteados'), [...sorted].reverse().slice(0, 10), maxCount, 'frio', delayMap);
  renderChart([...sorted].sort((a, b) => a.num - b.num), maxCount);

  mostrar(secEstat);
}

function renderNumList(container, items, maxCount, classe, delayMap) {
  container.innerHTML = '';
  container.className = `numeros-lista ${classe}`;
  items.forEach(({ num, count }) => {
    const pct = Math.round((count / maxCount) * 100);
    const delay = delayMap ? (delayMap[num] !== undefined ? delayMap[num] : '—') : null;
    const delayHtml = delay !== null
      ? `<span class="delay-badge" style="background:${getDelayColor(delay, dadosCarregados.length)}">${typeof delay === 'number' ? `${delay} atr.` : delay}</span>`
      : '';
    container.insertAdjacentHTML('beforeend', `
      <div class="num-item">
        <span class="num-label">${String(num).padStart(2, '0')}</span>
        <div class="bar-wrap"><div class="bar-fill" style="width:${pct}%"></div></div>
        <span class="num-count">${count}×</span>
        ${delayHtml}
      </div>
    `);
  });
}

function renderChart(allNums, maxCount) {
  const container = document.getElementById('chart-frequencia');
  container.innerHTML = '';
  const MAX_H = 100;
  const inner = document.createElement('div');
  inner.className = 'chart-inner';

  allNums.forEach(({ num, count }) => {
    const h = Math.max(4, Math.round((count / maxCount) * MAX_H));
    const wrap = document.createElement('div');
    wrap.className = 'chart-bar-wrap';
    wrap.innerHTML = `
      <div class="chart-bar" style="height:${h}px"></div>
      <span class="chart-bar-label">${String(num).padStart(2, '0')}</span>
      <span class="chart-bar-tip">${String(num).padStart(2, '0')}: ${count}×</span>
    `;
    inner.appendChild(wrap);
  });

  container.appendChild(inner);
}

// ────────────────────────────────────────────────
// Feature 1: Análise de Atraso
// ────────────────────────────────────────────────

/**
 * Returns a map of { number -> how many draws ago it last appeared }.
 * 0 = appeared in the most recent draw.
 * Draws are ordered newest-first (dadosCarregados[0] is the most recent).
 */
function calcularAtraso(resultados) {
  const delayMap = {};
  // resultados[0] is the latest draw
  for (let i = 0; i < resultados.length; i++) {
    const dezenas = resultados[i].dezenas.map(n => parseInt(n, 10));
    dezenas.forEach(n => {
      if (delayMap[n] === undefined) {
        delayMap[n] = i; // i draws ago
      }
    });
  }
  return delayMap;
}

/**
 * Returns an HSL color string interpolated from green (low delay) to red (high delay).
 */
function getDelayColor(delay, totalDraws) {
  if (typeof delay !== 'number') return '#9ca3af';
  // Normalize: 0 = green (120°), totalDraws = red (0°)
  const ratio = Math.min(1, delay / Math.max(1, totalDraws * 0.5));
  const hue = Math.round(120 - ratio * 120); // 120 green → 0 red
  const sat = 75;
  const lgt = 40;
  return `hsl(${hue},${sat}%,${lgt}%)`;
}

function renderAtraso(resultados) {
  const delayMap = calcularAtraso(resultados);

  // Sort by delay descending (most overdue first), take top 15
  const sorted = Object.entries(delayMap)
    .map(([n, d]) => ({ num: parseInt(n, 10), delay: d }))
    .sort((a, b) => b.delay - a.delay)
    .slice(0, 15);

  const maxDelay = sorted[0]?.delay || 1;
  const container = document.getElementById('atraso-lista');
  container.innerHTML = '';

  sorted.forEach(({ num, delay }, idx) => {
    const pct = Math.round((delay / maxDelay) * 100);
    const color = getDelayColor(delay, resultados.length);
    const item = document.createElement('div');
    item.className = 'atraso-item';
    item.innerHTML = `
      <span class="atraso-rank">${idx + 1}.</span>
      <div class="atraso-num" style="background:${color}">${String(num).padStart(2, '0')}</div>
      <div class="atraso-bar-wrap">
        <div class="atraso-bar-fill" style="width:${pct}%;background:${color}"></div>
      </div>
      <span class="atraso-valor">${delay === 0 ? 'Sorteado agora' : `${delay} concurso${delay !== 1 ? 's' : ''} atrás`}</span>
    `;
    container.appendChild(item);
  });

  mostrar(secAtraso);
}

// ────────────────────────────────────────────────
// Feature 2: Paridade & Distribuição por Décadas
// ────────────────────────────────────────────────

/**
 * Calcula a média histórica de ímpares e pares por sorteio.
 * Returns { mediaImpares, mediaPares }
 */
function calcularMediaParidade(resultados) {
  let totalImpares = 0;
  let totalPares   = 0;
  resultados.forEach(r => {
    r.dezenas.forEach(n => {
      const num = parseInt(n, 10);
      if (num % 2 === 0) totalPares++;
      else totalImpares++;
    });
  });
  const n = resultados.length;
  return {
    mediaImpares: totalImpares / n,
    mediaPares:   totalPares / n,
  };
}

/**
 * Calcula a média de números por faixa de dezenas (01-10, 11-20, etc.)
 * Returns array of { label, media }
 */
function calcularMediaDecadas(resultados, cfg) {
  const { min, max } = cfg;
  const range = max - min + 1;
  const bucketSize = 10;

  // Build buckets aligned to the number range
  const buckets = [];
  for (let start = min; start <= max; start += bucketSize) {
    const end = Math.min(start + bucketSize - 1, max);
    buckets.push({ start, end, total: 0 });
  }

  resultados.forEach(r => {
    r.dezenas.forEach(n => {
      const num = parseInt(n, 10);
      for (const b of buckets) {
        if (num >= b.start && num <= b.end) { b.total++; break; }
      }
    });
  });

  return buckets.map(b => ({
    label: `${String(b.start).padStart(2,'0')}–${String(b.end).padStart(2,'0')}`,
    media: b.total / resultados.length,
  }));
}

function renderParidade(resultados) {
  const cfg = LOTERIAS[loteriaAtual];
  const { mediaImpares, mediaPares } = calcularMediaParidade(resultados);
  const decadas = calcularMediaDecadas(resultados, cfg);

  const maxPar = Math.max(mediaImpares, mediaPares);
  const parEl = document.getElementById('paridade-bars');
  parEl.innerHTML = '';

  const rows = [
    { label: 'Ímpares', val: mediaImpares, color: '#3b82f6' },
    { label: 'Pares',   val: mediaPares,   color: '#10b981' },
  ];

  rows.forEach(({ label, val, color }) => {
    const pct = Math.round((val / maxPar) * 100);
    parEl.insertAdjacentHTML('beforeend', `
      <div class="paridade-row">
        <span class="paridade-row-label">${label}</span>
        <div class="paridade-row-bar-wrap">
          <div class="paridade-row-bar-fill" style="width:${pct}%;background:${color}"></div>
        </div>
        <span class="paridade-row-val">${val.toFixed(1)} / conc.</span>
      </div>
    `);
  });

  const maxDec = Math.max(...decadas.map(d => d.media), 1);
  const decEl = document.getElementById('decada-bars');
  decEl.innerHTML = '';

  decadas.forEach(({ label, media }, idx) => {
    const pct = Math.round((media / maxDec) * 100);
    const hue = Math.round(200 + (idx / Math.max(decadas.length - 1, 1)) * 80);
    decEl.insertAdjacentHTML('beforeend', `
      <div class="paridade-row">
        <span class="paridade-row-label">${label}</span>
        <div class="paridade-row-bar-wrap">
          <div class="paridade-row-bar-fill" style="width:${pct}%;background:hsl(${hue},65%,45%)"></div>
        </div>
        <span class="paridade-row-val">${media.toFixed(1)}</span>
      </div>
    `);
  });

  mostrar(secParidade);
}

/**
 * Conta ímpares e pares em um array de números.
 */
function contarParidade(nums) {
  let imp = 0, par = 0;
  nums.forEach(n => { if (n % 2 === 0) par++; else imp++; });
  return { imp, par };
}

// ────────────────────────────────────────────────
// Feature 3: Números Consecutivos
// ────────────────────────────────────────────────

/**
 * Returns how many consecutive pairs exist in a sorted array of numbers.
 */
function contarConsecutivos(nums) {
  const sorted = [...nums].sort((a, b) => a - b);
  let pairs = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    if (sorted[i + 1] - sorted[i] === 1) pairs++;
  }
  return pairs;
}

/**
 * Calculates what % of historical draws had at least 1 consecutive pair.
 */
function calcularPctConsecutivos(resultados) {
  let comConsec = 0;
  resultados.forEach(r => {
    const nums = r.dezenas.map(n => parseInt(n, 10));
    if (contarConsecutivos(nums) > 0) comConsec++;
  });
  return (comConsec / resultados.length) * 100;
}

function renderConsecutivos(resultados) {
  const pct = calcularPctConsecutivos(resultados);
  const container = document.getElementById('consecutivos-stat');
  container.innerHTML = `
    <div class="consecutivos-big">${pct.toFixed(1)}%</div>
    <div class="consecutivos-desc">
      dos ${resultados.length} concursos analisados tiveram<br>
      pelo menos um par de números consecutivos.
    </div>
  `;
  mostrar(secConsecutivos);
}

// ────────────────────────────────────────────────
// Feature 4: Pares Quentes/Frios (Co-ocorrência)
// ────────────────────────────────────────────────

/**
 * Counts co-occurrence of each pair across all draws.
 * Returns a Map from "a-b" -> count (a < b).
 */
function calcularPares(resultados) {
  const pares = new Map();
  resultados.forEach(r => {
    const nums = r.dezenas.map(n => parseInt(n, 10)).sort((a, b) => a - b);
    for (let i = 0; i < nums.length - 1; i++) {
      for (let j = i + 1; j < nums.length; j++) {
        const key = `${nums[i]}-${nums[j]}`;
        pares.set(key, (pares.get(key) || 0) + 1);
      }
    }
  });
  return pares;
}

function renderPares(resultados) {
  const paresMap = calcularPares(resultados);
  const sorted = [...paresMap.entries()]
    .map(([key, count]) => {
      const [a, b] = key.split('-').map(Number);
      return { a, b, count };
    })
    .sort((x, y) => y.count - x.count);

  const top10 = sorted.slice(0, 10);
  const bot10 = [...sorted].reverse().slice(0, 10);

  renderParLista(document.getElementById('pares-quentes'), top10, false);
  renderParLista(document.getElementById('pares-frios'), bot10, true);

  mostrar(secPares);
}

function renderParLista(container, items, isFrio) {
  container.innerHTML = '';
  items.forEach(({ a, b, count }, idx) => {
    const bolaClass = isFrio ? 'frio-par' : '';
    const item = document.createElement('div');
    item.className = 'par-item';
    item.innerHTML = `
      <span class="par-rank">${idx + 1}.</span>
      <div class="par-bolas">
        <div class="par-bola ${bolaClass}">${String(a).padStart(2,'0')}</div>
        <div class="par-bola ${bolaClass}">${String(b).padStart(2,'0')}</div>
      </div>
      <span class="par-count">${count}×</span>
    `;
    container.appendChild(item);
  });
}

// ────────────────────────────────────────────────
// Feature 5: Simulador de ROI Histórico
// ────────────────────────────────────────────────

/**
 * Generates one weighted-frequency ticket (same logic as gerarSugestao but returns array).
 */
function gerarTicketPonderado(freq, cfg) {
  const sorted = Object.entries(freq)
    .map(([n, c]) => ({ num: parseInt(n, 10), count: c }))
    .sort((a, b) => b.count - a.count);

  const { qtd } = cfg;
  const topN = Math.ceil(qtd * 0.6);
  const randN = qtd - topN;
  const topPool = sorted.slice(0, Math.min(qtd * 3, sorted.length));
  const mid = Math.floor(sorted.length / 2);
  const midPool = sorted.slice(Math.max(0, mid - randN * 2), mid + randN * 2);
  const escolhidos = new Set();

  const tries = topN * 20;
  for (let i = 0; i < tries && escolhidos.size < topN; i++) {
    const total = topPool.reduce((s, x) => s + x.count, 0);
    let r = Math.random() * total;
    for (const item of topPool) {
      r -= item.count;
      if (r <= 0) { escolhidos.add(item.num); break; }
    }
  }
  for (const item of midPool.sort(() => Math.random() - .5)) {
    if (escolhidos.size >= qtd) break;
    escolhidos.add(item.num);
  }
  for (const item of sorted) {
    if (escolhidos.size >= qtd) break;
    escolhidos.add(item.num);
  }

  return [...escolhidos].sort((a, b) => a - b);
}

/**
 * Generates a Top-N fixed ticket: always the qtd most frequent numbers.
 */
function gerarTicketTopN(freq, qtd) {
  return Object.entries(freq)
    .map(([n, c]) => ({ num: parseInt(n, 10), count: c }))
    .sort((a, b) => b.count - a.count)
    .slice(0, qtd)
    .map(x => x.num)
    .sort((a, b) => a - b);
}

/**
 * Simulates one draw: given a ticket and a draw result, returns { ganho, faixaAcertada }.
 */
function simularSorteio(ticket, resultadoDraw, faixas) {
  const dezenas = new Set(resultadoDraw.dezenas.map(n => parseInt(n, 10)));
  const acertos = ticket.filter(n => dezenas.has(n)).length;

  // Special case lotomania faixa 7: 0 acertos wins
  for (const f of faixas) {
    if (f.acertos === 0) {
      // Only award if actual match is exactly 0
      if (acertos === 0) {
        const premiacaoEntry = resultadoDraw.premiacoes.find(p => p.faixa === f.faixa);
        if (premiacaoEntry && premiacaoEntry.ganhadores > 0) {
          return { ganho: premiacaoEntry.valorPremio, faixa: f.faixa };
        }
        return { ganho: 0, faixa: null };
      }
      continue;
    }
    if (acertos >= f.acertos) {
      const premiacaoEntry = resultadoDraw.premiacoes.find(p => p.faixa === f.faixa);
      if (premiacaoEntry && premiacaoEntry.ganhadores > 0) {
        return { ganho: premiacaoEntry.valorPremio, faixa: f.faixa };
      }
      return { ganho: 0, faixa: null };
    }
  }
  return { ganho: 0, faixa: null };
}

function renderRoi(resultados, freq) {
  const cfg = LOTERIAS[loteriaAtual];
  const faixas = FAIXAS_LOTERIA[loteriaAtual];
  const custo = CUSTO_BILHETE[loteriaAtual] || 3;

  if (!faixas || resultados.length < 2) {
    esconder(secRoi);
    return;
  }

  // Skip the most recent draw (index 0) — use draws 1..n-1 for simulation
  const drawsParaSimular = resultados.slice(1);

  if (drawsParaSimular.length === 0) {
    esconder(secRoi);
    return;
  }

  const maxFaixa = Math.max(...faixas.map(f => f.faixa));
  const faixaCountsTemplate = () => {
    const o = {};
    for (let i = 1; i <= maxFaixa; i++) o[i] = 0;
    return o;
  };

  // Strategy 1: Aleatória — random ticket each draw
  let gasto1 = 0, ganho1 = 0;
  const faixas1 = faixaCountsTemplate();
  drawsParaSimular.forEach(draw => {
    const ticket = gerarTicketAleatorio(cfg);
    gasto1 += custo;
    const { ganho, faixa } = simularSorteio(ticket, draw, faixas);
    ganho1 += ganho;
    if (faixa) faixas1[faixa]++;
  });

  // Strategy 2: Frequência ponderada — ONE fixed ticket, play every draw
  const ticketPonderado = gerarTicketPonderado(freq, cfg);
  let gasto2 = 0, ganho2 = 0;
  const faixas2 = faixaCountsTemplate();
  drawsParaSimular.forEach(draw => {
    gasto2 += custo;
    const { ganho, faixa } = simularSorteio(ticketPonderado, draw, faixas);
    ganho2 += ganho;
    if (faixa) faixas2[faixa]++;
  });

  // Strategy 3: Top-N fixo
  const ticketTopN = gerarTicketTopN(freq, cfg.qtd);
  let gasto3 = 0, ganho3 = 0;
  const faixas3 = faixaCountsTemplate();
  drawsParaSimular.forEach(draw => {
    gasto3 += custo;
    const { ganho, faixa } = simularSorteio(ticketTopN, draw, faixas);
    ganho3 += ganho;
    if (faixa) faixas3[faixa]++;
  });

  const strategies = [
    { nome: 'Aleatória', gasto: gasto1, ganho: ganho1, faixasCount: faixas1 },
    { nome: 'Frequência Ponderada (ticket fixo)', gasto: gasto2, ganho: ganho2, faixasCount: faixas2 },
    { nome: 'Top-N Fixo', gasto: gasto3, ganho: ganho3, faixasCount: faixas3 },
  ];

  let html = `
    <table class="roi-table">
      <thead>
        <tr>
          <th>Estratégia</th>
          <th>Total Gasto</th>
          <th>Total Ganho</th>
          <th>Resultado Líquido</th>
          <th>ROI %</th>
          <th>Acertos por Faixa</th>
        </tr>
      </thead>
      <tbody>
  `;

  strategies.forEach(({ nome, gasto, ganho, faixasCount }) => {
    const liquido = ganho - gasto;
    const roi = gasto > 0 ? ((ganho / gasto) * 100 - 100).toFixed(1) : '0.0';
    const roiClass = liquido >= 0 ? 'roi-positivo' : 'roi-negativo';
    const liquidoClass = liquido >= 0 ? 'roi-positivo' : 'roi-negativo';

    // Faixas breakdown
    const faixasHtml = faixas.map(f => {
      const cnt = faixasCount[f.faixa] || 0;
      return `${f.acertos} acerto${f.acertos !== 1 ? 's' : ''} (faixa ${f.faixa}): ${cnt}×`;
    }).join('<br>');

    html += `
      <tr>
        <td><strong>${nome}</strong></td>
        <td>${brlFormat(gasto)}</td>
        <td>${brlFormat(ganho)}</td>
        <td class="${liquidoClass}">${brlFormat(liquido)}</td>
        <td class="${roiClass}">${roi}%</td>
        <td class="roi-faixas">${faixasHtml}</td>
      </tr>
    `;
  });

  html += '</tbody></table>';
  document.getElementById('roi-table-wrap').innerHTML = html;
  mostrar(secRoi);
}

/**
 * Generates a completely random ticket within lottery bounds.
 */
function gerarTicketAleatorio(cfg) {
  const { qtd, min, max } = cfg;
  const pool = [];
  for (let i = min; i <= max; i++) pool.push(i);
  const picked = new Set();
  while (picked.size < qtd) {
    picked.add(pool[Math.floor(Math.random() * pool.length)]);
  }
  return [...picked].sort((a, b) => a - b);
}

// ────────────────────────────────────────────────
// Sugestão estatística (updated for Features 2 & 3)
// ────────────────────────────────────────────────
function gerarSugestao() {
  const cfg = LOTERIAS[loteriaAtual];
  if (!cfg || !Object.keys(frequencia).length) return;

  const chkBalancear       = document.getElementById('chk-balancear');
  const chkSemConsecutivos = document.getElementById('chk-sem-consecutivos');
  const balancear          = chkBalancear && chkBalancear.checked;
  const semConsec          = chkSemConsecutivos && chkSemConsecutivos.checked;

  // Compute historical parity averages (for Feature 2)
  const { mediaImpares, mediaPares } = calcularMediaParidade(dadosCarregados);

  const sorted = Object.entries(frequencia)
    .map(([n, c]) => ({ num: parseInt(n, 10), count: c }))
    .sort((a, b) => b.count - a.count);

  const { qtd } = cfg;

  let nums = null;
  const MAX_ATTEMPTS = 200;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const topN    = Math.ceil(qtd * 0.6);
    const randN   = qtd - topN;
    const topPool = sorted.slice(0, Math.min(qtd * 3, sorted.length));
    const mid     = Math.floor(sorted.length / 2);
    const midPool = sorted.slice(Math.max(0, mid - randN * 2), mid + randN * 2);

    const escolhidos = new Set();

    // Weighted selection from top pool
    const tries = topN * 20;
    for (let i = 0; i < tries && escolhidos.size < topN; i++) {
      const total = topPool.reduce((s, x) => s + x.count, 0);
      let r = Math.random() * total;
      for (const item of topPool) {
        r -= item.count;
        if (r <= 0) { escolhidos.add(item.num); break; }
      }
    }

    // Fill with mid-range
    for (const item of midPool.sort(() => Math.random() - .5)) {
      if (escolhidos.size >= qtd) break;
      escolhidos.add(item.num);
    }

    // Fallback
    for (const item of sorted) {
      if (escolhidos.size >= qtd) break;
      escolhidos.add(item.num);
    }

    const candidate = [...escolhidos].sort((a, b) => a - b);

    // Feature 3: filter out consecutive pairs if requested
    if (semConsec && contarConsecutivos(candidate) > 0) continue;

    // Feature 2: check parity balance if requested
    if (balancear) {
      const { imp, par } = contarParidade(candidate);
      if (Math.abs(imp - mediaImpares) > 1 || Math.abs(par - mediaPares) > 1) continue;
    }

    nums = candidate;
    break;
  }

  // Fallback if constraints couldn't be satisfied
  if (!nums) {
    nums = sorted.slice(0, qtd).map(x => x.num).sort((a, b) => a - b);
  }

  const container = document.getElementById('sugestao-dezenas');
  container.innerHTML = '';
  nums.forEach(n => container.appendChild(criarBola(n)));

  document.getElementById('sugestao-desc').textContent =
    `${qtd} números sugeridos para ${cfg.nome} com base na frequência histórica dos últimos ${dadosCarregados.length} concursos.`;

  // Feature 2: parity comparison line
  const parEl = document.getElementById('sugestao-paridade');
  if (dadosCarregados.length > 0) {
    const { imp, par } = contarParidade(nums);
    parEl.textContent =
      `Sua sugestão: ${imp} ímpar${imp !== 1 ? 'es' : ''} / ${par} par${par !== 1 ? 'es' : ''} | Média histórica: ${mediaImpares.toFixed(1)} ímpares / ${mediaPares.toFixed(1)} pares`;
    mostrar(parEl);
  } else {
    esconder(parEl);
  }

  // Feature 3: consecutive badge
  const badgeEl = document.getElementById('sugestao-consecutivos-badge');
  const nConsec = contarConsecutivos(nums);
  if (nConsec === 0) {
    badgeEl.className = 'consecutivos-badge zero';
    badgeEl.textContent = 'Sem consecutivos';
  } else {
    badgeEl.className = 'consecutivos-badge';
    badgeEl.textContent = `${nConsec} par${nConsec !== 1 ? 'es' : ''} consecutivo${nConsec !== 1 ? 's' : ''}`;
  }
  mostrar(badgeEl);

  mostrar(secSugestao);
}

// ────────────────────────────────────────────────
// Fluxo principal
// ────────────────────────────────────────────────
async function analisar() {
  limparErro();
  esconder(secUltimo);
  esconder(secEstat);
  esconder(secSugestao);
  esconder(secAtraso);
  esconder(secParidade);
  esconder(secConsecutivos);
  esconder(secPares);
  esconder(secRoi);

  const loteria = selLoteria.value;
  const totalDesejado = Math.min(500, Math.max(10, parseInt(inputConcursos.value, 10) || 50));
  loteriaAtual = loteria;
  dadosCarregados = [];

  btnAnalisar.disabled = true;
  setLoader(true, 'Buscando último resultado...');

  try {
    const ultimo = await fetchConcurso(loteria);

    if (!ultimo.concurso) throw new Error('Resposta inesperada da API. Tente novamente.');

    renderUltimoResultado(ultimo);

    const concursoAtual = ultimo.concurso;
    const primeiroNum   = Math.max(1, concursoAtual - totalDesejado + 1);
    const total         = concursoAtual - primeiroNum + 1;

    dadosCarregados.push(ultimo);

    // Monta lista de concursos a buscar
    const nums = [];
    for (let n = concursoAtual - 1; n >= primeiroNum; n--) nums.push(n);

    const LOTE = 10;
    let carregados = 1;

    for (let i = 0; i < nums.length; i += LOTE) {
      const lote = nums.slice(i, i + LOTE);
      setLoader(true, `Carregando concurso ${Math.min(carregados + lote.length, total)}/${total}...`);

      const resultados = await Promise.allSettled(lote.map(n => fetchConcurso(loteria, n)));
      resultados.forEach(r => { if (r.status === 'fulfilled') dadosCarregados.push(r.value); });
      carregados += lote.length;
    }

    if (dadosCarregados.length < 3) throw new Error('Poucos resultados carregados. Verifique sua conexão.');

    frequencia = calcularFrequencia(dadosCarregados);
    renderEstatisticas(frequencia, dadosCarregados.length);
    gerarSugestao();

    // Feature 1: Delay Analysis
    renderAtraso(dadosCarregados);

    // Feature 2: Parity & Decade Distribution
    renderParidade(dadosCarregados);

    // Feature 3: Consecutive Numbers
    renderConsecutivos(dadosCarregados);

    // Feature 4: Hot/Cold Pairs
    renderPares(dadosCarregados);

    // Feature 5: Historical ROI Simulator
    renderRoi(dadosCarregados, frequencia);

  } catch (err) {
    mostrarErro(`Erro: ${err.message}`);
    console.error(err);
  } finally {
    setLoader(false);
    btnAnalisar.disabled = false;
  }
}

// ────────────────────────────────────────────────
// Eventos
// ────────────────────────────────────────────────
btnAnalisar.addEventListener('click', analisar);
document.getElementById('btn-nova-sugestao').addEventListener('click', gerarSugestao);
inputConcursos.addEventListener('keydown', e => { if (e.key === 'Enter') analisar(); });
