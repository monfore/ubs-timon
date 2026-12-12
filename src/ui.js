import { barrasH, tabela, fmtNum, fmtPct, fmtDist, fmtDec } from './graficos.js';

export const STATUS = {
  bom: { rotulo: 'Bem atendido', cor: '#0aac23' },
  atencao: { rotulo: 'Atenção', cor: '#fbb315' },
  prioridade: { rotulo: 'Prioridade', cor: '#dc3c3d' },
  sem: { rotulo: 'Sem dados', cor: '#8f979e' },
};

const ICONES = {
  bom: '<path d="M4.5 8.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  atencao: '<path d="M8 4.2v4.6M8 11.3v.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  prioridade: '<path d="M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  sem: '<path d="M4.5 8h7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};

export function h(tag, attrs = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v);
  }
  for (const f of filhos.flat()) {
    if (f == null || f === false) continue;
    n.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
  return n;
}

export function selo(status) {
  const s = STATUS[status] || STATUS.sem;
  const i = h('span', { class: `selo-icone st-${status}`, 'aria-hidden': 'true' });
  i.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16">${ICONES[status] || ICONES.sem}</svg>`;
  return h('span', { class: 'selo' }, i, s.rotulo);
}

// ---------------- legenda ----------------
export function montarLegenda(alvo, p, semUbs, comAtendimentos = false) {
  if (semUbs) {
    const passos = [['#cce3fd', 'até 1.000'], ['#519ced', '3.000'], ['#2370cd', '6.000'], ['#0e3d7e', '10.000 ou mais']];
    alvo.replaceChildren(
      h('p', { class: 'leg-titulo' }, 'Cor e altura: moradores por km² (Censo 2022). A cor de acesso a UBS entra quando os dados do CNES chegarem.'),
      h('div', { class: 'leg-rampa', role: 'img', 'aria-label': 'De até 1.000 a 10.000 ou mais moradores por km²' },
        passos.map(([c, t]) => h('span', {}, h('i', { style: `background:${c}` }), t))),
    );
    return;
  }
  alvo.replaceChildren(...[
    h('p', { class: 'leg-titulo' }, `Cor: moradores a até ${fmtDist(p.raio_urbano_m)} de uma UBS (${fmtDist(p.raio_rural_m)} na zona rural)`),
    h('ul', { class: 'leg-lista' },
      h('li', {}, selo('bom'), h('span', { class: 'leg-regra' }, `${fmtPct(p.limiar_bom)} ou mais`)),
      h('li', {}, selo('atencao'), h('span', { class: 'leg-regra' }, `${fmtPct(p.limiar_atencao)} a ${fmtPct(p.limiar_bom)}`)),
      h('li', {}, selo('prioridade'), h('span', { class: 'leg-regra' }, `menos de ${fmtPct(p.limiar_atencao)}`)),
    ),
    comAtendimentos ? h('p', { class: 'leg-ubs' }, h('i', { class: 'leg-ponto', 'aria-hidden': 'true' }),
      h('span', { class: 'so-mouse' }, 'UBS: passe o mouse para ver os atendimentos (dados fictícios)'),
      h('span', { class: 'so-toque' }, 'Toque numa UBS para ver os atendimentos (dados fictícios)')) : null,
  ].filter(Boolean));
}

