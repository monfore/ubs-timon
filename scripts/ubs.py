"""Lê as UBS e os CAPS do CNES (API de dados abertos) e confere as coordenadas."""
import glob
import json
import math
import re
import unicodedata
from pathlib import Path

EXCLUIR = ("PRISIONAL", "PENITENCIARIA", "CONSULTORIO DE RUA", "EQUIPE MULTIPROFISSIONAL")
SIGLAS = {"UBS", "CAPS", "CAPSI", "AD", "II", "III", "DR"}


def sem_acento(s):
    return "".join(c for c in unicodedata.normalize("NFD", s or "") if unicodedata.category(c) != "Mn").upper()


def nome_bonito(n):
    out = []
    for i, w in enumerate(n.split()):
        if w in SIGLAS:
            out.append({"DR": "Dr.", "CAPSI": "CAPSi"}.get(w, w))
        elif w.lower() in {"de", "da", "do", "das", "dos", "e", "para"} and i > 0:
            out.append(w.lower())
        else:
            out.append(w.capitalize())
    return " ".join(out)


def dist_m(a, b):
    dy = (a[1] - b[1]) * 111320
    dx = (a[0] - b[0]) * 111320 * math.cos(math.radians(a[1]))
    return math.hypot(dx, dy)


def carregar(pasta: Path, escolas_brutas, dentro_da_cidade):
    """escolas_brutas: [(endereco_sem_acento, lon, lat, nome)]; dentro_da_cidade(lon, lat) -> nome do bairro ou None"""
    vistos, ubs, alertas = set(), [], []
    for arq in sorted(glob.glob(str(pasta / "*.json"))):
        for e in json.loads(Path(arq).read_text("utf-8")).get("estabelecimentos", []):
            cid = str(e["codigo_cnes"])
            if cid in vistos:
                continue
            vistos.add(cid)
            nome = e.get("nome_fantasia") or ""
            tipo = "CAPS" if int(e["codigo_tipo_unidade"]) == 70 else "UBS"
            if tipo == "UBS" and (any(x in nome for x in EXCLUIR) or e.get("codigo_motivo_desabilitacao_estabelecimento")
                                  or e.get("estabelecimento_faz_atendimento_ambulatorial_sus") != "SIM"):
                continue
            lon, lat = float(e["longitude_estabelecimento_decimo_grau"]), float(e["latitude_estabelecimento_decimo_grau"])
            item = {"id": cid, "nome": nome_bonito(nome), "tipo": tipo, "lon": lon, "lat": lat,
                    "bairro_cnes": (e.get("bairro_estabelecimento") or "").title(), "obs": None}
            end = sem_acento(e.get("endereco_estabelecimento"))
            rural = sem_acento(e.get("bairro_estabelecimento")) == "ZONA RURAL"
            if rural:
                local = re.sub(r"^(LOCALIDADE|POVOADO|BR \d+ POVOADO)\s+", "", end).strip()
                ref = [s for s in escolas_brutas if re.search(rf"\b{re.escape(local)}\b", s[0])] if local else []
                no_urbano = dentro_da_cidade(lon, lat)
                if ref:
                    d = min(dist_m((lon, lat), (s[1], s[2])) for s in ref)
                    if d > 3000:
                        s = min(ref, key=lambda s: dist_m((lon, lat), (s[1], s[2])))
                        alertas.append({"unidade": item["nome"], "problema":
                                        f"Coordenada do CNES fica a {d/1000:.0f} km do povoado {local.title()}. "
                                        f"Posição substituída pela da escola {s[3]}, no mesmo povoado."})
                        item.update(lon=s[1], lat=s[2], obs="posição aproximada (escola do mesmo povoado)")
                elif no_urbano:
                    alertas.append({"unidade": item["nome"], "problema":
                                    f"Endereço na zona rural ({local.title()}), mas a coordenada do CNES cai no bairro {no_urbano}. "
                                    "Sem referência para corrigir: a unidade ficou fora da conta."})
                    item["obs"] = "fora da conta: coordenada inconsistente"
            ubs.append(item)
    return ubs, alertas
