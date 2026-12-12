// Gráficos em SVG puro. Uma série por gráfico, barras horizontais finas,
// linha de referência tracejada com nome e número, dica ao passar o mouse.

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, pai) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (pai) pai.appendChild(n);
  return n;
};

export const fmtNum = (v) => (v == null ? '—' : Math.round(v).toLocaleString('pt-BR'));
export const fmtPct = (v, casas = 0) =>
  v == null ? '—' : `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
export const fmtDist = (m) =>
  m == null ? '—' : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
export const fmtDec = (v, casas = 1) =>
  v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

// ---- dica (tooltip) única da página ----
const dica = () => document.getElementById('dica');
export function mostrarDica(ev, valor, rotulo) {
  const d = dica();
  d.replaceChildren();
  const v = document.createElement('strong');
  v.textContent = valor;
  const r = document.createElement('span');
  r.textContent = rotulo;
  d.append(v, r);
  d.hidden = false;
  const x = Math.min(ev.clientX + 14, window.innerWidth - d.offsetWidth - 8);
  const y = Math.min(ev.clientY + 14, window.innerHeight - d.offsetHeight - 8);
  d.style.transform = `translate(${x}px, ${y}px)`;
}
export const esconderDica = () => { dica().hidden = true; };

// Barra com ponta arredondada (4px) e base reta
function barra(x0, y, w, h, r = 4) {
  if (w <= 0) return '';
  const rr = Math.min(r, w, h / 2);
  return `M${x0},${y}H${x0 + w - rr}Q${x0 + w},${y} ${x0 + w},${y + rr}V${y + h - rr}Q${x0 + w},${y + h} ${x0 + w - rr},${y + h}H${x0}Z`;
}

/**
 * linhas: [{rotulo, valor, texto, ref?}]  ref = referência própria da linha (marca curta)
 * opcoes: {max, ref:{valor, rotulo, texto}, rotuloLarg, descricao}
 */
export function barrasH(linhas, opcoes = {}) {
  // Sem largura definida, o gráfico se desenha mais estreito no celular para o texto não ficar miúdo
  const W = opcoes.largura ?? (window.matchMedia('(max-width: 760px), (max-height: 500px)').matches ? 380 : 560);
  const rotL = opcoes.rotuloLarg ?? 132, valL = 64, altLinha = opcoes.altLinha ?? 28, esp = 14;
  const topo = opcoes.ref ? 22 : 6;
  const H = topo + linhas.length * altLinha + 6;
  const x0 = rotL, larg = W - rotL - valL - (opcoes.valoresNaColuna ? 12 : 0);
  const max = opcoes.max ?? Math.max(1e-9, ...linhas.map((l) => l.valor ?? 0), opcoes.ref?.valor ?? 0);
  const esc = (v) => (Math.max(0, v ?? 0) / max) * larg;

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'grafico', role: 'img', 'aria-label': opcoes.descricao || '' });
  // linha de base
  el('line', { x1: x0, x2: x0, y1: topo - 2, y2: H - 4, class: 'g-base' }, svg);

  linhas.forEach((l, i) => {
    const y = topo + i * altLinha;
    const g = el('g', { class: 'g-linha', tabindex: '0' }, svg);
    const t = el('text', { x: x0 - 10, y: y + altLinha / 2 + 4, 'text-anchor': 'end', class: 'g-rotulo' }, g);
    t.textContent = l.rotulo;
    el('path', { d: barra(x0, y + (altLinha - esp) / 2, esc(l.valor), esp), class: 'g-barra' }, g);
    if (l.ref != null) {
      const xr = x0 + esc(l.ref);
      el('line', { x1: xr, x2: xr, y1: y + 4, y2: y + altLinha - 4, class: 'g-marca' }, g);
    }
    const v = opcoes.valoresNaColuna
      ? el('text', { x: W, y: y + altLinha / 2 + 4, 'text-anchor': 'end', class: 'g-valor' }, g)
      : el('text', { x: x0 + esc(l.valor) + 6, y: y + altLinha / 2 + 4, class: 'g-valor' }, g);
    v.textContent = l.texto ?? String(l.valor);
    const hit = el('rect', { x: 0, y, width: W, height: altLinha, class: opcoes.onEscolher ? 'g-hit g-hit-link' : 'g-hit' }, g);
    if (opcoes.onEscolher) {
      g.setAttribute('role', 'button');
      g.setAttribute('aria-label', `${l.rotulo}: ${l.texto ?? l.valor}`);
      g.addEventListener('click', () => { esconderDica(); opcoes.onEscolher(l); });
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); esconderDica(); opcoes.onEscolher(l); } });
    }
    const rot = l.ref != null && opcoes.refRotulo ? `${l.rotulo} (${opcoes.refRotulo}: ${l.refTexto})` : l.rotulo;
    hit.addEventListener('pointermove', (ev) => mostrarDica(ev, l.texto ?? String(l.valor), rot));
    hit.addEventListener('pointerleave', esconderDica);
    g.addEventListener('focus', () => {
      const b = g.getBoundingClientRect();
      mostrarDica({ clientX: b.left + 40, clientY: b.bottom }, l.texto ?? String(l.valor), rot);
    });
    g.addEventListener('blur', esconderDica);
  });

  if (opcoes.ref) {
    const xr = x0 + esc(opcoes.ref.valor);
    el('line', { x1: xr, x2: xr, y1: topo - 4, y2: H - 4, class: 'g-ref' }, svg);
    const t = el('text', { x: Math.min(xr, W - 4), y: 12, 'text-anchor': xr > W - 120 ? 'end' : 'middle', class: 'g-ref-txt' }, svg);
    t.textContent = `${opcoes.ref.rotulo}: ${opcoes.ref.texto}`;
  }
  return svg;
}

// Coluna com topo arredondado (4px) e base reta, presa à linha de base
function coluna(x, yTopo, w, yBase, r = 4) {
  const alt = yBase - yTopo;
  if (alt <= 0) return '';
  const rr = Math.min(r, w / 2, alt);
  return `M${x},${yBase}V${yTopo + rr}Q${x},${yTopo} ${x + rr},${yTopo}H${x + w - rr}Q${x + w},${yTopo} ${x + w},${yTopo + rr}V${yBase}Z`;
}

/**
 * Colunas verticais para uma série no tempo (uma coluna por período).
 * itens: [{rotulo, valor, texto, dica}]  opcoes: {largura, altura, descricao}
 * Só o maior valor recebe número escrito; os demais aparecem ao passar o mouse.
 */
export function colunas(itens, opcoes = {}) {
  const W = opcoes.largura ?? 360, H = opcoes.altura ?? 118;
  const topo = 18, base = H - 20, n = itens.length;
  const slot = W / n, larg = Math.min(18, slot - 6);
  const max = Math.max(1e-9, ...itens.map((i) => i.valor));
  const iMax = itens.findIndex((i) => i.valor === max);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'grafico', role: 'img', 'aria-label': opcoes.descricao || '' });
  el('line', { x1: 0, x2: W, y1: base + 0.5, y2: base + 0.5, class: 'g-base' }, svg);
  itens.forEach((it, i) => {
    const cx = slot * i + slot / 2;
    const y = base - ((base - topo) * it.valor) / max;
    const g = el('g', { class: 'g-linha', tabindex: '0' }, svg);
    el('path', { d: coluna(cx - larg / 2, y, larg, base), class: 'g-barra' }, g);
    const m = el('text', { x: cx, y: H - 5, 'text-anchor': 'middle', class: 'g-mes' }, g);
    m.textContent = it.rotulo;
    if (i === iMax) {
      const v = el('text', { x: cx, y: y - 5, 'text-anchor': 'middle', class: 'g-valor g-valor-peq' }, g);
      v.textContent = it.texto;
    }
    const hit = el('rect', { x: slot * i, y: 0, width: slot, height: H, class: 'g-hit' }, g);
    hit.addEventListener('pointermove', (ev) => mostrarDica(ev, it.texto, it.dica));
    hit.addEventListener('pointerleave', esconderDica);
    g.addEventListener('focus', () => {
      const b = g.getBoundingClientRect();
      mostrarDica({ clientX: b.left, clientY: b.bottom }, it.texto, it.dica);
    });
    g.addEventListener('blur', esconderDica);
  });
  return svg;
}

// Tabela simples (visão em tabela dos mesmos números dos gráficos)
export function tabela(colunas, linhas, legenda) {
  const t = document.createElement('table');
  if (legenda) {
    const c = document.createElement('caption');
    c.textContent = legenda;
    t.appendChild(c);
  }
  const th = t.createTHead().insertRow();
  colunas.forEach((c) => {
    const x = document.createElement('th');
    x.textContent = c.titulo;
    x.scope = 'col';
    if (c.num) x.className = 'num';
    th.appendChild(x);
  });
  const tb = t.createTBody();
  linhas.forEach((l) => {
    const r = tb.insertRow();
    colunas.forEach((c) => {
      const td = r.insertCell();
      td.textContent = c.valor(l);
      if (c.num) td.className = 'num';
    });
  });
  return t;
}
