import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import '@fontsource-variable/archivo/wdth.css';
import './estilo.css';
import { cobertura, maisProximos, melhorLocal, circulo, haversine } from './calculos.js';
import { STATUS, montarLegenda, montarCidade, montarCard, montarCardVazio, montarDetalhes } from './ui.js';
import { mostrarDica, esconderDica, fmtPct } from './graficos.js';
import { montarPainelUbs, montarPainelCidade } from './painelUbs.js';

maplibregl.setWorkerUrl(workerUrl);

const BASE = import.meta.env.BASE_URL;
const ESTILO_URL = 'https://tiles.openfreemap.org/styles/positron';
const reduzMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Mesmo critério do CSS: tela estreita, ou celular deitado (pouca altura)
const celular = () => window.matchMedia('(max-width: 760px), (max-height: 500px)').matches;
// Em tela de toque não existe "passar o mouse": o painel da UBS abre com um toque
const temMouse = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

const COR = { bom: '#0aac23', atencao: '#fbb315', prioridade: '#dc3c3d', sem: '#8f979e' };
const COR_APAGADA = { bom: '#91d99c', atencao: '#fddc96', prioridade: '#efa7a8', sem: '#ccd0d3' };
const RIO = '#0B6E70';

const $ = (id) => document.getElementById(id);
const S = { sim: [], simAtivo: false, sel: null, aba: 'saude', detalhesAberto: false, vista: new Map(), atend: null };
const CAMERA = { pitch: 0, bearing: 0 };

async function json(nome) {
  const r = await fetch(`${BASE}dados/${nome}`);
  if (!r.ok) throw new Error(`Não foi possível carregar ${nome} (${r.status})`);
  return r.json();
}

async function estiloBase() {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(ESTILO_URL, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error('estilo');
    return await r.json();
  } catch {
    // Sem o mapa de fundo (rede bloqueada): o site continua funcionando sobre um fundo liso.
    return { version: 8, sources: {}, layers: [{ id: 'fundo', type: 'background', paint: { 'background-color': '#E4EAE7' } }] };
  }
}

// Sem UBS ainda: a cor mostra a densidade (rampa sequencial azul, clara = pouca gente)
const DENS = ['interpolate', ['linear'], ['get', 'dens'], 0, '#cce3fd', 1000, '#9dc8f7', 3000, '#519ced', 6000, '#2370cd', 10000, '#0e3d7e'];
function corExpr(paleta) {
  if (!S.ubs.length) return paleta === COR ? DENS : '#dfe8f0';
  return ['match', ['coalesce', ['feature-state', 'st'], ['get', 'status']],
    'bom', paleta.bom, 'atencao', paleta.atencao, 'prioridade', paleta.prioridade, paleta.sem];
}

// ------------------------------------------------------------------ dados
async function carregar() {
  const [areas, setores, pontos, resumo] = await Promise.all([
    json('areas.geojson'), json('setores.json'), json('pontos.json'), json('resumo.json'),
  ]);
  S.resumo = resumo;
  S.p = resumo.parametros;
  S.areasFC = areas;
  S.props = new Map(areas.features.map((f) => [f.properties.id, f.properties]));
  const i = Object.fromEntries(setores.campos.map((c, k) => [c, k]));
  S.setores = setores.dados.map((d) => ({ lon: d[i.lon], lat: d[i.lat], pop: d[i.pop], area: d[i.area], zona: d[i.zona] }));
  S.ubs = pontos.ubs.filter((u) => u.tipo !== 'CAPS' && !u.fora);
  S.caps = pontos.ubs.filter((u) => u.tipo === 'CAPS');
  S.fora = pontos.ubs.filter((u) => u.fora);
  S.escolas = pontos.escolas;
  // Atendimentos FICTÍCIOS, só para demonstrar o painel da UBS. Se o arquivo faltar, o resto do site segue normal.
  try { S.atend = await json('atendimentos_ficticios.json'); } catch { S.atend = null; }
  S.base = cobertura(S.setores, S.ubs, S.p).cidade;
  const faixa = $('faixa-teste');
  if (resumo.fixture) { faixa.hidden = false; document.body.classList.add('com-faixa'); }
  else if (resumo.pendentes?.length) {
    faixa.textContent = `Prévia em construção. Ainda faltam: ${resumo.pendentes.join(', ')}.`;
    faixa.classList.add('faixa-previa');
    faixa.hidden = false;
    document.body.classList.add('com-faixa');
  }
}