// ---------------- painel da cidade ----------------
export function montarCidade(alvo, c) {
  const { resumo, cidade, nUbs, nUbsSim, porId, ranking, sim } = c;
  const p = resumo.parametros;
  const nPrior = c.areas.filter((a) => a.status === 'prioridade').length;

  const kpis = h('dl', { class: 'kpis' },
    h('div', {}, h('dt', {}, 'Moradores no Censo 2022'), h('dd', {}, fmtNum(cidade.pop))),
    h('div', {}, h('dt', {}, `Na zona urbana, a até ${fmtDist(p.raio_urbano_m)} de uma UBS`), h('dd', {}, fmtPct(cidade.cobUrb))),
    h('div', {}, h('dt', {}, 'UBS no mapa'), h('dd', {}, fmtNum(nUbs + nUbsSim), nUbsSim ? h('small', {}, ` (${nUbsSim} simulada${nUbsSim > 1 ? 's' : ''})`) : null)),
    h('div', {}, h('dt', {}, 'Bairros em prioridade'), h('dd', {}, fmtNum(nPrior))),
  );

  const linhas = ranking.map((id) => {
    const a = porId.get(id);
    return { id, rotulo: a.nome, valor: a.pop - a.pop_cob, texto: fmtNum(a.pop - a.pop_cob) };
  });
  const lista = !linhas.length
    ? h('p', { class: 'nota' }, 'O ranking aparece quando as UBS estiverem no mapa.')
    : h('ol', { class: 'ranking' },
    linhas.map((l, i) => h('li', {},
      h('button', { type: 'button', class: 'ranking-btn', onclick: () => c.onPick(l.id) },
        h('span', { class: 'ranking-pos', 'aria-hidden': 'true' }, String(i + 1)),
        h('span', { class: 'ranking-nome' }, l.rotulo),
        h('span', { class: 'ranking-barra', 'aria-hidden': 'true' },
          h('span', { style: `width:${(l.valor / (linhas[0]?.valor || 1)) * 100}%` })),
        h('span', { class: 'ranking-val' }, l.texto),
      ))));

  const simBloco = !sim.disponivel ? null : h('div', { class: 'sim' },
    h('h3', {}, 'E se abrisse mais uma UBS?'),
    sim.ativo
      ? h('p', { class: 'sim-txt' },
        h('span', { class: 'so-mouse' }, 'Clique no mapa onde a nova UBS ficaria.'),
        h('span', { class: 'so-toque' }, 'Toque no mapa onde a nova UBS ficaria.'),
        ' O mapa e os números se recalculam na hora.')
      : h('p', { class: 'sim-txt' }, 'Teste um endereço e veja quantos moradores passariam a ter uma UBS por perto.'),
    sim.ganho != null
      ? h('p', { class: 'sim-res' }, h('strong', {}, `+${fmtNum(sim.ganho)}`), ' moradores passam a ter uma UBS por perto')
      : null,
    h('div', { class: 'sim-botoes' },
      h('button', { type: 'button', class: `btn ${sim.ativo ? 'btn-ativo' : ''}`, 'aria-pressed': String(sim.ativo), onclick: c.onSimular },
        sim.ativo ? 'Parar de simular' : 'Simular nova UBS'),
      h('button', { type: 'button', class: 'btn', onclick: c.onSugerir }, 'Sugerir melhor local'),
      nUbsSim ? h('button', { type: 'button', class: 'btn btn-quieto', onclick: c.onLimpar }, 'Limpar simulação') : null,
    ),
  );

  alvo.replaceChildren(...[
    h('h2', { id: 'cidade-titulo' }, 'Timon inteira'),
    kpis,
    h('h3', {}, 'Onde mais gente mora longe de uma UBS'),
    h('p', { class: 'sub' }, 'Moradores fora do raio, por bairro'),
    lista,
    simBloco,
    c.onAtendCidade ? h('div', { class: 'sim sim-atend' },
      h('button', { type: 'button', class: 'btn btn-primario', onclick: c.onAtendCidade }, 'Ver atendimentos da cidade (fictícios)')) : null,
  ].filter(Boolean));
}

// ---------------- quadro sem bairro escolhido ----------------
export function montarCardVazio(alvo, c) {
  alvo.replaceChildren(...[
    h('p', { class: 'card-zona' }, 'Resumo do bairro'),
    h('h2', { class: 'card-nome' }, 'Escolha um bairro'),
    h('p', { class: 'card-vazio-txt' }, 'Clique num bairro no mapa ou use a lista no alto para ver quantos moradores vivem perto de uma UBS.'),
    c.comAtendimentos ? h('p', { class: 'card-vazio-txt card-vazio-ubs' },
      h('i', { class: 'leg-ponto', 'aria-hidden': 'true' }),
      h('span', {},
        h('span', { class: 'so-mouse' }, 'Passe o mouse numa UBS para ver os atendimentos dela (dados fictícios).'),
        h('span', { class: 'so-toque' }, 'Toque numa UBS para ver os atendimentos dela (dados fictícios).'))) : null,
  ].filter(Boolean));
}

