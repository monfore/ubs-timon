"""Regras de cálculo do projeto UBS - Timon.

As mesmas regras existem em src/calculos.js (usadas no simulador do site).
Qualquer mudança aqui precisa ser repetida lá.
"""
from __future__ import annotations

import json
import math
from datetime import date
from pathlib import Path

RAIO_URBANO_M = 1000   # distância caminhável (~15 min a pé)
RAIO_RURAL_M = 5000
LIMIAR_BOM = 0.80      # >= 80% da população coberta
LIMIAR_ATENCAO = 0.50  # 50% a 80%


def haversine_m(lon1, lat1, lon2, lat2):
    r = 6371008.8
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def raio(zona: str) -> int:
    return RAIO_URBANO_M if zona == "urbana" else RAIO_RURAL_M


def status(cob: float | None, pop: float) -> str:
    if not pop or cob is None:
        return "sem"
    if cob >= LIMIAR_BOM:
        return "bom"
    if cob >= LIMIAR_ATENCAO:
        return "atencao"
    return "prioridade"


def mais_proximos(lon, lat, pontos, n=3):
    d = sorted(((haversine_m(lon, lat, p["lon"], p["lat"]), p) for p in pontos), key=lambda t: t[0])
    return [{"id": p["id"], "dist": round(dist)} for dist, p in d[:n]]


def calcular(areas: list[dict], setores: list[dict], ubs: list[dict], escolas: list[dict]):
    """areas: [{id, nome, zona, geometry(geojson), area_km2, dom, faixas, agua, esgoto, lixo}]
    setores: [{lon, lat, pop, area, zona}]  (centroides dos setores censitários)
    Devolve as áreas com as métricas preenchidas."""
    # CAPS é saúde mental, não atenção básica: aparece no mapa, mas não entra na cobertura
    ubs = [u for u in ubs if u.get("tipo") != "CAPS" and not u.get("fora")]
    por_area: dict[str, list[dict]] = {}
    for s in setores:
        s["dist_ubs"] = min(haversine_m(s["lon"], s["lat"], u["lon"], u["lat"]) for u in ubs) if ubs else None
        s["coberto"] = s["dist_ubs"] is not None and s["dist_ubs"] <= raio(s["zona"])
        por_area.setdefault(s["area"], []).append(s)

    for a in areas:
        ss = por_area.get(a["id"], [])
        pop = sum(s["pop"] for s in ss)
        pop_cob = sum(s["pop"] for s in ss if s["coberto"])
        a["pop"] = pop
        a["pop_cob"] = pop_cob
        a["cob"] = round(pop_cob / pop, 4) if pop else None
        a["status"] = status(a["cob"], pop)
        a["dens"] = round(pop / a["area_km2"]) if a.get("area_km2") else 0
        # ponto de referência: média dos centroides ponderada pela população
        if pop:
            lon = sum(s["lon"] * s["pop"] for s in ss) / pop
            lat = sum(s["lat"] * s["pop"] for s in ss) / pop
        else:
            lon, lat = a["centro"]
        a["ref"] = [round(lon, 6), round(lat, 6)]
        a["ubs_prox"] = mais_proximos(lon, lat, ubs)
        a["esc_prox"] = mais_proximos(lon, lat, escolas)
    return areas


def ranking(areas: list[dict], n=8):
    rs = [a for a in areas if a["pop"]]
    rs.sort(key=lambda a: a["pop"] - a["pop_cob"], reverse=True)
    return [a["id"] for a in rs[:n] if a["pop"] - a["pop_cob"] > 0]


def _arred(c, n=5):
    return [_arred(x, n) for x in c] if isinstance(c, (list, tuple)) else round(c, n)


def gravar(destino: Path, areas, setores, ubs, escolas, resumo: dict):
    destino.mkdir(parents=True, exist_ok=True)
    campos = ["id", "nome", "zona", "area_km2", "pop", "pop_cob", "cob", "status", "dens", "dom",
              "pop04", "pop60", "faixas", "agua", "esgoto", "lixo", "ref"]
    fc = {"type": "FeatureCollection", "features": []}
    for i, a in enumerate(areas):
        fc["features"].append({
            "type": "Feature", "id": i,
            "properties": {k: a.get(k) for k in campos},
            "geometry": {"type": a["geometry"]["type"], "coordinates": _arred(a["geometry"]["coordinates"])},
        })
    (destino / "areas.geojson").write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), "utf-8")
    sdados = [[round(s["lon"], 5), round(s["lat"], 5), s["pop"], s["area"], s["zona"]] for s in setores]
    (destino / "setores.json").write_text(json.dumps({"campos": ["lon", "lat", "pop", "area", "zona"], "dados": sdados},
                                                     ensure_ascii=False, separators=(",", ":")), "utf-8")
    pt = lambda p: {**p, "lon": round(p["lon"], 5), "lat": round(p["lat"], 5)}
    (destino / "pontos.json").write_text(json.dumps({"ubs": [pt(u) for u in ubs], "escolas": [pt(e) for e in escolas]}, ensure_ascii=False,
                                                    separators=(",", ":")), "utf-8")
    resumo = {
        **resumo,
        "gerado_em": date.today().isoformat(),
        "parametros": {"raio_urbano_m": RAIO_URBANO_M, "raio_rural_m": RAIO_RURAL_M,
                       "limiar_bom": LIMIAR_BOM, "limiar_atencao": LIMIAR_ATENCAO},
        "ranking": ranking(areas),
    }
    (destino / "resumo.json").write_text(json.dumps(resumo, ensure_ascii=False, separators=(",", ":")), "utf-8")