const ubsAtuais = () => [...S.ubs, ...S.sim];

function recalcular() {
  S.calc = cobertura(S.setores, ubsAtuais(), S.p);
  for (const [id, a] of S.props) {
    const c = S.calc.porArea.get(id);
    S.vista.set(id, { ...a, pop_cob: c?.pop_cob ?? 0, cob: c?.cob ?? null, status: c?.status ?? 'sem' });
  }
  const rs = !S.ubs.length ? [] : [...S.vista.values()].filter((a) => a.pop && a.pop - a.pop_cob > 0)
    .sort((x, y) => (y.pop - y.pop_cob) - (x.pop - x.pop_cob)).slice(0, 8);
  S.ranking = rs.map((a) => a.id);
}

// ------------------------------------------------------------------ mapa
let mapa;

function limites() {
  const v = S.resumo.vista_inicial;
  if (v) return new maplibregl.LngLatBounds([v[0], v[1]], [v[2], v[3]]);
  const b = new maplibregl.LngLatBounds();
  for (const f of S.areasFC.features) {
    const anel = f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat();
    for (const pts of anel) for (const c of pts) b.extend(c);
  }
  return b;
}

// Margens do mapa: a área útil é o que sobra entre os blocos que ficam por cima dele.
// No celular elas são medidas na hora, porque o quadro de baixo muda de altura.
function folgas() {
  if (!celular()) return { top: 110, bottom: 80, left: 400, right: 410 };
  const alto = window.innerHeight, largo = window.innerWidth;
  const topo = document.querySelector('.topo').getBoundingClientRect().bottom;
  const card = $('card');
  const rc = card.hidden || getComputedStyle(card).display === 'none' ? null : card.getBoundingClientRect();
  // Celular em pé: o quadro fica embaixo. Celular deitado: fica na lateral direita.
  const naLateral = rc && rc.top < alto * 0.3;
  const rr = document.querySelector('.rodape').getBoundingClientRect();
  const top = Math.round(topo + 12);
  const right = Math.round(naLateral ? Math.min(largo - rc.left + 12, largo - 120) : 16);
  let bottom = Math.max(rc && !naLateral ? alto - rc.top : 0, alto - rr.top) + 12;
  let left = 16;
  // Celular deitado: o rodapé ocupa só a esquerda. Fica com o lado que deixa mais mapa livre.
  if (rr.width < largo * 0.6) {
    const esquerda = rr.right + 12;
    const areaEmbaixo = (largo - 16 - right) * (alto - top - bottom);
    const areaAoLado = (largo - esquerda - right) * (alto - top - 12);
    if (areaAoLado > areaEmbaixo) { left = esquerda; bottom = Math.max(rc && !naLateral ? alto - rc.top + 12 : 12, 12); }
  }
  bottom = Math.round(Math.min(bottom, alto - top - 60));
  left = Math.round(Math.min(left, largo - right - 80));
  return { top, bottom: Math.max(bottom, 0), left, right };
}

// Altura do topo, usada pelo CSS do celular para posicionar a atribuição do mapa
function medirTopo() {
  const fim = document.querySelector('.topo').getBoundingClientRect().bottom;
  document.documentElement.style.setProperty('--topo-fim', `${Math.round(fim)}px`);
}

function fonteUbs() {
  const feat = (u, tipo) => ({ type: 'Feature', properties: { id: u.id, nome: u.nome, tipo, obs: u.obs || '' }, geometry: { type: 'Point', coordinates: [u.lon, u.lat] } });
  return {
    type: 'FeatureCollection',
    features: [...S.ubs.map((u) => feat(u, 'UBS')), ...S.caps.map((u) => feat(u, 'CAPS')), ...S.fora.map((u) => feat(u, 'FORA')), ...S.sim.map((u) => feat(u, 'SIM'))],
  };
}

function fonteRaios() {
  return {
    type: 'FeatureCollection',
    features: ubsAtuais().map((u) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circulo(u.lon, u.lat, S.p.raio_urbano_m)] } })),
  };
}

