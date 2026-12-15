#!/usr/bin/env python3
"""Aplica migraciones SQL con psql, bloqueo por base y comprobación de integridad."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import subprocess

DATABASE = Path(__file__).resolve().parents[1]
MIGRATIONS = DATABASE / "migrations"
ARTIFACT = DATABASE / "datos" / "territorio.csv.gz"
TERRITORY_SHA256 = "d2c09aa77b09ea4b53b75e18ce8bb0ead11cb99456b897b15644ca0088590a40"
ARTIFACTS = {
    "V006": (ARTIFACT, TERRITORY_SHA256),
    "V020": (DATABASE / "datos" / "distritos-2024-ohiggins.csv.gz",
             "d4a60df5dfd66f8a0d8bc8f0046381cf34dda85ec85f9ce68588a82e66698f3d"),
}


def load_migrations():
    versions = []
    for path in sorted(MIGRATIONS.glob("*.sql")):
        match = re.fullmatch(r"(V[0-9]{3})__[a-z0-9_]+\.sql", path.name)
        if not match or any(version == match[1] for version, _, _, _ in versions):
            raise SystemExit(f"Versión de migración inválida o duplicada: {path.name}")
        contents = path.read_bytes()
        digest = hashlib.sha256(contents)
        if match[1] in ARTIFACTS:
            artifact, expected_hash = ARTIFACTS[match[1]]
            data_hash = hashlib.sha256(artifact.read_bytes()).hexdigest()
            if data_hash != expected_hash:
                raise SystemExit(f"{artifact.name} no coincide con el SHA-256 aprobado")
            digest.update(data_hash.encode("ascii"))
        versions.append((match[1], path.name, digest.hexdigest(), contents.decode("utf-8")))
    if not versions:
        raise SystemExit("No se encontraron migraciones")
    if [item[0] for item in versions] != [f"V{i:03}" for i in range(1, len(versions) + 1)]:
        raise SystemExit("Las versiones de las migraciones deben ser consecutivas")
    return versions


def build_script(migrations):
    expected = ",\n".join(f"('{version}','{name}','{digest}')" for version, name, digest, _ in migrations)
    script = [r"""
\set ON_ERROR_STOP on
SET ROLE sigat_owner;
SET search_path = pg_catalog, public, pg_temp;
SELECT pg_advisory_lock(hashtextextended('sigat/migraciones', 0)) AS bloqueo \gset

CREATE SCHEMA IF NOT EXISTS sigat_migraciones;
REVOKE ALL ON SCHEMA sigat_migraciones FROM PUBLIC;
CREATE TABLE IF NOT EXISTS sigat_migraciones.historial (
    version text PRIMARY KEY,
    archivo text NOT NULL,
    sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    aplicada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
    ejecutor name NOT NULL DEFAULT session_user
);
""", f"""
DO $preflight$
BEGIN
    IF EXISTS (
        SELECT FROM sigat_migraciones.historial h
        LEFT JOIN (VALUES {expected}) AS e(version,archivo,sha256) USING (version)
        WHERE (h.archivo,h.sha256) IS DISTINCT FROM (e.archivo,e.sha256)
    ) THEN
        RAISE EXCEPTION 'El historial contiene una migración desconocida o modificada';
    END IF;
    IF EXISTS (
        SELECT FROM (VALUES {expected}) AS e(version,archivo,sha256)
        WHERE e.version < (SELECT max(version) FROM sigat_migraciones.historial)
        AND NOT EXISTS (SELECT FROM sigat_migraciones.historial h WHERE h.version = e.version)
    ) THEN
        RAISE EXCEPTION 'El historial de migraciones tiene versiones intermedias faltantes';
    END IF;
END
$preflight$;
"""]
    for version, name, digest, contents in migrations:
        script.append(rf"""
SELECT EXISTS (SELECT FROM sigat_migraciones.historial WHERE version='{version}') AS aplicada \gset
\if :aplicada
\echo {version} ya aplicada
\else
\echo Aplicando {name}
BEGIN;
{contents.rstrip()}
INSERT INTO sigat_migraciones.historial (version,archivo,sha256) VALUES ('{version}','{name}','{digest}');
COMMIT;
\endif
""")
    return "\n".join(script)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", help="Nombre de la base PostgreSQL. La conexión usa los parámetros PG* de libpq.")
    args = parser.parse_args()
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", args.base):
        parser.error("indica un nombre de base, no una cadena de conexión")
    script = build_script(load_migrations())
    return subprocess.run(
        ["psql", "-X", "-w", "--dbname", args.base, "--file", "-"],
        # La entrada binaria evita la codificación y traducción de saltos de línea del sistema.
        cwd=DATABASE, input=script.encode("utf-8"), check=False,
        env={**os.environ, "PGCLIENTENCODING": "UTF8"},
    ).returncode


if __name__ == "__main__":
    raise SystemExit(main())
