"""Gera os dados do projeto UBS - Timon a partir das fontes públicas.

Entradas (pasta dados_brutos/):
  MA_setores_CD2022.gpkg                       IBGE, malha de setores com população (Censo 2022)
  ibge/Agregados_por_setores_demografia_BR_TIMON.csv
  ibge/Agregados_por_setores_caracteristicas_domicilio2_*_TIMON.csv   (opcional: saneamento)
  escolas_inep_timon.csv                      INEP, Catálogo de Escolas
  cnes/*.json                                 CNES, UBS e CAPS (opcional até chegar)

Saída: public/dados/ (areas.geojson, setores.json, pontos.json, resumo.json)
"""
import glob
import json
from pathlib import Path

import geopandas as gpd
import pandas as pd
from shapely.geometry import MultiPolygon, Polygon
from shapely.geometry.polygon import orient
from shapely.validation import make_valid

import metricas as m
from escolas import carregar as carregar_escolas, nome_bonito as escola_nome

RAIZ = Path(__file__).resolve().parents[1]
BRUTOS = RAIZ / "dados_brutos"
MUN = "2112209"
UTM = 31983  # SIRGAS 2000 / UTM 23S
FAIXAS = ["0–4", "5–9", "10–14", "15–19", "20–24", "25–29", "30–39", "40–49", "50–59", "60–69", "70+"]
VAR_FAIXAS = [f"V010{n}" for n in range(31, 42)]  # total por faixa de idade (V01031..V01041)


def num(s):
    return pd.to_numeric(s.astype(str).str.replace(",", ".").str.strip(), errors="coerce")


# ---------------------------------------------------------------- setores
st = gpd.read_file(BRUTOS / "MA_setores_CD2022.gpkg", where=f"CD_MUN = '{MUN}'")
st["pop"] = num(st["v0001"]).fillna(0).astype(int)
st["dom"] = num(st["v0007"]).fillna(0).astype(int)
assert st["pop"].sum() == 174465, "a soma da população não bate com o total do IBGE"


def unidade(r):
    if isinstance(r.NM_BAIRRO, str):
        return r.CD_BAIRRO, r.NM_BAIRRO, "urbana"
    if r.NM_DIST == "Buriti Cortado":
        return ("BURITI-SEDE", "Buriti Cortado (vila)", "urbana") if r.SITUACAO == "Urbana" else \
               ("RURAL-BURITI", "Zona rural de Buriti Cortado", "rural")
    return ("URBANA-OUTRAS", "Áreas urbanas fora dos bairros oficiais", "urbana") if r.SITUACAO == "Urbana" else \
           ("RURAL-SEDE", "Zona rural do distrito sede", "rural")


st[["area_id", "area_nome", "zona_area"]] = st.apply(lambda r: pd.Series(unidade(r)), axis=1)
st["zona"] = st["SITUACAO"].map({"Urbana": "urbana", "Rural": "rural"})

# idade
dem = pd.read_csv(BRUTOS / "ibge" / "Agregados_por_setores_demografia_BR_TIMON.csv", sep=";", dtype=str)
dem = dem.rename(columns={"CD_setor": "CD_SETOR"})
for v in VAR_FAIXAS:
    dem[v] = num(dem[v])
st = st.merge(dem[["CD_SETOR"] + VAR_FAIXAS], on="CD_SETOR", how="left")

# saneamento (parte 2 das características do domicílio). O IBGE suprime valores pequenos ("X"):
# cada indicador usa só os setores em que a sua variável não foi suprimida.
SAN = {"agua": "V00111",   # abastecimento pela rede geral de distribuição
       "esgoto": "V00309", # esgoto na rede geral ou pluvial
       "lixo": "V00397"}   # lixo coletado no domicílio por serviço de limpeza
san_arqs = glob.glob(str(BRUTOS / "ibge" / "*caracteristicas_domicilio2*_TIMON.csv"))
TEM_SAN = bool(san_arqs)
if TEM_SAN:
    san = pd.read_csv(san_arqs[0], sep=";", dtype=str).rename(columns={"setor": "CD_SETOR"})
    for chave, v in SAN.items():
        san[f"s_{chave}"] = num(san[v])
    st = st.merge(san[["CD_SETOR"] + [f"s_{k}" for k in SAN]], on="CD_SETOR", how="left")