async function iniciarMapa() {
  const estilo = await estiloBase();
  const b = limites();
  mapa = new maplibregl.Map({
    container: 'mapa', style: estilo, bounds: b, fitBoundsOptions: { padding: folgas() },
    ...CAMERA, maxPitch: 70,
    attributionControl: { compact: true }, canvasContextAttributes: { antialias: true },
  });
  mapa.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
  await new Promise((ok) => mapa.on('load', ok));

  mapa.addSource('areas', { type: 'geojson', data: S.areasFC, promoteId: 'id' });
  mapa.addSource('raios', { type: 'geojson', data: fonteRaios() });
  mapa.addSource('ubs', { type: 'geojson', data: fonteUbs() });
  mapa.addSource('escolas', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: S.escolas.map((e) => ({ type: 'Feature', properties: { nome: e.nome }, geometry: { type: 'Point', coordinates: [e.lon, e.lat] } })) },
  });
  mapa.addSource('ligacao', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

  // Ordem das camadas: a cor dos bairros fica por baixo das ruas e dos nomes do mapa de fundo,
  // como em Teresina.
  const camadasBase = mapa.getStyle().layers;
  const antesRuas = camadasBase.find((c) => c['source-layer'] === 'transportation' || /^(road|highway|tunnel|bridge)/.test(c.id))?.id;
  const antesNomes = camadasBase.find((c) => c.type === 'symbol')?.id;
  const apagado = ['boolean', ['feature-state', 'apagado'], false];
  mapa.addLayer({
    id: 'areas-cor', type: 'fill', source: 'areas',
    paint: {
      'fill-color': ['case', apagado, corExpr(COR_APAGADA), corExpr(COR)],
      'fill-opacity': ['case', ['boolean', ['feature-state', 'sel'], false], 0.55, apagado, 0.5, 0.38],
    },
  }, antesRuas);
  mapa.addLayer({
    id: 'areas-borda', type: 'line', source: 'areas',
    paint: { 'line-color': '#16242E', 'line-opacity': 0.45, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 15, 1.6] },
  }, antesNomes);
  mapa.addLayer({ id: 'raios', type: 'fill', source: 'raios', layout: { visibility: 'none' }, paint: { 'fill-color': RIO, 'fill-opacity': 0.10 } });
  mapa.addLayer({ id: 'raios-borda', type: 'line', source: 'raios', layout: { visibility: 'none' }, paint: { 'line-color': RIO, 'line-width': 1, 'line-dasharray': [3, 2] } });
  mapa.addLayer({
    id: 'areas-sel', type: 'line', source: 'areas',
    filter: ['==', ['get', 'id'], ''],
    paint: { 'line-color': '#16242E', 'line-width': 3 },
  });
  mapa.addLayer({ id: 'ligacao', type: 'line', source: 'ligacao', paint: { 'line-color': '#16242E', 'line-width': 2, 'line-dasharray': [2, 1.5] } });
  mapa.addLayer({
    id: 'escolas', type: 'circle', source: 'escolas', layout: { visibility: 'none' },
    paint: { 'circle-radius': 4.5, 'circle-color': '#6a4ce2', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
  });
  mapa.addLayer({
    id: 'ubs', type: 'circle', source: 'ubs',
    paint: {
      'circle-radius': ['match', ['get', 'tipo'], 'SIM', 8, 'CAPS', 4.5, 'FORA', 5, 6.5],
      'circle-color': ['match', ['get', 'tipo'], 'SIM', RIO, 'CAPS', '#56636B', '#ffffff'],
      'circle-stroke-color': ['match', ['get', 'tipo'], 'UBS', RIO, 'FORA', '#8f979e', '#ffffff'],
      'circle-stroke-width': ['match', ['get', 'tipo'], 'CAPS', 2, 3],
    },
  });

  ligarEventos();
}

function aplicarEstados() {
  for (const [id, a] of S.vista) {
    mapa.setFeatureState({ source: 'areas', id }, { st: a.status, apagado: S.sel ? S.sel !== id : a.zona === 'rural', sel: S.sel === id });
  }
}

