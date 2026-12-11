"""Lê o Catálogo de Escolas do INEP (Timon) e aponta problemas de cadastro."""
import re
from pathlib import Path

import pandas as pd

SIGLAS = {"EMEF", "EMEI", "IFMA", "IEMA", "CE", "UE", "CAEE", "APAE", "MA", "II", "I", "V", "DR", "DRA", "PROF"}
MINUSC = {"de", "da", "do", "das", "dos", "e"}


def nome_bonito(n: str) -> str:
    out = []
    for i, w in enumerate(re.split(r"(\s+|-)", n.strip())):
        lw = w.lower()
        if w.upper() in SIGLAS and w.isupper():
            out.append({"DR": "Dr.", "DRA": "Dra.", "PROF": "Prof."}.get(w.upper(), w.upper()))
        elif lw in MINUSC and i > 0:
            out.append(lw)
        else:
            out.append(w.capitalize())
    return "".join(out)


def carregar(caminho: Path):
    d = pd.read_csv(caminho, dtype={"Código INEP": str})
    for c in ("Latitude", "Longitude"):
        d[c] = pd.to_numeric(d[c].astype(str).str.strip(), errors="coerce")
    alertas = []
    paralisadas = d[d["Restrição de Atendimento"] == "ESCOLA PARALISADA"]
    for _, r in paralisadas.iterrows():
        alertas.append({"inep": r["Código INEP"], "escola": nome_bonito(r["Escola"]), "problema": "Escola paralisada"})
    ativas = d[d["Restrição de Atendimento"] != "ESCOLA PARALISADA"]
    for _, r in ativas[ativas["Latitude"].isna()].iterrows():
        alertas.append({"inep": r["Código INEP"], "escola": nome_bonito(r["Escola"]), "problema": "Sem coordenadas no catálogo"})
    ok = ativas.dropna(subset=["Latitude", "Longitude"])
    escolas = [{
        "id": r["Código INEP"], "nome": nome_bonito(r["Escola"]),
        "rede": r["Dependência Administrativa"], "zona": r["Localização"].lower(),
        "etapas": r["Etapas e Modalidade de Ensino Oferecidas"] if isinstance(r["Etapas e Modalidade de Ensino Oferecidas"], str) else "",
        "lat": round(float(r["Latitude"]), 6), "lon": round(float(r["Longitude"]), 6),
        "ideb_ai": None, "ideb_af": None,
    } for _, r in ok.iterrows()]
    return escolas, alertas


if __name__ == "__main__":
    esc, al = carregar(Path(__file__).resolve().parents[1] / "dados_brutos" / "escolas_inep_timon.csv")
    print(len(esc), "escolas com coordenadas;", len(al), "alertas")
    for a in al:
        print(" -", a["escola"], "|", a["problema"])
    print("exemplos de nome:", [e["nome"] for e in esc[:6]])