// ---------------- card de resumo ----------------
export function montarCard(alvo, a, c) {
  const p = c.params;
  const u = c.ubsProx[0];
  const e = c.escProx[0];
  alvo.replaceChildren(
    h('div', { class: 'card-topo' },
      h('div', {},
        h('p', { class: 'card-zona' }, a.zona === 'urbana' ? 'Zona urbana' : 'Zona rural'),
        h('h2', { class: 'card-nome' }, a.nome)),
      h('button', { type: 'button', class: 'fechar', 'aria-label': 'Fechar resumo do bairro', onclick: c.onFechar }, '×')),
    selo(a.status),
    h('p', { class: 'card-destaque' },
      h('strong', {}, fmtPct(a.cob)), ` dos moradores a até ${fmtDist(raioDe(a, p))} de uma UBS`),
    h('div', { class: 'card-barra', role: 'img', 'aria-label': `${fmtPct(a.cob)} coberto` },
      h('span', { style: `width:${(a.cob ?? 0) * 100}%;background:${STATUS[a.status].cor}` })),
    h('dl', { class: 'card-dados' },
      linha('Moradores', fmtNum(a.pop)),
      linha('Moradores por km²', fmtNum(a.dens)),
      linha('Crianças de 0 a 4 anos', fmtNum(a.pop04)),
      linha('Pessoas com 60 anos ou mais', fmtNum(a.pop60)),
      linha('UBS mais próxima', !u ? '—' : c.onAtendimentos && c.temAtendimentos(u.p.id)
        ? h('button', { type: 'button', class: 'link', title: 'Ver atendimentos desta UBS (dados fictícios)', onclick: () => c.onAtendimentos(u.p.id) }, `${u.p.nome}, ${fmtDist(u.dist)}`)
        : `${u.p.nome}, ${fmtDist(u.dist)}`),
      linha('Escola mais próxima', e ? `${e.p.nome}, ${fmtDist(e.dist)}` : '—'),
      e && e.p.ideb_ai != null ? linha('Ideb 2025 dessa escola (anos iniciais)', fmtDec(e.p.ideb_ai)) : null,
    ),
    h('button', { type: 'button', class: 'btn btn-primario', onclick: c.onDetalhes }, 'Ver detalhes'),
  );
}

const linha = (k, v) => h('div', {}, h('dt', {}, k), h('dd', {}, v));
const raioDe = (a, p) => (a.zona === 'urbana' ? p.raio_urbano_m : p.raio_rural_m);

// ---------------- painel de detalhes ----------------
export const ABAS = [
  ['saude', 'Saúde'],
  ['educacao', 'Educação'],
  ['demografia', 'Moradores'],
  ['saneamento', 'Saneamento'],
  ['metodo', 'Como foi calculado'],
  ['conecta', 'Com dados do Conecta'],
];

export function montarDetalhes(alvo, a, aba, c) {
  const abas = h('div', { class: 'abas', role: 'tablist', 'aria-label': 'Assuntos' },
    ABAS.map(([id, rot]) => h('button', {
      type: 'button', role: 'tab', id: `aba-${id}`, 'aria-selected': String(id === aba),
      'aria-controls': 'aba-conteudo', tabindex: id === aba ? '0' : '-1', class: 'aba',
      onclick: () => c.onAba(id),
      onkeydown: (ev) => {
        const i = ABAS.findIndex(([x]) => x === aba);
        if (ev.key === 'ArrowRight') c.onAba(ABAS[(i + 1) % ABAS.length][0], true);
        if (ev.key === 'ArrowLeft') c.onAba(ABAS[(i - 1 + ABAS.length) % ABAS.length][0], true);
      },
    }, rot)));

  const conteudo = h('div', { id: 'aba-conteudo', role: 'tabpanel', 'aria-labelledby': `aba-${aba}`, class: 'aba-conteudo' });
  const fn = { saude: abaSaude, educacao: abaEducacao, demografia: abaDemografia, saneamento: abaSaneamento, metodo: abaMetodo, conecta: abaConecta }[aba];
  conteudo.append(...[].concat(fn(a, c)));

  alvo.replaceChildren(
    h('div', { class: 'det-topo' },
      h('div', {},
        h('p', { class: 'card-zona' }, a ? (a.zona === 'urbana' ? 'Zona urbana' : 'Zona rural') : 'Timon (MA)'),
        h('h2', { id: 'detalhes-titulo', class: 'det-nome' }, a ? a.nome : 'Sobre o projeto')),
      h('button', { type: 'button', class: 'fechar', 'aria-label': 'Fechar detalhes', onclick: c.onFecharDetalhes }, '×')),
    abas,
    conteudo,
  );
}

