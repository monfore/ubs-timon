# UBS - Timon

Mapa interativo que mostra, bairro por bairro, quanto da população de Timon (MA) mora perto de uma Unidade Básica de Saúde (UBS).

**Site:** https://atlas-timon.vercel.app

![Tela do site com o bairro Parque Piauí selecionado e o painel de atendimentos da UBS Bela Vista](docs/tela.jpg)

> Projeto independente de portfólio de Marcelo Monforte, feito com dados públicos. Não é um site oficial da Prefeitura de Timon.
> Os **atendimentos** mostrados nas UBS são **fictícios** (veja [Dados fictícios](#dados-fictícios)).

## O que o site mostra

- **Cor de cada bairro:** a parcela dos moradores que vive a até 1 km de uma UBS (5 km na zona rural).
  - **Bem atendido:** 80% ou mais.
  - **Atenção:** de 50% a 80%.
  - **Prioridade:** menos de 50%.
- **Quadro do bairro:** moradores, densidade, crianças, idosos, UBS e escola mais próximas, com detalhes de saúde, educação, moradores e saneamento.
- **Simulação:** clique no mapa para abrir uma UBS imaginária e ver quantos moradores passariam a ter uma por perto. Há também um botão que sugere o melhor local.
- **Painel de atendimentos:** abre ao passar o mouse numa UBS. Existe também um painel com a soma da cidade inteira. Nos dois, os dados são fictícios.

## Principais resultados

Base: Censo 2022 e CNES.

| Indicador | Valor |
|---|---|
| Moradores de Timon | 174.465 |
| Moradores da zona urbana a até 1 km de uma UBS | 90% |
| Moradores fora do raio de uma UBS | 25.776 |
| UBS no mapa | 38 |
| Melhor local para uma nova UBS | Mutirão: +5.331 moradores cobertos, e a cobertura urbana vai de 89,8% para 93,2% |
| Domicílios com esgoto na rede geral ou pluvial | 20,2% |

## Como a cobertura é calculada

1. **População:** os moradores de cada setor censitário do IBGE (Censo 2022) são colocados num ponto dentro do setor.
2. **Distância:** para cada setor, mede-se a distância em linha reta até a UBS mais próxima do CNES. Os CAPS aparecem no mapa, mas não entram na conta.
3. **Raio:** o setor conta como coberto se essa distância for de até 1 km na zona urbana ou 5 km na zona rural.
4. **Cobertura do bairro:** soma dos moradores dos setores cobertos dividida pelo total de moradores do bairro.

**Limites do método**
- A distância é em linha reta, não pelo caminho das ruas.
- Não mede a capacidade das UBS, nem qual equipe atende cada endereço.
- O raio de 1 km e o corte de 80% são critérios do projeto, não uma regra oficial.

As mesmas regras estão em `scripts/metricas.py` (Python) e `src/calculos.js` (simulador do site).

## Qualidade dos dados

Três UBS rurais estavam com a coordenada do CNES entre 14 e 31 km longe do povoado indicado no próprio endereço. A posição delas foi trocada pela da escola do mesmo povoado, que vem do Catálogo de Escolas do INEP.

Uma quarta UBS também está com a coordenada inconsistente, mas não havia referência para corrigir. Ela ficou fora da conta.

Todos esses casos aparecem no site, na aba "Como foi calculado".

## Dados fictícios

O arquivo `public/dados/atendimentos_ficticios.json` é gerado por `scripts/atendimentos_ficticios.py`. Ele serve só para mostrar como seria um painel alimentado pelo e-SUS APS. Esses números não são atendimentos reais.

O volume de cada UBS acompanha quantos moradores a têm como UBS mais próxima, um dado real do Censo. Já os totais, os meses, os tipos de atendimento e as idades são inventados, com semente fixa para o resultado ser sempre o mesmo.

## Fontes

- IBGE, Censo 2022: [malha de setores censitários com atributos](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/malha_com_atributos/) e [agregados por setores](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Setor_csv/) (demografia e características dos domicílios, parte 2)
- INEP: [Catálogo de Escolas](https://www.gov.br/inep/pt-br/acesso-a-informacao/dados-abertos/inep-data/catalogo-de-escolas)
- Ministério da Saúde: [CNES, API de dados abertos](https://apidadosabertos.saude.gov.br/)
- Mapa de fundo: [OpenFreeMap](https://openfreemap.org/), com dados do OpenStreetMap

## Estrutura

```
index.html, src/        site (JavaScript sem framework, MapLibre GL JS, Vite)
public/dados/           dados prontos que o site lê
scripts/                pipeline em Python que gera public/dados/
dados_brutos/           arquivos de entrada (recortes de Timon)
docs/                   imagem do README
```

## Como rodar

O site:

```bash
npm install
npm run dev
```

Para gerar os dados de novo:

1. Baixe `MA_setores_CD2022.gpkg` da malha de setores com atributos do IBGE e coloque em `dados_brutos/`. O arquivo tem 50 MB e não está no repositório.
2. Rode:

```bash
pip install -r requirements.txt
cd scripts
python gerar_dados.py
python atendimentos_ficticios.py
```

Os arquivos de `dados_brutos/ibge/` são recortes de Timon (código IBGE 2112209) dos arquivos nacionais do IBGE.

## Tecnologias

Python (GeoPandas, Shapely, pandas), JavaScript, MapLibre GL JS, Vite e Vercel.
