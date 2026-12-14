"""
ETL - Acidentes nas rodovias federais ao longo do ano, com feriados (2017-2025)

Fontes:
  - Polícia Rodoviária Federal (PRF), Dados Abertos: acidentes agrupados por ocorrência
    https://www.gov.br/prf/pt-br/acesso-a-informacao/dados-abertos/dados-abertos-da-prf
  - IBGE, API de malhas: contorno dos estados (para o mapa)
    https://servicodados.ibge.gov.br/api/docs/malhas

Etapas:
  1. Extração       baixa um .zip por ano (Google Drive da PRF) e a malha dos estados
  2. Limpeza        datas, números com vírgula, textos, tipos de acidente
  3. Transformação  calendário de feriados nacionais (fixos e móveis) e "feriadões"
  4. Carga          docs/data/dados.json e docs/data/uf.geojson, lidos pelo dashboard

Uso:
    python scripts/etl.py
"""

from __future__ import annotations

import io
import json
import urllib.request
import zipfile
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"
OUT_DIR = ROOT / "docs" / "data"

ANOS = range(2017, 2026)  # 2017 a 2025: anos completos, mesmo layout de colunas
INICIO = date(ANOS[0], 1, 1)

# IDs dos arquivos "Agrupados por ocorrência" no Google Drive da PRF
DRIVE_IDS = {
    2017: "1HPLWt5f_l4RIX3tKjI4tUXyZOev52W0N",
    2018: "1cM4IgGMIiR-u4gBIH5IEe3DcvBvUzedi",
    2019: "1pN3fn2wY34GH6cY-gKfbxRJJBFE0lb_l",
    2020: "1esu6IiH5TVTxFoedv6DBGDd01Gvi8785",
    2021: "12xH8LX9aN2gObR766YN3cMcuycwyCJDz",
    2022: "1PRQjuV5gOn_nn6UNvaJyVURDIfbSAK4-",
    2023: "1-WO3SfNrwwZ5_l7fRTiwBKRw7mi1-HUq",
    2024: "14lB0vqMFkaZj8HZ44b0njYgxs9nAN8KO",
    2025: "1-G3MdmHBt6CprDwcW99xxC4BZ2DU5ryR",
}
DRIVE_URL = "https://drive.usercontent.google.com/download?id={}&export=download&confirm=t"
MALHA_URL = (
    "https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR"
    "?formato=application/vnd.geo%2Bjson&qualidade=minima&intrarregiao=UF"
)
COD_IBGE_UF = {
    "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO",
    "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL",
    "28": "SE", "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP", "41": "PR",
    "42": "SC", "43": "RS", "50": "MS", "51": "MT", "52": "GO", "53": "DF",
}
CLASSIFICACOES = ["Com Vítimas Fatais", "Com Vítimas Feridas", "Sem Vítimas"]


# ---------------------------------------------------------------- 1. Extração
def baixar(url: str, destino: Path) -> None:
    if not destino.exists():
        destino.parent.mkdir(parents=True, exist_ok=True)
        print(f"Baixando {destino.name} ...")
        urllib.request.urlretrieve(url, destino)


def extrair() -> pd.DataFrame:
    partes = []
    for ano in ANOS:
        arquivo = RAW_DIR / f"datatran{ano}.zip"
        baixar(DRIVE_URL.format(DRIVE_IDS[ano]), arquivo)
        with zipfile.ZipFile(arquivo) as z:
            csv = z.read(z.namelist()[0])
        # Os CSVs da PRF vêm em Latin-1, separados por ';' e com vírgula decimal
        partes.append(pd.read_csv(io.BytesIO(csv), sep=";", encoding="latin1",
                                  decimal=",", low_memory=False))
    return pd.concat(partes, ignore_index=True)


# ----------------------------------------------------------------- 2. Limpeza
def limpar(df: pd.DataFrame) -> pd.DataFrame:
    df = df.drop_duplicates(subset="id").copy()
    df["data"] = pd.to_datetime(df["data_inversa"], format="%Y-%m-%d", errors="coerce")
    df = df.dropna(subset=["data"])
    df = df[df["data"].dt.year.isin(ANOS)]
    df["uf"] = df["uf"].str.strip().str.upper()
    for col in ["mortos", "feridos_graves", "feridos_leves", "pessoas", "veiculos"]:
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0).astype(int)
    df["classificacao_acidente"] = df["classificacao_acidente"].str.strip()
    df["tipo_acidente"] = df["tipo_acidente"].str.strip()
    return df


# ------------------------------------------------------- 3. Feriados nacionais
def pascoa(ano: int) -> date:
    """Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher)."""
    a, b, c = ano % 19, ano // 100, ano % 100
    d, e = b // 4, b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    mes = (h + l - 7 * m + 114) // 31
    dia = (h + l - 7 * m + 114) % 31 + 1
    return date(ano, mes, dia)