function abaSaude(a, c) {
  if (!a) return abaSemBairro();
  const p = c.params;
  const r = raioDe(a, p);
  const prox = c.ubsProx;
  return [
    h('p', { class: 'det-lead' },
      h('strong', {}, fmtPct(a.cob)), ` dos ${fmtNum(a.pop)} moradores vivem a até ${fmtDist(r)} de uma UBS. `,
      `Ficam fora desse raio ${fmtNum(a.pop - a.pop_cob)} pessoas.`),
    h('h3', {}, 'Distância até as unidades mais próximas'),
    barrasH(prox.map((x) => ({ rotulo: x.p.nome, valor: x.dist, texto: fmtDist(x.dist) })), {
      ref: { valor: r, rotulo: 'Limite', texto: fmtDist(r) }, rotuloLarg: 180,
      max: Math.max(r * 1.25, ...prox.map((x) => x.dist)),
      descricao: 'Distância em linha reta do centro do bairro até as três unidades de saúde mais próximas',
    }),
    tabela([
      { titulo: 'Unidade', valor: (x) => x.p.nome },
      { titulo: 'Tipo', valor: (x) => x.p.tipo + (x.p.simulada ? ' (simulada)' : '') },
      { titulo: 'Distância', valor: (x) => fmtDist(x.dist), num: true },
    ], prox, 'Unidades mais próximas do centro do bairro'),
    h('p', { class: 'nota' }, 'Distância em linha reta a partir do ponto central do bairro, ponderado pelos moradores. O caminho real a pé costuma ser 20% a 40% maior.'),
  ];
}

function abaEducacao(a, c) {
  if (!a) return abaSemBairro();
  const media = c.resumo.cidade?.ideb_ai;
  const esc = c.escProx;
  const comIdeb = esc.filter((x) => x.p.ideb_ai != null);
  return [
    h('p', { class: 'det-lead' }, 'As três escolas mais próximas do centro do bairro.'),
    comIdeb.length
      ? barrasH(comIdeb.map((x) => ({ rotulo: x.p.nome, valor: x.p.ideb_ai, texto: fmtDec(x.p.ideb_ai) })), {
        max: 10, rotuloLarg: 180,
        ref: media != null ? { valor: media, rotulo: 'Média da rede municipal', texto: fmtDec(media) } : undefined,
        descricao: 'Ideb 2025 dos anos iniciais das escolas mais próximas',
      })
      : null,
    tabela([
      { titulo: 'Escola', valor: (x) => x.p.nome },
      { titulo: 'Rede', valor: (x) => x.p.rede || '—' },
      { titulo: 'Etapas', valor: (x) => x.p.etapas || '—' },
      { titulo: 'Distância', valor: (x) => fmtDist(x.dist), num: true },
      ...(media != null ? [{ titulo: 'Ideb anos iniciais', valor: (x) => fmtDec(x.p.ideb_ai), num: true }] : []),
    ], esc, 'Escolas mais próximas do centro do bairro'),
    h('p', { class: 'nota' }, media != null
      ? 'Ideb vai de 0 a 10. Escolas sem nota não tiveram alunos suficientes no Saeb ou não oferecem a etapa.'
      : 'Localização das escolas: Catálogo de Escolas do INEP. O Ideb 2025 por escola entra numa próxima versão do projeto.'),
  ];
}

