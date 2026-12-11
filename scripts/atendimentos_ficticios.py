"""Gera uma base FICTÍCIA de atendimentos nas UBS de Timon, só para demonstrar o painel.

Nada aqui vem de sistema da Prefeitura (e-SUS, SISAB). O que é real:
  - a lista de UBS e a localização (CNES);
  - os moradores para quem cada UBS é a mais próxima (Censo 2022), usados só
    para dar um tamanho plausível ao volume inventado.

Saída: public/dados/atendimentos_ficticios.json
"""
import json
import math
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parent.parent
DADOS = RAIZ / "public" / "dados"

MESES = ["2025-12"] + [f"2026-{m:02d}" for m in range(1, 12)]
# Sazonalidade inventada: queda nas festas e em julho, pico na campanha de gripe (abr-mai)
SAZONAL = [0.86, 0.88, 0.95, 1.04, 1.12, 1.15, 1.07, 0.94, 1.00, 1.01, 1.03, 0.98]
TIPOS = ["Consulta médica", "Consulta de enfermagem", "Procedimentos", "Vacinação", "Odontologia", "Pré-natal"]
TIPOS_BASE = [0.30, 0.24, 0.13, 0.14, 0.11, 0.08]
FAIXAS = ["0 a 14 anos", "15 a 29 anos", "30 a 59 anos", "60 anos ou mais"]
FAIXAS_BASE = [0.22, 0.19, 0.38, 0.21]


def haversine(lon1, lat1, lon2, lat2):
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def repartir(total, pesos):
    """Divide um total inteiro pelos pesos, sem perder nem sobrar atendimento."""
    brutos = [total * p for p in pesos]
    base = [int(b) for b in brutos]
    resto = total - sum(base)
    for i in sorted(range(len(pesos)), key=lambda i: brutos[i] - base[i], reverse=True)[:resto]:
        base[i] += 1
    return base


def main():
    pontos = json.loads((DADOS / "pontos.json").read_text())
    setores = json.loads((DADOS / "setores.json").read_text())
    resumo = json.loads((DADOS / "resumo.json").read_text())
    p = resumo["parametros"]
    i = {c: k for k, c in enumerate(setores["campos"])}
    ubs = [u for u in pontos["ubs"] if u.get("tipo") != "CAPS" and not u.get("fora")]

    # moradores para quem cada UBS é a mais próxima (dentro do raio)
    pop_prox = {u["id"]: 0 for u in ubs}
    for d in setores["dados"]:
        dist, uid = min((haversine(d[i["lon"]], d[i["lat"]], u["lon"], u["lat"]), u["id"]) for u in ubs)
        raio = p["raio_urbano_m"] if d[i["zona"]] == "urbana" else p["raio_rural_m"]
        if dist <= raio:
            pop_prox[uid] += d[i["pop"]]

    saida = {
        "ficticio": True,
        "aviso": "Dados fictícios, criados só para demonstrar o painel. Não são atendimentos reais das UBS de Timon.",
        "gerado_em": resumo.get("gerado_em"),
        "meses": MESES,
        "tipos": TIPOS,
        "faixas": FAIXAS,
        "ubs": {},
    }
    for u in ubs:
        rng = np.random.default_rng(int(u["id"]))
        pop = pop_prox[u["id"]]
        equipes = int(min(4, max(1, round(pop / 3500))))
        base_mes = equipes * rng.uniform(650, 900)
        mensal = [int(round(base_mes * s * rng.normal(1, 0.05))) for s in SAZONAL]
        total = sum(mensal)
        tipos = repartir(total, list(rng.dirichlet(np.array(TIPOS_BASE) * 120)))
        faixas = repartir(total, list(rng.dirichlet(np.array(FAIXAS_BASE) * 150)))
        saida["ubs"][u["id"]] = {"mensal": mensal, "tipos": tipos, "faixas": faixas, "pop_proxima": pop}

    (DADOS / "atendimentos_ficticios.json").write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")))
    tot = [sum(v["mensal"]) for v in saida["ubs"].values()]
    print(f"{len(tot)} UBS, de {min(tot):,} a {max(tot):,} atendimentos fictícios em 12 meses; soma {sum(tot):,}")


if __name__ == "__main__":
    main()