# ponto de cada setor: ponto interno (não o centroide, que pode cair fora em setores curvos)
utm = st.to_crs(UTM)
pts = gpd.GeoSeries(utm.geometry.representative_point(), crs=UTM).to_crs(4326)
st["lon"], st["lat"] = pts.x.values, pts.y.values

# ---------------------------------------------------------------- áreas (bairros + zonas)
def limpar(geom, rural):
    """Fecha frestas entre setores, tira buracos e pedaços minúsculos e simplifica."""
    geom = make_valid(geom).buffer(3, join_style=2).buffer(-3, join_style=2)
    min_buraco = 50_000 if rural else 2_000      # m²
    min_parte = 20_000 if rural else 1_000
    partes = geom.geoms if isinstance(geom, MultiPolygon) else [geom]
    limpas = []
    for pg in partes:
        if not isinstance(pg, Polygon) or pg.area < min_parte:
            continue
        pg = Polygon(pg.exterior, [i for i in pg.interiors if Polygon(i).area >= min_buraco])
        pg = pg.simplify(40 if rural else 4, preserve_topology=True)
        if pg.is_valid and not pg.is_empty:
            limpas.append(orient(pg, 1.0))
    return limpas[0] if len(limpas) == 1 else MultiPolygon(limpas)


areas = []
geo = utm.dissolve(by="area_id")
for aid, g in st.groupby("area_id"):
    geom = limpar(geo.loc[aid].geometry, g["zona_area"].iloc[0] == "rural")
    geom = gpd.GeoSeries([geom], crs=UTM).to_crs(4326).iloc[0]
    faixas = [int(g[v].sum()) for v in VAR_FAIXAS]
    a = {
        "id": aid, "nome": g["area_nome"].iloc[0], "zona": g["zona_area"].iloc[0],
        "geometry": json.loads(gpd.GeoSeries([geom]).to_json())["features"][0]["geometry"],
        "area_km2": round(float(g["AREA_KM2"].astype(float).sum()), 3),
        "dom": int(g["dom"].sum()), "faixas": faixas,
        "pop04": faixas[0], "pop60": faixas[9] + faixas[10],
        "faixas_cobertura": round(sum(faixas) / max(1, int(g["pop"].sum())), 3),
        "centro": [geom.centroid.x, geom.centroid.y],
        "agua": None, "esgoto": None, "lixo": None,
    }
    if TEM_SAN:
        for chave in SAN:
            ok = g[g[f"s_{chave}"].notna()]
            if ok["dom"].sum() >= 0.8 * g["dom"].sum() and ok["dom"].sum() > 0:
                a[chave] = round(float(ok[f"s_{chave}"].sum() / ok["dom"].sum()), 4)
    areas.append(a)

setores = [{"lon": r.lon, "lat": r.lat, "pop": int(r["pop"]), "area": r.area_id, "zona": r.zona}
           for _, r in st.iterrows() if r["pop"] > 0]

# ---------------------------------------------------------------- pontos
escolas, alertas_escolas = carregar_escolas(BRUTOS / "escolas_inep_timon.csv")

from shapely.geometry import Point
from ubs import carregar as carregar_ubs, sem_acento

bairros_geo = st[st["NM_BAIRRO"].notna()].to_crs(4326).dissolve(by="NM_BAIRRO").reset_index()[["NM_BAIRRO", "geometry"]]


def bairro_do_ponto(lon, lat):
    h = bairros_geo[bairros_geo.contains(Point(lon, lat))]
    return h["NM_BAIRRO"].iloc[0] if len(h) else None


esc_df = pd.read_csv(BRUTOS / "escolas_inep_timon.csv")
for c in ("Latitude", "Longitude"):
    esc_df[c] = pd.to_numeric(esc_df[c].astype(str).str.strip(), errors="coerce")