// ------------------------------------------------------------------ eventos do mapa
function ligarEventos() {
  mapa.on('mousemove', (ev) => {
    // Num toque, o navegador também manda um "mousemove"; sem mouse de verdade, a dica não aparece
    if (!temMouse()) return;
    if (S.simAtivo) { mapa.getCanvas().style.cursor = 'crosshair'; esconderDica(); return; }
    const f = mapa.queryRenderedFeatures(ev.point, { layers: ['areas-cor', 'ubs'] });
    const u = f.find((x) => x.layer.id === 'ubs');
    const a = f.find((x) => x.layer.id === 'areas-cor');
    mapa.getCanvas().style.cursor = a || u ? 'pointer' : '';
    if (u && temAtendimentos(u.properties.id)) {
      esconderDica();
      if (!S.painelFixo && temMouse()) abrirPainelUbs(u.properties.id, false);
      return;
    }
    soltarPainelUbs();
    if (u) {
      const t = { SIM: 'UBS simulada', CAPS: 'CAPS (não entra na conta)', FORA: 'UBS com coordenada inconsistente no CNES (fora da conta)' }[u.properties.tipo]
        || (u.properties.obs ? `UBS, ${u.properties.obs}` : 'UBS');
      mostrarDica(ev.originalEvent, u.properties.nome, t);
    } else if (a) {
      const v = S.vista.get(a.properties.id);
      mostrarDica(ev.originalEvent, `${fmtPct(v.cob)} perto de UBS`, `${v.nome}, ${STATUS[v.status].rotulo.toLowerCase()}`);
    } else esconderDica();
  });
  mapa.on('mouseout', () => { esconderDica(); soltarPainelUbs(); });
  mapa.on('click', (ev) => {
    if (S.simAtivo) { adicionarSim(ev.lngLat.lng, ev.lngLat.lat); return; }
    const u = mapa.queryRenderedFeatures(ev.point, { layers: ['ubs'] }).find((x) => temAtendimentos(x.properties.id));
    if (u) { abrirPainelUbs(u.properties.id, true); return; }
    if (S.painelFixo) fecharPainelUbs();
    const a = mapa.queryRenderedFeatures(ev.point, { layers: ['areas-cor'] })[0];
    if (a) selecionar(a.properties.id); else if (S.sel && !S.detalhesAberto) desmarcar();
  });
}

// ------------------------------------------------------------------ painel de atendimentos (fictícios) da UBS
const temAtendimentos = (id) => Boolean(S.atend?.ubs?.[id]);
let fecharDepois = 0;

// O quadro fixo do canto direito mostra, nesta ordem: a UBS (mouse em cima ou clicada),
// o bairro escolhido ou, sem nada escolhido, uma instrução de uso.
function renderCard() {
  const card = $('card');
  if (S.detalhesAberto || S.atendCidadeAberto) { card.hidden = true; return; }
  card.classList.remove('card-ubs', 'card-vazio');
  if (S.painelId) {
    const u = S.ubs.find((x) => x.id === S.painelId);
    montarPainelUbs(card, u, S.atend.ubs[S.painelId], S.atend, { fixo: S.painelFixo, onFechar: fecharPainelUbs });
    card.classList.add('card-ubs');
  } else if (S.sel) {
    const a = S.vista.get(S.sel);
    montarCard(card, a, {
      params: S.p, ...contextoProx(a),
      temAtendimentos,
      onAtendimentos: (id) => abrirPainelUbs(id, true),
      onFechar: desmarcar,
      onDetalhes: () => abrirDetalhes('saude'),
    });
  } else {
    montarCardVazio(card, { comAtendimentos: Boolean(S.atend) });
    card.classList.add('card-vazio');
  }
  card.scrollTop = 0;
  card.hidden = false;
}

function abrirPainelUbs(id, fixar) {
  clearTimeout(fecharDepois); fecharDepois = 0;
  if (!fixar && S.painelId === id) return;
  S.painelId = id;
  S.painelFixo = fixar;
  if (celular()) alternarCidade(false);
  renderCard();
  if (fixar) $('card').querySelector('.fechar')?.focus({ preventScroll: true });
  // No celular o painel cobre a parte de baixo da tela: o mapa anda para a UBS ficar visível acima dele
  if (fixar && celular()) {
    const u = S.ubs.find((x) => x.id === id);
    if (u) mapa.easeTo({ center: [u.lon, u.lat], padding: folgas(), duration: reduzMovimento ? 0 : 700 });
  }
}

// Ao tirar o mouse da UBS, o quadro volta ao bairro, a não ser que o mouse entre nele ou a UBS esteja fixada
function soltarPainelUbs() {
  if (S.painelFixo || !S.painelId || fecharDepois) return;
  fecharDepois = setTimeout(() => {
    fecharDepois = 0;
    if (!S.mouseNoPainel && !S.painelFixo) fecharPainelUbs();
  }, 280);
}

function fecharPainelUbs() {
  clearTimeout(fecharDepois); fecharDepois = 0;
  if (!S.painelId) return;
  S.painelId = null;
  S.painelFixo = false;
  esconderDica();
  renderCard();
}

