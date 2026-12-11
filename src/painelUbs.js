// Painel de atendimentos de uma UBS. TODOS os números de atendimento são FICTÍCIOS:
// servem só para mostrar como seria o painel com dados do e-SUS APS.
import { barrasH, colunas, fmtNum, fmtPct } from './graficos.js';
import { h } from './ui.js';

const CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const LONGO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mes = (am) => {
  const [a, m] = am.split('-').map(Number);
  return { curto: CURTO[m - 1], comAno: `${CURTO[m - 1]}/${String(a).slice(2)}`, longo: `${LONGO[m - 1]} de ${a}` };
};
const IDADES_CURTAS = ['0 a 14', '15 a 29', '30 a 59', '60 ou mais'];
const etiqueta = () => h('span', { class: 'pu-tag' }, 'fictício');
const kpi = (rot, val) => h('div', {}, h('dt', {}, rot), h('dd', {}, val));

export function montarPainelUbs(alvo, u, d, meta, c) {
  const total = d.mensal.reduce((x, y) => x + y, 0);
  const pico = d.mensal.indexOf(Math.max(...d.mensal));
  const ini = mes(meta.meses[0]), fim = mes(meta.meses[meta.meses.length - 1]);
  const tipos = meta.tipos.map((t, i) => ({ rotulo: t, valor: d.tipos[i] })).sort((a, b) => b.valor - a.valor);

  alvo.replaceChildren(...[
    h('div', { class: 'pu-topo' },
      h('div', {},
        h('p', { class: 'card-zona' }, 'Unidade Básica de Saúde'),
        h('h2', { id: 'pu-titulo', class: 'pu-nome' }, u.nome)),
      c.fixo ? h('button', { type: 'button', class: 'fechar', 'aria-label': 'Fechar atendimentos da UBS', onclick: c.onFechar }, '×') : null),
    h('p', { class: 'pu-aviso' },
      h('strong', {}, 'Dados fictícios. '),
      'Criados só para demonstrar o painel. Não são atendimentos reais.'),
    h('dl', { class: 'pu-kpis' },
      kpi('Atendimentos em 12 meses', fmtNum(total)),
      kpi('Média por mês', fmtNum(total / 12)),
      kpi('Mês com mais atendimentos', mes(meta.meses[pico]).comAno)),
    h('h3', {}, 'Atendimentos por mês', etiqueta()),
    colunas(meta.meses.map((m, i) => ({
      rotulo: mes(m).curto, valor: d.mensal[i], texto: fmtNum(d.mensal[i]),
      dica: `atendimentos em ${mes(m).longo} (fictício)`,
    })), { largura: 360, altura: 96, descricao: `Atendimentos fictícios por mês, de ${ini.longo} a ${fim.longo}` }),
    h('h3', {}, 'Por tipo de atendimento', etiqueta()),
    barrasH(tipos.map((t) => ({ rotulo: t.rotulo, valor: t.valor, texto: fmtNum(t.valor) })), {
      largura: 360, rotuloLarg: 158, altLinha: 23, valoresNaColuna: true,
      descricao: 'Atendimentos fictícios em 12 meses, por tipo',
    }),
    h('h3', {}, 'Por idade, em anos', etiqueta()),
    h('ul', { class: 'pu-idades' },
      IDADES_CURTAS.map((f, i) => h('li', {}, h('strong', {}, fmtPct(d.faixas[i] / total)), h('span', {}, f)))),
    h('p', { class: 'pu-rodape' },
      `Período: ${ini.comAno} a ${fim.comAno}.`,
      d.pop_proxima ? ` Esta é a UBS mais próxima de ${fmtNum(d.pop_proxima)} moradores (Censo 2022, dado real).` : ''),
    c.fixo ? null : h('p', { class: 'pu-dica' }, 'Clique na UBS para deixar o painel aberto.'),
  ].filter(Boolean));
}

// Painel com a soma dos atendimentos (FICTÍCIOS) de todas as UBS do mapa
const soma = (v) => v.reduce((x, y) => x + y, 0);