def feriados_do_ano(ano: int) -> list[tuple[str, list[date]]]:
    p = pascoa(ano)
    lista = [
        ("Confraternização Universal", [date(ano, 1, 1)]),
        ("Carnaval", [p - timedelta(days=48), p - timedelta(days=47)]),
        ("Sexta-feira Santa", [p - timedelta(days=2)]),
        ("Tiradentes", [date(ano, 4, 21)]),
        ("Dia do Trabalho", [date(ano, 5, 1)]),
        ("Corpus Christi", [p + timedelta(days=60)]),
        ("Independência", [date(ano, 9, 7)]),
        ("Nossa Senhora Aparecida", [date(ano, 10, 12)]),
        ("Finados", [date(ano, 11, 2)]),
        ("Proclamação da República", [date(ano, 11, 15)]),
        ("Natal", [date(ano, 12, 25)]),
    ]
    if ano >= 2024:  # Lei 14.759/2023 tornou o 20 de novembro feriado nacional
        lista.insert(10, ("Consciência Negra", [date(ano, 11, 20)]))
    return lista


def janela_do_feriado(dias: list[date]) -> list[date]:
    """Feriadão: o feriado, a 'ponte' (seg. antes de terça, sex. depois de quinta)
    e o fim de semana encostado."""
    janela = set(dias)
    for d in dias:
        if d.weekday() == 1:          # terça -> segunda vira ponte
            janela.add(d - timedelta(days=1))
        if d.weekday() == 3:          # quinta -> sexta vira ponte
            janela.add(d + timedelta(days=1))
    mudou = True
    while mudou:
        mudou = False
        for d in list(janela):
            for viz in (d - timedelta(days=1), d + timedelta(days=1)):
                if viz not in janela and viz.weekday() >= 5:
                    janela.add(viz)
                    mudou = True
    return sorted(janela)


def calendario_feriados() -> list[dict]:
    ocupados: set[date] = set()
    saida = []
    for ano in ANOS:
        for nome, dias in feriados_do_ano(ano):
            janela = [d for d in janela_do_feriado(dias)
                      if d not in ocupados and d.year in ANOS]
            if not janela:
                continue
            ocupados.update(janela)
            saida.append({
                "nome": nome,
                "ano": ano,
                "data": dias[-1].isoformat(),
                "dias": [(d - INICIO).days for d in janela],
            })
    return saida


# -------------------------------------------------------------------- 4. Carga
def montar_json(df: pd.DataFrame) -> dict:
    ufs = sorted(df["uf"].unique())
    df["dia"] = (df["data"] - pd.Timestamp(INICIO)).dt.days
    df["ui"] = df["uf"].map({u: i for i, u in enumerate(ufs)})
    df["fatal"] = (df["mortos"] > 0).astype(int)

    diario = (
        df.groupby(["dia", "ui"])
        .agg(acidentes=("id", "size"), mortos=("mortos", "sum"),
             feridos_graves=("feridos_graves", "sum"), feridos_leves=("feridos_leves", "sum"),
             fatais=("fatal", "sum"))
        .reset_index()
    )
    df["ano"] = df["data"].dt.year
    tipos = df["tipo_acidente"].value_counts().index.tolist()
    df["ti"] = df["tipo_acidente"].map({t: i for i, t in enumerate(tipos)})
    por_tipo = (df.groupby(["ano", "ui", "ti"])
                .agg(acidentes=("id", "size"), mortos=("mortos", "sum"),
                     feridos_graves=("feridos_graves", "sum")).reset_index())

    df["ci"] = df["classificacao_acidente"].map({c: i for i, c in enumerate(CLASSIFICACOES)})
    por_classe = (df.dropna(subset=["ci"]).groupby(["ano", "ui", "ci"]).size()
                  .reset_index(name="n"))

    return {
        "meta": {
            "fonte": "Polícia Rodoviária Federal - Dados Abertos (acidentes por ocorrência)",
            "url": "https://www.gov.br/prf/pt-br/acesso-a-informacao/dados-abertos/dados-abertos-da-prf",
            "inicio": INICIO.isoformat(),
            "anos": list(ANOS),
            "registros": int(len(df)),
            "gerado_em": date.today().isoformat(),
        },
        "ufs": ufs,
        "colunas_dia": ["dia", "uf", "acidentes", "mortos", "feridos_graves", "feridos_leves", "fatais"],
        "dias": diario.astype(int).values.tolist(),
        "tipos": tipos,
        "por_tipo": por_tipo.astype(int).values.tolist(),
        "classificacoes": CLASSIFICACOES,
        "por_classe": por_classe.astype(int).values.tolist(),
        "feriados": calendario_feriados(),
    }


def salvar_malha() -> None:
    destino = ROOT / "data" / "uf.geojson"
    baixar(MALHA_URL, destino)
    geo = json.loads(destino.read_text(encoding="utf-8"))
    for f in geo["features"]:
        f["properties"] = {"uf": COD_IBGE_UF[f["properties"]["codarea"]]}
    (OUT_DIR / "uf.geojson").write_text(json.dumps(geo, separators=(",", ":")), encoding="utf-8")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    df = limpar(extrair())
    print(f"Acidentes {ANOS[0]}-{ANOS[-1]}: {len(df):,} · mortos: {df['mortos'].sum():,}")
    dados = montar_json(df)
    destino = OUT_DIR / "dados.json"
    destino.write_text(json.dumps(dados, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Gerado {destino.relative_to(ROOT)} ({destino.stat().st_size / 1024:,.0f} KB)")
    salvar_malha()
    print("Gerado docs/data/uf.geojson")


if __name__ == "__main__":
    main()