// ------------------------------------------------------------------ atendimentos (fictícios) da cidade inteira
function abrirAtendCidade() {
  if (S.detalhesAberto) { S.detalhesAberto = false; $('detalhes').hidden = true; }
  if (celular()) alternarCidade(false);
  const painel = $('atend-cidade');
  montarPainelCidade(painel, S.atend, S.ubs, {
    compacto: celular(),
    onFechar: fecharAtendCidade,
    onEscolherUbs: (id) => {
      const u = S.ubs.find((x) => x.id === id);
      S.painelId = id;
      S.painelFixo = true;
      fecharAtendCidade();
      mapa.easeTo({ center: [u.lon, u.lat], zoom: Math.max(mapa.getZoom(), 14), padding: folgas(), duration: reduzMovimento ? 0 : 900 });
    },
  });
  painel.hidden = false;
  S.atendCidadeAberto = true;
  renderCard();
  painel.querySelector('.fechar')?.focus();
}

function fecharAtendCidade() {
  S.atendCidadeAberto = false;
  $('atend-cidade').hidden = true;
  esconderDica();
  renderCard();
}

// ------------------------------------------------------------------ seleção
function contextoProx(a) {
  const [lon, lat] = a.ref;
  const lista = [...S.ubs.map((u) => ({ ...u, tipo: u.tipo || 'UBS' })), ...S.sim];
  return { ubsProx: maisProximos(lon, lat, lista), escProx: maisProximos(lon, lat, S.escolas) };
}

function desenharLigacao(a, u) {
  const fc = { type: 'FeatureCollection', features: [] };
  if (a && u) fc.features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [a.ref, [u.p.lon, u.p.lat]] } });
  mapa.getSource('ligacao').setData(fc);
}

function selecionar(id, { mover = true } = {}) {
  const a = S.vista.get(id);
  if (!a) return;
  S.sel = id;
  $('seletor-bairro').value = id;
  mapa.setFilter('areas-sel', ['==', ['get', 'id'], id]);
  aplicarEstados();
  const ctx = contextoProx(a);
  desenharLigacao(a, ctx.ubsProx[0]);
  if (mover) { S.painelId = null; S.painelFixo = false; }
  if (celular()) alternarCidade(false);
  if (S.detalhesAberto) abrirDetalhes(S.aba);
  else renderCard();
  if (mover) {
    mapa.easeTo({ center: a.ref, zoom: Math.max(mapa.getZoom(), 13), padding: folgas(), duration: reduzMovimento ? 0 : 900 });
  }
}

function desmarcar() {
  S.sel = null;
  $('seletor-bairro').value = '';
  mapa.setFilter('areas-sel', ['==', ['get', 'id'], '']);
  desenharLigacao(null);
  aplicarEstados();
  renderCard();
}

