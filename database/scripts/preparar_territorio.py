#!/usr/bin/env python3
"""Materializa el insumo territorial a partir de los artefactos versionados de SIGAT."""
import argparse
import csv
from datetime import datetime
import gzip
import hashlib
import io
import json
from pathlib import Path
import subprocess

DATABASE = Path(__file__).resolve().parents[1]
ROOT = DATABASE.parent
COMMIT = "1494058d4eb9296fb5189c53af89892b668a9efb"


def git_read(repo, path):
    return subprocess.check_output(["git", "-C", repo, "show", f"{COMMIT}:{path}"])


def capture_date(raw):
    date = raw.split(" ")[0]
    if raw.startswith("Taken on"):
        date = datetime.strptime(raw.replace("\xa0", " ")[len("Taken on "):], "%d %B %Y").date().isoformat()
    return date


def build_snapshot(repo):
    directory = "frontend/src/data/territory"
    paths = {
        "limites": "frontend/public/territory/ohiggins-comunas.geojson",
        "dpa_original": f"{directory}/sources/comunas-sma.json",
        "municipalidades": f"{directory}/municipalities.json",
        "sedes_original": f"{directory}/sources/municipios-subdere.zip",
        "distritos": "frontend/src/data/sanFernandoDistritos.geojson",
        "censo": "frontend/src/data/sanFernandoTerritorio.json",
        "metadatos": f"{directory}/metadata.json",
    }
    raw = {key: git_read(repo, path) for key, path in paths.items()}
    metadata = json.loads(raw["metadatos"])
    def fingerprint(key):
        return hashlib.sha256(raw[key]).hexdigest()
    assert fingerprint("dpa_original") == metadata["sources"]["boundaries"]["sha256"]
    assert fingerprint("sedes_original") == metadata["sources"]["buildings"]["sha256"]
    assert metadata["regionId"] == "06"

    revision = COMMIT[:7]
    check = metadata["checkedAt"]
    census = json.loads(raw["censo"])
    census_urls = {item["id"]: item["url"] for item in census["fuentes"]}
    sources = {}

    def source(key, kind, title, publisher, url, item, checked=check, published=None):
        sources[key] = {
            "conjunto": key, "revision": revision, "clase": kind, "titulo": title,
            "publicador": publisher, "url": url, "publicada_el": published, "obtenida_el": checked,
            "referencia_archivo": f"{COMMIT}:{paths[item]}", "sha256": fingerprint(item),
        }
        return key

    source("dpa-ohiggins", "oficial", "Límites comunales DPA 2023", "SMA / Grupo de Trabajo DPA",
           metadata["sources"]["boundaries"]["url"], "dpa_original")
    source("sedes-subdere", "oficial", "Municipios (edificios consistoriales)", "SUBDERE",
           metadata["sources"]["buildings"]["url"], "sedes_original",
           published=metadata["sources"]["buildings"]["publishedAt"])
    source("distritos-ohiggins", "oficial", "Capa distrital del Censo 2017", "INE", census_urls["capa"],
           "distritos", checked=census["fechaConsulta"])
    source("nombres-censo-2017", "oficial", "División Política Administrativa y Censal de O’Higgins",
           "INE", census_urls["nombres"], "censo", checked=census["fechaConsulta"])

    municipalities = json.loads(raw["municipalidades"])
    files = json.loads(raw["limites"])["features"]
    assert len(files) == len(municipalities) == 33
    dpa_names = {f["attributes"]["CUT_COM"]: f["attributes"]["COMUNA"]
                 for f in json.loads(raw["dpa_original"])["features"]}
    assert len(dpa_names) == 33
    assert {f["properties"]["codigo"]: f["properties"]["nombre"] for f in files} == dpa_names
    assert {m["id"]: m["nombre"] for m in municipalities} == dpa_names
    for municipality in municipalities:
        cut = municipality["id"]
        for field in ("direccion", "telefono", "correo", "sitioWeb"):
            entry = municipality[field]
            if entry is None:
                continue
            url = entry["fuente"]
            key = "contactos-" + hashlib.sha256(url.encode()).hexdigest()[:16]
            publisher = "SINIM" if "sinim.gov.cl" in url else "Consejo para la Transparencia"
            entry["fuente_id"] = source(key, "institucional", "Contacto municipal", publisher, url, "municipalidades")
        photo = municipality["fotografia"]
        if photo:
            photo["fuente_id"] = source("foto-" + cut, "licenciada", "Fotografía de la sede municipal",
                                        "Wikimedia Commons", photo["source"], "municipalidades")
            photo["fecha_captura"] = capture_date(photo["date"])

    districts = json.loads(raw["distritos"])["features"]
    for feature in districts:
        p = feature["properties"]
        assert str(p["COMUNA"]).zfill(5) == census["codigoComuna"]
        p["nombre"] = census["nombresDistritos"][str(p["COD_DISTRI"])]
        p["anio"] = census["anioCensal"]

    return {
        "fuentes": list(sources.values()), "municipalidades": municipalities,
        "limites": files, "distritos": districts,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=ROOT)
    snapshot = build_snapshot(parser.parse_args().repo)
    csv_data = io.StringIO(newline="")
    writer = csv.writer(csv_data, lineterminator="\n")
    for key, data in snapshot.items():
        writer.writerow((key, json.dumps(data, ensure_ascii=False, separators=(",", ":"))))
    destination = DATABASE / "datos" / "territorio.csv.gz"
    with destination.open("wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0) as compressed:
        compressed.write(csv_data.getvalue().encode())
    print(hashlib.sha256(destination.read_bytes()).hexdigest(), "datos/territorio.csv.gz")


if __name__ == "__main__":
    main()