function abaDemografia(a, c) {
  if (!a) return abaSemBairro();
  const rot = c.resumo.faixas_rotulos || [];
  const f = a.faixas || [];
  const mpd = a.dom ? a.pop / a.dom : null;
  return [
    h('dl', { class: 'det-numeros' },
      linha('Moradores', fmtNum(a.pop)),
      linha('Domicílios', fmtNum(a.dom)),
      linha('Moradores por domicílio', fmtDec(mpd)),
      linha('Área', `${fmtDec(a.area_km2)} km²`),
    ),
    h('h3', {}, 'Moradores por faixa de idade'),
    f.length
      ? barrasH(f.map((v, i) => ({ rotulo: `${rot[i] ?? ''} anos`, valor: v, texto: fmtNum(v) })), { rotuloLarg: 90, descricao: 'Moradores por faixa de idade' })
      : h('p', { class: 'nota' }, 'Sem dados de idade para este bairro.'),
  ];
}

function abaSaneamento(a, c) {
  if (!a) return abaSemBairro();
  const cid = c.resumo.cidade || {};
  const itens = [
    ['Água da rede geral', a.agua, cid.agua],
    ['Esgoto na rede geral ou pluvial', a.esgoto, cid.esgoto],
    ['Lixo coletado na porta', a.lixo, cid.lixo],
  ].filter(([, v]) => v != null);
  if (!itens.length) return h('p', { class: 'nota' }, 'Sem dados de saneamento para este bairro.');
  return [
    h('p', { class: 'det-lead' }, 'Parte dos domicílios do bairro com cada serviço. A marca vertical em cada linha é a média de Timon.'),
    barrasH(itens.map(([r, v, m]) => ({ rotulo: r, valor: v, texto: fmtPct(v), ref: m, refTexto: fmtPct(m) })), {
      max: 1, rotuloLarg: 200, refRotulo: 'média de Timon', valoresNaColuna: true, descricao: 'Domicílios com água, esgoto e coleta de lixo',
    }),
    tabela([
      { titulo: 'Serviço', valor: (x) => x[0] },
      { titulo: 'Bairro', valor: (x) => fmtPct(x[1]), num: true },
      { titulo: 'Timon', valor: (x) => fmtPct(x[2]), num: true },
    ], itens, 'Saneamento: bairro e média da cidade'),
  ];
}

function abaMetodo(a, c) {
  const p = c.params;
  const fontes = c.resumo.fontes || [];
  return [
    h('h3', {}, 'O que o mapa mostra'),
    h('p', {}, `Cada área colorida é um bairro. A cor diz quanto dos moradores vive a até ${fmtDist(p.raio_urbano_m)} de uma UBS na zona urbana, ou a até ${fmtDist(p.raio_rural_m)} na zona rural.`),
    h('h3', {}, 'Como a cobertura é calculada'),
    h('ol', { class: 'passos' },
      h('li', {}, 'Os moradores de cada setor censitário do IBGE (Censo 2022) são colocados no ponto central do setor.'),
      h('li', {}, 'Para cada setor, mede-se a distância em linha reta até a UBS mais próxima cadastrada no CNES. Os CAPS aparecem no mapa, mas não entram na conta, porque atendem saúde mental e não a atenção básica.'),
      h('li', {}, `O setor conta como coberto se essa distância for de até ${fmtDist(p.raio_urbano_m)} (urbano) ou ${fmtDist(p.raio_rural_m)} (rural).`),
      h('li', {}, `A cobertura do bairro é a soma dos moradores dos setores cobertos dividida pelo total de moradores. ${fmtPct(p.limiar_bom)} ou mais é "Bem atendido", de ${fmtPct(p.limiar_atencao)} a ${fmtPct(p.limiar_bom)} é "Atenção" e abaixo disso é "Prioridade".`),
    ),
    h('h3', {}, 'Limites'),
    h('ul', {},
      h('li', {}, 'Distância em linha reta, não pelo caminho das ruas.'),
      h('li', {}, 'Mede só a distância. Não mede horário, equipes, filas ou qual UBS atende cada endereço.'),
      h('li', {}, 'A população é a do Censo 2022. Bairros que cresceram depois disso aparecem com menos moradores.'),
    ),
    h('h3', {}, 'Atendimentos nas UBS (dados fictícios)'),
    h('p', {}, 'Os atendimentos que aparecem ao passar o mouse numa UBS e no painel "Ver atendimentos da cidade" são fictícios. Foram gerados por um programa só para mostrar como seria um painel alimentado pelo e-SUS APS da Prefeitura. O tamanho de cada UBS no painel acompanha quantos moradores a têm como UBS mais próxima (dado real do Censo 2022), mas os totais, os meses, os tipos de atendimento e as idades são inventados.'),
    h('h3', {}, 'Saneamento'),
    h('p', {}, 'Água: domicílios abastecidos pela rede geral. Esgoto: domicílios com esgoto na rede geral ou pluvial. Lixo: domicílios com coleta na porta por serviço de limpeza. O IBGE oculta valores muito pequenos para proteger os moradores; cada indicador usa só os setores em que o número foi divulgado, e o bairro fica sem valor quando eles somam menos de 80% dos domicílios.'),
    h('h3', {}, 'Qualidade dos dados'),
    qualidade(c.resumo.qualidade),
    h('h3', {}, 'Fontes'),
    fontes.length
      ? h('ul', { class: 'fontes' }, fontes.map((f) => h('li', {}, h('a', { href: f.url, target: '_blank', rel: 'noopener' }, f.nome), f.nota ? `. ${f.nota}` : '')))
      : h('p', { class: 'nota' }, 'As fontes aparecem aqui quando o site usa os dados reais.'),
    h('p', { class: 'nota' }, `Dados gerados em ${c.resumo.gerado_em}. O código da análise está no repositório do projeto.`),
  ];
}