esc_rurais = [(sem_acento(r["Endereço"]), r["Longitude"], r["Latitude"], escola_nome(r["Escola"]))
              for _, r in esc_df.dropna(subset=["Latitude"]).iterrows() if r["Localização"] == "Rural"]
ubs, alertas_ubs = carregar_ubs(BRUTOS / "cnes", esc_rurais, bairro_do_ponto)
for u in ubs:
    u["fora"] = bool(u["obs"] and u["obs"].startswith("fora"))
TEM_UBS = any(u["tipo"] == "UBS" for u in ubs)
ubs_conta = [u for u in ubs if not u["fora"]]

m.calcular(areas, setores, ubs_conta, escolas)
if not TEM_UBS:
    for a in areas:
        a["cob"], a["pop_cob"], a["status"] = None, 0, "sem"

# ---------------------------------------------------------------- resumo
# enquadramento inicial: a mancha urbana densa (bairros com 1.000 moradores/km² ou mais)
urb = [a for a in areas if a["zona"] == "urbana" and a["id"] != "BURITI-SEDE" and a["dens"] >= 1000]


def limites(lista):
    xs, ys = [], []
    for a in lista:
        geom = a["geometry"]
        polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
        for p in polys:
            for x, y in p[0]:
                xs.append(x); ys.append(y)
    return [round(min(xs), 5), round(min(ys), 5), round(max(xs), 5), round(max(ys), 5)]


def media_san(chave):
    if not TEM_SAN:
        return None
    ok = st[st[f"s_{chave}"].notna()]
    return round(float(ok[f"s_{chave}"].sum() / ok["dom"].sum()), 4)


pendentes = [n for n, ok in (("UBS (CNES)", TEM_UBS), ("saneamento (IBGE parte 2)", TEM_SAN)) if not ok]
m.gravar(RAIZ / "public" / "dados", areas, setores, ubs, escolas, {
    "fixture": False,
    "pendentes": pendentes,
    "municipio": "Timon (MA)",
    "pop_total": int(st["pop"].sum()),
    "vista_inicial": limites(urb),
    "faixas_rotulos": FAIXAS,
    "cidade": {"agua": media_san("agua"), "esgoto": media_san("esgoto"), "lixo": media_san("lixo"),
               "ideb_ai": None, "ideb_af": None},
    "qualidade": {"escolas": alertas_escolas, "ubs": alertas_ubs},
    "fontes": [
        {"nome": "IBGE, Censo 2022: malha de setores censitários com atributos",
         "url": "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/malha_com_atributos/",
         "nota": "população e domicílios por setor"},
        {"nome": "IBGE, Censo 2022: agregados por setores, demografia",
         "url": "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Setor_csv/",
         "nota": "moradores por faixa de idade"},
        {"nome": "IBGE, Censo 2022: agregados por setores, características dos domicílios (parte 2)",
         "url": "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Setor_csv/",
         "nota": "água, esgoto e lixo por setor"},
        {"nome": "INEP, Catálogo de Escolas",
         "url": "https://www.gov.br/inep/pt-br/acesso-a-informacao/dados-abertos/inep-data/catalogo-de-escolas",
         "nota": "escolas de Timon com localização"},
    ] + ([{"nome": "Ministério da Saúde, CNES (API de dados abertos)", "url": "https://apidadosabertos.saude.gov.br/",
           "nota": "UBS e CAPS com localização"}] if ubs else []),
})

print("UBS na conta:", sum(u["tipo"] == "UBS" for u in ubs_conta), "| fora:", [u["nome"] for u in ubs if u["fora"]])
for a in alertas_ubs:
    print("  alerta:", a["unidade"], "-", a["problema"][:90])
print("cidade:", {k: media_san(k) for k in SAN} if TEM_SAN else "-")
print(f"{len(areas)} áreas | {len(setores)} setores | pop {st['pop'].sum():,} | escolas {len(escolas)} | UBS {len(ubs)} | saneamento {TEM_SAN}")
for a in sorted(areas, key=lambda a: -a["pop"])[:6]:
    print(f"  {a['nome']:<40} pop {a['pop']:>6}  dens {a['dens']:>6}  faixas {a['faixas_cobertura']:.0%}")
print("pendentes:", pendentes)