function abrirDetalhes(aba) {
  if (S.atendCidadeAberto) { S.atendCidadeAberto = false; $('atend-cidade').hidden = true; }
  S.aba = aba;
  S.detalhesAberto = true;
  const a = S.sel ? S.vista.get(S.sel) : null;
  const ctx = a ? contextoProx(a) : { ubsProx: [], escProx: [] };
  const det = $('detalhes');
  montarDetalhes(det, a, aba, {
    params: S.p, resumo: S.resumo, ...ctx,
    onAba: (x, foco) => { abrirDetalhes(x); if (foco) $(`aba-${x}`)?.focus(); },
    onFecharDetalhes: fecharDetalhes,
  });
  det.hidden = false;
  // Com pouca largura, as abas rolam de lado: a aba aberta precisa aparecer
  det.querySelector('.aba[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  renderCard();
}

function fecharDetalhes() {
  S.detalhesAberto = false;
  $('detalhes').hidden = true;
  renderCard();
  if (S.sel) $('card').querySelector('.btn-primario')?.focus();
}

// ------------------------------------------------------------------ simulação
function atualizarTudo() {
  recalcular();
  aplicarEstados();
  mapa.getSource('ubs').setData(fonteUbs());
  mapa.getSource('raios').setData(fonteRaios());
  renderCidade();
  if (S.sel) selecionar(S.sel, { mover: false });
}

function adicionarSim(lon, lat) {
  const n = S.sim.length + 1;
  S.sim.push({ id: `SIM${n}`, nome: `Nova UBS simulada ${n}`, tipo: 'UBS', simulada: true, lon, lat });
  atualizarTudo();
}

function renderCidade() {
  const ganho = S.sim.length ? S.calc.cidade.popCob - S.base.popCob : null;
  montarCidade($('cidade-corpo'), {
    resumo: S.resumo, cidade: S.calc.cidade, nUbs: S.ubs.length, nUbsSim: S.sim.length,
    areas: [...S.vista.values()], porId: S.vista, ranking: S.ranking,
    sim: { ativo: S.simAtivo, ganho, disponivel: S.ubs.length > 0 },
    onPick: (id) => { if (celular()) alternarCidade(false); selecionar(id); },
    onSimular: () => {
      S.simAtivo = !S.simAtivo;
      mapa.getCanvas().style.cursor = S.simAtivo ? 'crosshair' : '';
      renderCidade();
      // No celular o resumo cobre o mapa: ele fecha para a pessoa poder tocar onde fica a nova UBS
      if (S.simAtivo && celular()) alternarCidade(false);
    },
    onSugerir: () => {
      const m = melhorLocal(S.setores, ubsAtuais(), S.p);
      if (!m || m.ganho <= 0) return;
      adicionarSim(m.lon, m.lat);
      mapa.easeTo({ center: [m.lon, m.lat], zoom: Math.max(mapa.getZoom(), 12.5), padding: folgas(), duration: reduzMovimento ? 0 : 900 });
    },
    onLimpar: () => { S.sim = []; atualizarTudo(); },
    onAtendCidade: S.atend ? abrirAtendCidade : null,
  });
}

function alternarCidade(abrir) {
  const b = $('abrir-cidade');
  const aberto = abrir ?? b.getAttribute('aria-expanded') !== 'true';
  b.setAttribute('aria-expanded', String(aberto));
  $('cidade').classList.toggle('aberto', aberto);
  document.body.classList.toggle('cidade-aberta', aberto);
}

// ------------------------------------------------------------------ controles
function montarControles() {
  const sel = $('seletor-bairro');
  const grupos = { urbana: 'Zona urbana', rural: 'Zona rural' };
  for (const [z, rot] of Object.entries(grupos)) {
    const og = document.createElement('optgroup');
    og.label = rot;
    [...S.vista.values()].filter((a) => a.zona === z).sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')).forEach((a) => {
      const o = document.createElement('option');
      o.value = a.id;
      o.textContent = a.nome;
      og.appendChild(o);
    });
    if (og.children.length) sel.appendChild(og);
  }
  sel.addEventListener('change', () => (sel.value ? selecionar(sel.value) : desmarcar()));
  $('btn-cidade').addEventListener('click', () => {
    if (S.detalhesAberto) fecharDetalhes();
    desmarcar();
    mapa.fitBounds(limites(), { padding: folgas(), ...CAMERA, duration: reduzMovimento ? 0 : 1000 });
  });
  $('tg-raio').addEventListener('change', (e) => {
    const v = e.target.checked ? 'visible' : 'none';
    mapa.setLayoutProperty('raios', 'visibility', v);
    mapa.setLayoutProperty('raios-borda', 'visibility', v);
  });
  $('tg-escolas').addEventListener('change', (e) => mapa.setLayoutProperty('escolas', 'visibility', e.target.checked ? 'visible' : 'none'));
  $('btn-metodo').addEventListener('click', () => abrirDetalhes('metodo'));
  const card = $('card');
  card.addEventListener('pointerenter', () => { S.mouseNoPainel = true; clearTimeout(fecharDepois); fecharDepois = 0; });
  card.addEventListener('pointerleave', () => { S.mouseNoPainel = false; soltarPainelUbs(); });
  $('abrir-cidade').addEventListener('click', () => alternarCidade());
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (S.painelId) fecharPainelUbs();
    else if (S.atendCidadeAberto) fecharAtendCidade();
    else if (S.simAtivo) { S.simAtivo = false; renderCidade(); }
    else if (S.detalhesAberto) fecharDetalhes();
    else if (S.sel) desmarcar();
  });
}

// ------------------------------------------------------------------ início
(async () => {
  try {
    await carregar();
    recalcular();
    montarLegenda($('legenda'), S.p, !S.ubs.length, Boolean(S.atend));
    medirTopo();
    window.addEventListener('resize', medirTopo);
    await iniciarMapa();
    aplicarEstados();
    montarControles();
    renderCidade();
    renderCard();
    window.__ubsTimon = { S, mapa, haversine }; // usado nas conferências automáticas
  } catch (err) {
    console.error(err);
    const m = document.createElement('p');
    m.className = 'erro';
    m.textContent = `O mapa não abriu: ${err.message}. Recarregue a página.`;
    document.body.appendChild(m);
  }
})();