function qualidade(q) {
  if (!q) return h('p', { class: 'nota' }, 'Sem observações.');
  const itens = (q.ubs || []).map((a) => h('li', {}, h('strong', {}, `${a.unidade}. `), a.problema));
  const esc = q.escolas || [];
  const semCoord = esc.filter((e) => e.problema.startsWith('Sem coordenadas')).length;
  const paral = esc.filter((e) => e.problema.startsWith('Escola paralisada')).length;
  if (semCoord) itens.push(h('li', {}, h('strong', {}, 'Escolas. '), `${semCoord} escolas em funcionamento estão sem localização no Catálogo do INEP e não aparecem no mapa. ${paral} escolas constam como paralisadas e também ficaram de fora.`));
  itens.push(h('li', {}, h('strong', {}, 'Nomes de bairro. '), 'O endereço das UBS no CNES usa nomes populares (Vila do Bec, Cinturão Verde, Residencial Cocais) que não são bairros oficiais do IBGE. O mapa usa sempre a localização do ponto, não o nome do bairro no cadastro.'));
  return h('ul', { class: 'qualidade' }, itens);
}

function abaConecta() {
  return [
    h('p', { class: 'det-lead' }, 'Este projeto usa só dados abertos. Com os dados que a plataforma Conecta Timon já registra, a mesma tela poderia mostrar, por bairro:'),
    h('ul', { class: 'lista-conecta' },
      h('li', {}, h('strong', {}, 'Pedidos de zeladoria. '), 'Iluminação, buracos e entulho: quantos foram abertos, quanto tempo levaram para ser resolvidos e onde voltam a aparecer.'),
      h('li', {}, h('strong', {}, 'Agendamentos de saúde. '), 'Tempo de espera por especialidade e de onde vêm os pacientes.'),
      h('li', {}, h('strong', {}, 'Avaliação dos serviços. '), 'Nota dada pelos moradores, por serviço e por secretaria.'),
      h('li', {}, h('strong', {}, 'Uso da plataforma. '), 'Que parte dos moradores já tem cadastro e quais serviços mais procuram.'),
      h('li', {}, h('strong', {}, 'Vagas de emprego. '), 'Vagas do SINE ao lado das admissões do Novo CAGED.'),
    ),
    h('p', { class: 'nota' }, 'Nada desta aba vem de dados internos. É uma proposta do que seria possível.'),
  ];
}

function abaSemBairro() {
  return h('p', { class: 'nota' }, 'Escolha um bairro no mapa ou na lista para ver este assunto.');
}