export function montarPainelCidade(alvo, meta, ubs, c) {
  const lista = ubs.filter((u) => meta.ubs[u.id]).map((u) => ({ u, d: meta.ubs[u.id], total: soma(meta.ubs[u.id].mensal) }));
  const mensal = meta.meses.map((_, i) => soma(lista.map((x) => x.d.mensal[i])));
  const tipos = meta.tipos.map((t, i) => ({ rotulo: t, valor: soma(lista.map((x) => x.d.tipos[i])) })).sort((a, b) => b.valor - a.valor);
  const faixas = meta.faixas.map((_, i) => soma(lista.map((x) => x.d.faixas[i])));
  const total = soma(mensal);
  const pico = mensal.indexOf(Math.max(...mensal));
  const ini = mes(meta.meses[0]), fim = mes(meta.meses[meta.meses.length - 1]);
  lista.sort((a, b) => b.total - a.total);
  const W = c.compacto ? 360 : 640;

  alvo.replaceChildren(
    h('div', { class: 'det-topo' },
      h('div', {},
        h('p', { class: 'card-zona' }, 'Timon inteira'),
        h('h2', { id: 'pa-titulo', class: 'det-nome' }, 'Atendimentos nas UBS')),
      h('button', { type: 'button', class: 'fechar', 'aria-label': 'Fechar atendimentos da cidade', onclick: c.onFechar }, '×')),
    h('div', { class: 'aba-conteudo pa-conteudo' },
      h('p', { class: 'pu-aviso' },
        h('strong', {}, 'Dados fictícios. '),
        'Criados só para mostrar como este painel funcionaria com os dados do e-SUS APS. Não são atendimentos reais das UBS de Timon.'),
      h('dl', { class: 'pu-kpis pu-kpis-4' },
        kpi('Atendimentos em 12 meses', fmtNum(total)),
        kpi('Média por mês', fmtNum(total / 12)),
        kpi('Mês com mais atendimentos', mes(meta.meses[pico]).comAno),
        kpi('UBS no painel', fmtNum(lista.length))),
      h('h3', {}, 'Atendimentos por mês', etiqueta()),
      colunas(meta.meses.map((m, i) => ({
        rotulo: mes(m).curto, valor: mensal[i], texto: fmtNum(mensal[i]),
        dica: `atendimentos em ${mes(m).longo}, somando as UBS (fictício)`,
      })), { largura: W, altura: c.compacto ? 130 : 150, descricao: `Atendimentos fictícios por mês em Timon, de ${ini.longo} a ${fim.longo}` }),
      h('div', { class: 'pa-duas' },
        h('div', {},
          h('h3', {}, 'Por tipo de atendimento', etiqueta()),
          barrasH(tipos.map((t) => ({ rotulo: t.rotulo, valor: t.valor, texto: fmtNum(t.valor) })), {
            largura: 360, rotuloLarg: 158, altLinha: 25, valoresNaColuna: true,
            descricao: 'Atendimentos fictícios em 12 meses, por tipo, somando as UBS',
          })),
        h('div', {},
          h('h3', {}, 'Por idade', etiqueta()),
          h('ul', { class: 'pu-idades pu-idades-2' },
            meta.faixas.map((f, i) => h('li', {}, h('strong', {}, fmtPct(faixas[i] / total)), h('span', {}, f)))))),
      h('h3', {}, 'Atendimentos por UBS', etiqueta()),
      h('p', { class: 'nota pa-instrucao' }, 'Clique numa UBS para ver o painel dela no mapa.'),
      barrasH(lista.map((x) => ({ id: x.u.id, rotulo: x.u.nome.replace(/^UBS /, ''), valor: x.total, texto: fmtNum(x.total) })), {
        largura: W, rotuloLarg: c.compacto ? 170 : 230, altLinha: 24, valoresNaColuna: true,
        descricao: 'Atendimentos fictícios em 12 meses, por UBS',
        onEscolher: (l) => c.onEscolherUbs(l.id),
      }),
      h('p', { class: 'pu-rodape' },
        `Período: ${ini.comAno} a ${fim.comAno}. Soma das ${lista.length} UBS do mapa. Os CAPS e a UBS com coordenada inconsistente no CNES ficam de fora.`),
    ),
  );
}
