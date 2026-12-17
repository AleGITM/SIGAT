#!/usr/bin/env python3
"""Pruebas de integración SQL en una base aislada recién migrada."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

DATABASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DATABASE / "scripts"))
from migrar import build_script, load_migrations

ADMIN = "10000000-0000-0000-0000-000000000001"
FUNCIONARIO = "10000000-0000-0000-0000-000000000002"
CONSULTOR = "10000000-0000-0000-0000-000000000003"
CORRELACION = "10000000-0000-0000-0000-000000000009"
POLIGONO = {
    "type": "Polygon",
    "coordinates": [
        [[-71.2,-34.6],[-71,-34.6],[-71,-34.4],[-71.2,-34.4],[-71.2,-34.6]],
        [[-71.15,-34.55],[-71.05,-34.55],[-71.05,-34.45],[-71.15,-34.45],[-71.15,-34.55]],
    ],
}


def quote(value):
    if value is None:
        return "NULL"
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    return str(value)


def literal_list(*values):
    return ",".join(map(quote, values))


class Suite:
    def __init__(self, db):
        self.db = db
        self.psql = ["psql", "-X", "-w", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-d", db]

    def execute(self, sql, *, role="sigat_app", expected=None, appname="sigat-verificacion"):
        prefix = f"SET ROLE {role};\n" if role else ""
        result = subprocess.run(self.psql, input=prefix + sql, env=dict(os.environ, PGAPPNAME=appname),
                                text=True, capture_output=True, timeout=20, cwd=DATABASE)
        if expected:
            assert result.returncode and f" {expected}:" in result.stderr, result.stderr
        elif result.returncode:
            raise AssertionError(result.stderr)
        return result.stdout.strip()

    def session(self, user, email):
        row = self.execute(f"""
        SELECT row_to_json(s) FROM sigat_api.identidad_login('{email}') a
        CROSS JOIN LATERAL sigat_api.crear_sesion(a.id,a."revisionCredencial",3600) s;
        """, role="sigat_auth")
        session = json.loads(row)
        assert session["exp"] - session["iat"] == 3600
        assert self.execute(f"SELECT id FROM sigat_api.sesion_vigente('{session['jti']}','{user}');") == user
        return session["jti"]

    def save(self, jti, *, kind="recursos", record_id=None, version=None, name="Fixture",
             cut="06301", area=1, slug="infra-equipamiento", amount=10, zone=1, year=2027,
             dates=None, legacy=False):
        if dates is None and record_id is None and not legacy:
            field = "fechaAsignacion" if kind == "recursos" else "fechaPresupuestaria"
            dates = {field: f"{year}-01-01"}
        return (
            "SELECT sigat_api.guardar_inversion("
            + literal_list(jti, kind, record_id, version, name, None, cut, area, slug)
            + f",{year}::smallint,"
            + literal_list("Alta", amount, zone if kind == "recursos" else None,
                           "En ejecución" if kind == "proyectos" else None, CORRELACION)
            + (f",{quote(json.dumps(dates))}::jsonb" if dates is not None else "")
            + ");"
        )

    def check_migration_history(self):
        expected = {version: (name, digest) for version, name, digest, _ in load_migrations()}
        # El migrador aplica por versión. El reloj puede registrar el mismo instante.
        applied = json.loads(self.execute("""
        SELECT coalesce(json_agg(json_build_array(version,archivo,sha256)
            ORDER BY aplicada_en,version), '[]'::json)
        FROM sigat_migraciones.historial;
        """, role=None))
        assert len(applied) == len(expected), (
            f"Cantidad de migraciones: se esperaban {len(expected)} y hay {len(applied)} aplicadas"
        )
        versions = [version for version, _, _ in applied]
        applied_versions = set(versions)
        assert len(versions) == len(applied_versions), "El historial contiene versiones duplicadas"
        missing = sorted(expected.keys() - applied_versions)
        unknown = sorted(applied_versions - expected.keys())
        assert not missing and not unknown, f"Migraciones faltantes: {missing}; desconocidas: {unknown}"

        for version, name, digest in applied:
            expected_name, expected_digest = expected[version]
            assert name == expected_name, f"{version}: se esperaba el archivo {expected_name!r}, figura {name!r}"
            assert digest == expected_digest, f"{version}: la huella SHA-256 aplicada difiere del archivo"

        assert versions == list(expected), f"Orden de aplicación incorrecto: {', '.join(versions)}"

    def check_foundation(self):
        self.check_migration_history()
        sql = """
        SELECT jsonb_build_object(
            'comunas', (SELECT count(*) FROM sigat.comunas),
            'provincias', (SELECT array_agg(q.n ORDER BY q.provincia_cut)
                           FROM (SELECT provincia_cut,count(*) n FROM sigat.comunas GROUP BY provincia_cut) q),
            'limites', (SELECT count(*) FROM sigat.limites_comunales WHERE ST_IsValid(geom) AND ST_SRID(geom)=4326),
            'distritos', (SELECT count(*) FROM sigat.distritos_censales WHERE anio_censal=2017 AND ST_IsValid(geom) AND ST_SRID(geom)=4326),
            'distritos_2024', (SELECT count(*) FROM sigat.distritos_censales WHERE anio_censal=2024
                AND ST_IsValid(geom) AND ST_SRID(geom)=4326 AND poblacion IS NULL AND viviendas IS NULL),
            'comunas_2024', (SELECT count(DISTINCT comuna_cut) FROM sigat.distritos_censales WHERE anio_censal=2024),
            'sedes', (SELECT count(*) FROM sigat.edificios_municipales WHERE geom IS NOT NULL),
            'fotos', (SELECT count(*) FROM sigat.fotos_municipales),
            'areas', (SELECT array_agg(id ORDER BY orden) FROM sigat.areas),
            'subareas', (SELECT count(*) FROM sigat.subareas),
            'tablas', (SELECT array_agg(tablename ORDER BY tablename COLLATE "C") FROM pg_tables WHERE schemaname='sigat'),
            'operativas', (SELECT count(*) FROM sigat.usuarios) + (SELECT count(*) FROM sigat.zonas_referencia)
                + (SELECT count(*) FROM sigat.recursos) + (SELECT count(*) FROM sigat.proyectos)
        );
        """
        assert json.loads(self.execute(sql, role=None)) == {
            "comunas": 33, "provincias": [17,6,10], "limites": 33, "distritos": 13, "distritos_2024": 217, "comunas_2024": 33, "sedes": 30,
            "fotos": 10, "areas": [3,4,5,2,6,1,7,8], "subareas": 50, "tablas": [
                "altas_inversion", "areas", "cancelaciones", "comunas", "contactos_municipales",
                "distritos_censales", "edificios_municipales", "envios_solicitud", "eventos_auditoria",
                "fotos_municipales", "fuentes", "limites_comunales", "municipalidades", "poligonos_personalizados",
                "provincias", "proyecto_recursos", "proyectos", "recursos", "regiones", "roles", "sesiones",
                "solicitudes_cuenta", "solicitudes_inversion", "subareas", "usuarios", "zonas_referencia",
            ],
            "operativas": 0,
        }
        count = self.execute("""
        SELECT count(*) FROM sigat_api.municipalidades
        WHERE "regionId"='06' AND direccion ->> 'fuente' IS NOT NULL AND "sitioWeb" IS NOT NULL;
        """)
        assert count == "33"
        assert self.execute("SELECT geometry ->> 'type' FROM sigat_api.distritos_censales WHERE codigo='630107';") == "MultiPolygon"
        assert self.execute("""
        SELECT "anioCensal",tipo,poblacion IS NULL,viviendas IS NULL
        FROM sigat_api.distritos_censales_ediciones WHERE codigo='630103' ORDER BY "anioCensal";
        """).splitlines() == ["2017|RURAL|f|f", "2024|MIXTO|t|t"]
        privileges = """
        SELECT has_database_privilege(current_user,current_database(),'CONNECT'),
               has_database_privilege(current_user,current_database(),'TEMP'),
               has_database_privilege(current_user,current_database(),'CREATE'),
               has_schema_privilege(current_user,'sigat','USAGE'),
               has_schema_privilege(current_user,'sigat_api','CREATE'),
               has_schema_privilege(current_user,'public','USAGE'),
               pg_has_role(current_user,'sigat_owner','SET'),
               pg_has_role('sigat_migrator','sigat_owner','SET');
        """
        assert self.execute(privileges) == "t|f|f|f|f|f|f|t"
        self.execute("SELECT password_hash FROM sigat.usuarios;", expected="42501")
        self.execute("SELECT * FROM sigat_api.usuarios;", expected="42501")
        identity = self.execute("""
        SELECT string_agg(id || ':' || icono || ':' || color, ',' ORDER BY orden)
        FROM sigat_api.areas WHERE length(descripcion) > 60;
        """)
        assert identity == (
            "3:HeartPulse:#29B6D8,4:GraduationCap:#E05B57,5:ShieldCheck:#315A87,2:Trees:#3B9965,"
            "6:Trophy:#E68B35,1:Construction:#8973BA,7:HandHeart:#C077A5,8:Leaf:#0D9488"
        )
        self.execute("UPDATE sigat_api.areas SET nombre='Prohibida';", expected="42501")
        self.execute("SELECT * FROM sigat.eventos_auditoria;", expected="42501")
        self.execute("CREATE TEMP TABLE prohibida (id int);", expected="42501")
        self.execute("SELECT * FROM sigat_migraciones.historial;", expected="42501")
        self.execute("SELECT sigat_api.resumen();", role="sigat_migrator", expected="42501")
        self.execute("SELECT * FROM sigat_api.identidad_login('nadie@fixtures.invalid');", expected="42501")
        self.execute(f"SELECT * FROM sigat_api.crear_sesion('{ADMIN}','{CORRELACION}',3600);", expected="42501")
        self.execute("SELECT * FROM sigat_api.areas;", role="sigat_auth", expected="42501")
        self.execute("SELECT * FROM sigat.usuarios;", role="sigat_auth", expected="42501")
        self.execute("SELECT * FROM sigat_api.resumen();", role="sigat_auth", expected="42501")
        assert self.execute("SELECT to_regprocedure('sigat_api.crear_sesion(uuid,text,integer)') IS NULL;",
                            role=None) == "t"
        print("OK catálogos, geometrías oficiales, historial y privilegios")

    def load_fixtures(self):
        subprocess.run(self.psql + ["-f", str(DATABASE / "fixtures" / "pruebas.sql")], check=True)
        return (
            self.session(ADMIN, "admin@fixtures.invalid"),
            self.session(FUNCIONARIO, "funcionario@fixtures.invalid"),
            self.session(CONSULTOR, "consultor@fixtures.invalid"),
        )

    def check_writes(self, admin, funcionario, consultor):
        self.execute(self.save(consultor), expected="42501")
        self.execute(self.save(funcionario, cut="06101"), expected="42501")
        self.execute(self.save(admin, cut="06101", zone=2), expected="23514")
        self.execute(self.save(admin, cut="06999"), expected="23503")
        self.execute(self.save(admin, slug=None), expected="23503")
        self.execute(self.save(admin, slug="salud-atencion"), expected="23503")
        self.execute(self.save(admin, amount="5.5"), expected="22023")
        self.execute(self.save(admin, amount=9007199254740992), expected="22023")
        self.execute(self.save(admin, zone=999), expected="23503")
        self.execute("UPDATE sigat.zonas_referencia SET comuna_cut='06101' WHERE id=2;", role=None, expected="23514")
        self.execute("DELETE FROM sigat.comunas WHERE cut='06301';", role=None, expected="23001")
        self.execute(f"SELECT * FROM sigat_api.listar_usuarios('{funcionario}');", expected="42501")
        assert self.execute(f"SELECT count(*) FROM sigat_api.listar_usuarios('{admin}');") == "3"
        resource = json.loads(self.execute(self.save(funcionario, name="Recurso comunal", zone=2)))
        assert resource["version"] == 1 and resource["categoria_id"] == 1
        rid = resource["id"]
        self.execute(self.save(admin, record_id=rid, cut="06101", zone=2, version=1), expected="23514")
        self.execute(self.save(admin, record_id=rid, zone=2), expected="SG428")
        self.execute(f"SELECT sigat_api.cambiar_catalogo('{admin}',1,'infra-equipamiento',false);")
        self.execute(self.save(funcionario), expected="23514")
        saved = json.loads(self.execute(self.save(funcionario, record_id=rid, version=1, zone=2)))
        assert saved["version"] == 2
        self.execute(self.save(funcionario, record_id=rid, version=1, zone=2), expected="SG412")
        self.execute(f"SELECT sigat_api.cambiar_catalogo('{admin}',1,'infra-equipamiento',true);")
        self.execute(f"SELECT sigat_api.cambiar_catalogo('{admin}',1,NULL,false);")
        self.execute(self.save(funcionario), expected="23514")
        assert json.loads(self.execute(self.save(funcionario, record_id=rid, version=2, zone=2)))["version"] == 3
        self.execute(f"SELECT sigat_api.cambiar_catalogo('{admin}',1,NULL,true);")
        project = json.loads(self.execute(self.save(funcionario, kind="proyectos", name="Proyecto comunal")))
        assert project["estado"] == "En ejecución" and project["version"] == 1
        self.execute(self.save(funcionario, kind="proyectos", record_id=project["id"], version=1, cut="06101"), expected="42501")
        print("OK integridad, alcance municipal, estados, zonas y versión de recurso/proyecto")
        return rid

    def check_integrity_corrections(self, rid):
        approve = f"""
            INSERT INTO sigat.cancelaciones(recurso_id,solicitante_id,justificacion,estado,
                                          revisor_id,resolucion,solicitada_en,revisada_en)
            VALUES ({rid},'{FUNCIONARIO}','Prueba directa','Aprobada','{ADMIN}','Prueba directa',
                    statement_timestamp(),statement_timestamp());
        """
        cancel = f"UPDATE sigat.recursos SET estado='Cancelado' WHERE id={rid};"
        self.execute(f"BEGIN; {approve} COMMIT;", role=None, expected="23514")
        self.execute(f"BEGIN; {cancel} COMMIT;", role=None, expected="23514")
        self.execute(f"BEGIN; {approve} {cancel} SET CONSTRAINTS ALL IMMEDIATE; ROLLBACK;", role=None)

        wrong = """
            INSERT INTO sigat.zonas_referencia(tipo,nombre,comuna_cut,geom,fuente_id)
            SELECT 'geografica','Zona inválida','06301',l.geom,l.fuente_id FROM sigat.limites_comunales l
            WHERE l.comuna_cut='06101';
        """
        self.execute(f"BEGIN; {wrong} COMMIT;", role=None, expected="23514")
        crossing = """
            INSERT INTO sigat.zonas_referencia(tipo,nombre,comuna_cut,geom,fuente_id)
            SELECT 'geografica','Zona cruzada','06301',ST_Multi(ST_Union(l.geom,o.geom)),l.fuente_id
            FROM sigat.limites_comunales l CROSS JOIN sigat.limites_comunales o
            WHERE l.comuna_cut='06301' AND o.comuna_cut='06101';
        """
        self.execute(f"BEGIN; {crossing} COMMIT;", role=None, expected="23514")
        self.execute("""
            BEGIN;
            UPDATE sigat.fuentes SET vigente=false WHERE conjunto='dpa-ohiggins' AND vigente;
            COMMIT;
        """, role=None, expected="23514")
        self.execute("""
            BEGIN;
            UPDATE sigat.edificios_municipales SET geom_historica=NULL,direccion_historica=NULL
            WHERE estado='pendiente';
            SELECT sigat.comprobar_referencias_historicas(ARRAY['06106','06115','06305']);
            ROLLBACK;
        """, role=None, expected="23514")
        print("OK integridad administrativa, cobertura oficial y referencias históricas nulas")

    def wait_for_sleep(self, holder, appname):
        deadline = time.monotonic() + 7
        while not holder.done():
            result = self.execute(
                f"SELECT EXISTS (SELECT FROM pg_stat_activity WHERE datname=current_database() AND application_name='{appname}' "
                "AND wait_event='PgSleep');", role=None,
            )
            if result == "t":
                return
            assert time.monotonic() < deadline, "La primera conexión no alcanzó la espera"
            time.sleep(0.02)
        raise AssertionError("La primera conexión terminó antes de la espera")

    def check_nonblocking_reads(self, admin, funcionario):
        query = f"SELECT count(*) FROM sigat_api.listar_usuarios('{admin}');"
        queue = f"SELECT count(*) FROM sigat_api.listar_cancelaciones('{funcionario}');"
        assert self.execute(f"BEGIN READ ONLY; {query} {queue} ROLLBACK;") == "3\n0"
        appname = "sigat-verificacion-listado"
        with ThreadPoolExecutor(max_workers=1) as pool:
            holder = pool.submit(self.execute, f"BEGIN; {query} SELECT pg_sleep(2); ROLLBACK;", appname=appname)
            self.wait_for_sleep(holder, appname)
            self.execute(f"""
                BEGIN;
                SET LOCAL lock_timeout='350ms';
                SELECT sigat_api.revocar_sesion('{admin}','{ADMIN}');
                ROLLBACK;
            """)
            holder.result()
        print("OK listados en lectura y logout concurrente sin bloqueo")

    def race(self, first, second, expected):
        appname = "sigat-verificacion-carrera-primera"
        with ThreadPoolExecutor(max_workers=2) as pool:
            winner = pool.submit(self.execute, f"BEGIN;\n{first}\nSELECT pg_sleep(2);\nCOMMIT;", appname=appname)
            self.wait_for_sleep(winner, appname)
            contender = pool.submit(self.execute, second, expected=expected, appname="sigat-verificacion-carrera-segunda")
            while not contender.done() and not winner.done():
                if self.execute(
                    "SELECT EXISTS (SELECT FROM pg_stat_activity "
                    "WHERE datname=current_database() AND application_name='sigat-verificacion-carrera-segunda' "
                    "AND wait_event_type='Lock');", role=None,
                ) == "t":
                    break
                time.sleep(0.02)
            else:
                raise AssertionError("La segunda conexión no esperó el bloqueo esperado")
            first_output = winner.result()
            contender.result()
            return first_output

    def check_cancel_and_races(self, admin, funcionario, rid):
        self.race(self.save(funcionario, record_id=rid, version=3, zone=2, name="Actualización ganadora"),
                  self.save(admin, record_id=rid, version=3, zone=2, name="Actualización obsoleta"), "SG412")
        assert self.execute(f"SELECT nombre || '|' || version FROM sigat_api.recursos WHERE id={rid};") == "Actualización ganadora|4"
        request = f"SELECT sigat_api.solicitar_cancelacion('{funcionario}',{rid},'Solicitud de prueba','{CORRELACION}');"
        sid = int(self.race(request, request, "SG409").splitlines()[0])
        self.execute(self.save(funcionario, record_id=rid, version=4, zone=2), expected="SG409")
        self.execute(f"SELECT sigat_api.resolver_cancelacion('{funcionario}',{sid},true,'No autorizado');", expected="42501")
        self.execute(f"SELECT sigat_api.listar_cancelaciones('{funcionario}','06101');", expected="42501")
        assert self.execute(f"SELECT count(*) FROM sigat_api.listar_cancelaciones('{funcionario}');") == "1"
        reject = f"SELECT sigat_api.resolver_cancelacion('{admin}',{sid},false,'Rechazo fixture');"
        approve = f"SELECT sigat_api.resolver_cancelacion('{admin}',{sid},true,'Aprobación fixture');"
        assert self.race(reject, approve, "SG409").splitlines()[0] == "Rechazada"
        sid = int(self.execute(request))
        self.execute(f"SELECT sigat_api.resolver_cancelacion('{admin}',{sid},true,'Aprobado','{CORRELACION}');")
        assert self.execute(f"SELECT estado || '|' || version FROM sigat_api.recursos WHERE id={rid};") == "Cancelado|5"
        self.execute(request, expected="SG409")
        assert self.execute(f"""
        SELECT count(*) FROM sigat.eventos_auditoria
        WHERE correlacion_id='{CORRELACION}' AND actor_rol='administrador' AND accion='cambio'
        AND (despues ->> 'estado' IN ('Cancelado','Aprobada'));
        """, role=None) == "2"
        self.execute(f"BEGIN; DELETE FROM sigat.cancelaciones WHERE id={sid}; COMMIT;",
                     role=None, expected="23514")
        self.execute("BEGIN; TRUNCATE sigat.cancelaciones; ROLLBACK;", role=None, expected="0A000")
        self.execute("BEGIN; TRUNCATE sigat.cancelaciones, sigat.solicitudes_inversion, sigat.envios_solicitud; ROLLBACK;",
                     role=None, expected="23514")
        print("OK carreras de tres tipos, cancelación atómica, historial y auditoría")

    def check_administrative_snapshot(self, rid):
        approve = f"""
            INSERT INTO sigat.cancelaciones(recurso_id,solicitante_id,justificacion,estado,
                                          revisor_id,resolucion,solicitada_en,revisada_en)
            VALUES ({rid},'{FUNCIONARIO}','Prueba de snapshot','Aprobada','{ADMIN}','Prueba de snapshot',
                    statement_timestamp(),statement_timestamp());
        """
        appname = "sigat-verificacion-snapshot"
        with ThreadPoolExecutor(max_workers=1) as pool:
            holder = pool.submit(
                self.execute, f"""
                    BEGIN ISOLATION LEVEL REPEATABLE READ;
                    SELECT estado FROM sigat.recursos WHERE id={rid};
                    SELECT pg_sleep(2);
                    {approve}
                    COMMIT;
                """, role=None, expected="40001", appname=appname,
            )
            self.wait_for_sleep(holder, appname)
            self.execute(f"""
                BEGIN;
                DELETE FROM sigat.cancelaciones WHERE recurso_id={rid} AND estado='Aprobada';
                UPDATE sigat.recursos SET estado='Activo' WHERE id={rid};
                COMMIT;
            """, role=None)
            assert holder.result().splitlines()[0] == "Cancelado"
        assert self.execute(f"SELECT estado FROM sigat_api.recursos WHERE id={rid};") == "Activo"
        self.execute(f"BEGIN; {approve} UPDATE sigat.recursos SET estado='Cancelado' WHERE id={rid}; COMMIT;",
                     role=None)
        print("OK detección de snapshot administrativo obsoleto (40001)")

    def check_reports(self, admin, consultor):
        ids = [json.loads(self.execute(self.save(admin, name=name, amount=amount)))["id"]
               for name, amount in [
                   ("Borde exterior",9007199254740991), ("Interior",9007199254740991),
                   ("Borde de hueco",100), ("Interior de hueco",100), ("Punto pendiente",100),
               ]]
        for record, (x, y, verified) in zip(ids, [
            (-71.2,-34.5,True), (-71.18,-34.5,True), (-71.15,-34.5,True), (-71.1,-34.5,True), (-71.18,-34.5,False)
        ]):
            date = "clock_timestamp()" if verified else "NULL"
            self.execute(f"""
                UPDATE sigat.recursos SET ubicacion_geom=ST_SetSRID(ST_MakePoint({x},{y}),4326),
                   ubicacion_fuente_id=(SELECT id FROM sigat.fuentes WHERE conjunto='fixture'),
                   ubicacion_verificada_en={date} WHERE id={record};
            """, role=None)
        assert json.loads(self.execute(f"SELECT ubicacion FROM sigat_api.recursos WHERE id={ids[0]};"))["verificada"] is True
        rows = self.execute(f"""
            SELECT count(*) || '|' || min(recursos) || '|' || min(monto) || '|' || min(proyectos)
            FROM sigat_api.resumen(NULL,NULL,NULL,NULL,'area',{quote(json.dumps(POLIGONO))}::jsonb);
        """)
        assert rows == "1|2|18014398509481982|0", rows
        # V031 con el rol de aplicación. La unión y dos superficies coincidentes
        # conservan una sola fila por punto, sin el hueco, su borde ni el no verificado.
        membership = self.execute(f"""
            SELECT id,indices FROM sigat_api.pertenencia_espacial(
                {quote(json.dumps([POLIGONO, POLIGONO]))}::jsonb,true,ARRAY{ids},ARRAY[]::bigint[])
            WHERE tipo='recursos' ORDER BY id;
        """)
        assert membership.splitlines() == [f"{rid}|{{0,1,2}}" for rid in ids[:2]], membership
        print("OK V031 pertenencia, límites, huecos y superposición")
        # El punto pendiente de la prueba de superposición sigue siendo privado.
        pending = ids[-1]
        self.execute(f"SELECT sigat_api.ubicacion_propuesta('{consultor}','recursos',{pending});",
                     expected="42501")
        self.execute(f"SELECT sigat_api.verificar_ubicacion('{consultor}','recursos',{pending},2,NULL);",
                     expected="42501")
        # Usar el interior oficial de la comuna. El polígono de la prueba anterior
        # no necesariamente está en la comuna declarada. No conservar cambios.
        result = self.execute(f"""
            BEGIN;
            UPDATE sigat.recursos r SET ubicacion_geom=ST_PointOnSurface(c.geom)
              FROM sigat.comunas_geoespaciales c WHERE c.cut=r.comuna_cut AND r.id={pending};
            SET LOCAL ROLE sigat_app;
            SELECT ubicacion IS NULL FROM sigat_api.recursos WHERE id={pending};
            SELECT sigat_api.verificar_ubicacion('{admin}','recursos',{pending},
                (sigat_api.ubicacion_propuesta('{admin}','recursos',{pending})->>'version')::bigint,
                'https://geoportal.cl/');
            SELECT ubicacion->>'verificada' FROM sigat_api.recursos WHERE id={pending};
            SELECT count(*) FROM sigat_api.pertenencia_espacial(
                '[{{"comuna":"06301"}}]'::jsonb,false,ARRAY[{pending}]::bigint[],ARRAY[]::bigint[]);
            ROLLBACK;
        """, role=None)
        assert result.split() == ["t", "true", "1"], result
        print("OK V033 privacidad, verificación administrativa e inclusión espacial")
        self.execute("""
            SELECT * FROM sigat_api.resumen(NULL,NULL,NULL,NULL,'area',
            '{"type":"Polygon","coordinates":[[[-71.2,-34.6],[-71,-34.4],[-71.2,-34.4],[-71,-34.6],[-71.2,-34.6]]]}');
        """, expected="22023")
        self.execute("""
            SELECT * FROM sigat_api.resumen(NULL,NULL,NULL,NULL,'area',
            '{"type":"Polygon","coordinates":[[[0,0],[1,0],[0,1],[0,0]]]}');
        """, expected="22023")
        report = json.loads(self.execute(f"SELECT sigat_api.reporte_anual('{consultor}',2027,2026);"))
        assert report["current"]["monto"] == "18014398509482282"
        assert report["current"]["recursos"] == 5 and report["current"]["presupuesto"] == "10"
        assert report["previous"]["monto"] == "0" and report["variation"] is None
        assert self.execute("SELECT * FROM sigat_api.resumen(NULL,NULL,NULL,1,'zona');").endswith("|0|0")
        self.execute(self.save(admin, record_id=ids[0], version=2, cut="06101"), expected="23514")
        assert self.execute(f"SELECT version FROM sigat_api.recursos WHERE id={ids[0]};") == "2"
        assert json.loads(self.execute(f"SELECT ubicacion FROM sigat_api.recursos WHERE id={ids[0]};"))["verificada"] is True
        self.execute((DATABASE / "tests" / "regresion_v017.sql").read_text(encoding="utf-8"), role=None)
        print("OK PostGIS, límites, equivalencia espacial, ubicaciones y agregados CLP exactos")

    def check_financial_dates(self, admin, funcionario):
        for kind, field in (("recursos", "fechaAsignacion"), ("proyectos", "fechaPresupuestaria")):
            self.execute(self.save(funcionario, kind=kind, dates={}), expected="23514")
            item = json.loads(self.execute(self.save(funcionario, kind=kind)))
            assert item[field] == "2027-01-01"
            rid = item["id"]

            def propose(value, expected=None):
                changes = quote(json.dumps({field: value}))
                return self.execute(f"""SELECT sigat_api.crear_solicitud_inversion(
                    '{funcionario}','{kind}',{rid},'modificacion',1,'Cambiar fecha',{changes},NULL,NULL);""",
                    expected=expected)

            propose(None, expected="23514")
            propose("2028-01-01", expected="23514")
            request = int(propose("2027-12-31"))
            self.execute(f"SELECT sigat_api.resolver_solicitud_inversion('{admin}',{request},true,'Fecha revisada');")
            assert self.execute(f'SELECT "{field}" FROM sigat_api.{kind} WHERE id={rid};') == "2027-12-31"
        print("OK V030 fechas financieras en altas, solicitudes y aprobaciones")

    def check_project_dates(self, admin, funcionario):
        def with_dates(start, end):
            return self.save(funcionario, kind="proyectos", name="Proyecto con fechas", dates={
                "fechaInicio": start, "fechaTermino": end, "fechaPresupuestaria": "2027-02-01",
            })
        self.execute(with_dates("2026-09-01", "2026-08-31"), expected="23514")
        project = json.loads(self.execute(with_dates("2026-08-01", "2026-12-31")))
        self.execute(f"""SELECT sigat_api.crear_solicitud_inversion(
            '{funcionario}','proyectos',{project['id']},'modificacion',{project['version']},'Fechas inconsistentes',
            '{{"fechaTermino":"2026-07-01"}}'::jsonb);""", expected="23514")
        new_version = json.loads(self.execute(self.save(admin, kind="proyectos", record_id=project["id"],
            version=project["version"], name="Proyecto con fechas conservadas")))
        assert new_version["fechaInicio"] == "2026-08-01" and new_version["fechaTermino"] == "2026-12-31"
        print("OK fechas opcionales, orden cronológico y compatibilidad del contrato anterior")

    def check_idempotent_create(self, funcionario):
        key = "40000000-0000-4000-8000-000000000001"
        def create(operation, amount=250):
            return f"""SELECT sigat_api.alta_inversion(
                '{funcionario}','{operation}','recursos','Alta sintética','',
                '06301',1,'infra-equipamiento',2027::smallint,'Media',{amount},1,NULL,'{{"fechaAsignacion":"2027-01-01"}}'::jsonb);"""
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = [pool.submit(self.execute, create(key)) for _ in range(2)]
            first, second = [json.loads(result.result()) for result in results]
        assert first == second
        self.execute(create(key, 251), expected="SG410")
        different = json.loads(self.execute(create("40000000-0000-4000-8000-000000000002")))
        assert first["id"] != different["id"]
        self.execute("SELECT * FROM sigat.altas_inversion;", expected="42501")
        print("OK alta idempotente, concurrencia y claves de operaciones independientes")

    def check_review(self, admin, funcionario, consultor):
        item = json.loads(self.execute(self.save(admin, name="Recurso para revisión")))
        rid = item["id"]
        def create(actor, kind):
            return f"""SELECT sigat_api.crear_solicitud_inversion('{actor}','recursos',{rid},'{kind}',
                1,'Antecedente reservado',NULL,'Corrección sugerida',NULL);"""
        review_id = int(self.execute(create(consultor, "revision")))
        self.execute(create(consultor, "modificacion"), expected="42501")
        self.execute(f"SELECT sigat_api.resolver_solicitud_inversion('{consultor}',{review_id},true,'Sin permiso');",
                     expected="42501")
        row = json.loads(self.execute(f"""SELECT data FROM sigat_api.leer_solicitudes_inversion('{funcionario}') data
            WHERE (data->>'id')::bigint={review_id};"""))
        assert row["restringida"] and row["solicitante"] is None and row["justificacion"] is None
        # Una revisión pendiente no bloquea una modificación ordinaria autorizada.
        updated = json.loads(self.execute(self.save(admin, record_id=rid, version=1, name="Actualizado tras el reporte")))
        self.execute(f"SELECT sigat_api.resolver_solicitud_inversion('{admin}',{review_id},true,'Validada');")
        assert self.execute(f"SELECT version FROM sigat_api.recursos WHERE id={rid};") == str(updated["version"])
        row = json.loads(self.execute(f"""SELECT data FROM sigat_api.leer_solicitudes_inversion('{consultor}') data
            WHERE (data->>'id')::bigint={review_id};"""))
        assert row["estado"] == "Aprobada" and row["aplicado"] is None and row["propia"]
        self.execute(f"SELECT sigat_api.marcar_solicitud_leida('{consultor}',{review_id});")
        outside = json.loads(self.execute(self.save(admin, cut="06101", name="Recurso para traslado")))
        moved_id = int(self.execute(f"""SELECT sigat_api.crear_solicitud_inversion('{admin}','recursos',{outside['id']},
            'modificacion',1,'Traslado de prueba','{{"comunaId":"06301"}}'::jsonb);"""))
        scoped = f"""SELECT data FROM sigat_api.leer_solicitudes_inversion('{funcionario}') data
            WHERE (data->>'id')::bigint={moved_id};"""
        assert self.execute(scoped) == ""
        self.execute(f"SELECT sigat_api.resolver_solicitud_inversion('{admin}',{moved_id},true,'Traslado validado');")
        destination = json.loads(self.execute(scoped))
        assert destination["restringida"] and destination["aplicado"]["comunaId"] == "06301"
        print("OK revisión consultora, proyección comunal e historial para la comuna de destino")

    def check_idempotent_requests(self, admin, funcionario, consultor):
        item = json.loads(self.execute(self.save(admin, name="Recurso para reintentos de solicitudes")))
        key = "a79fe969-a830-4485-80b0-02ad58ebbaa8"
        def send(actor, reason):
            return f"""SELECT sigat_api.enviar_solicitud_inversion('{actor}','{key}','recursos',{item['id']},
                'revision',1,'{reason}',NULL,NULL,NULL);"""
        request = int(self.execute(send(consultor, "Primera revisión")))
        self.execute(f"SELECT sigat_api.resolver_solicitud_inversion('{admin}',{request},true,'Aceptada');")
        assert int(self.execute(send(consultor, "Primera revisión"))) == request
        self.execute(send(consultor, "Otro contenido"), expected="SG410")
        assert int(self.execute(send(funcionario, "Primera revisión"))) != request
        self.execute("SELECT * FROM sigat.envios_solicitud;", expected="42501")
        print("OK reenvíos de solicitudes, confirmación tras resolución, conflicto y separación por actor")

    def check_sessions(self, consultor):
        other = self.session(CONSULTOR, "consultor@fixtures.invalid")
        assert self.execute(f"SELECT count(*) FROM sigat_api.sesion_vigente('{consultor}','{ADMIN}');") == "0"
        self.execute(f"SELECT sigat_api.revocar_sesion('{consultor}','{CONSULTOR}');")
        self.execute(f"SELECT sigat_api.revocar_sesion('{consultor}','{CONSULTOR}');")
        assert self.execute(f"SELECT count(*) FROM sigat_api.sesion_vigente('{consultor}','{CONSULTOR}');") == "0"
        assert self.execute(f"SELECT count(*) FROM sigat_api.sesion_vigente('{other}','{CONSULTOR}');") == "1"
        self.execute(f"SELECT sigat_api.reporte_anual('{consultor}',2027,2026);", expected="28000")
        self.execute(f"UPDATE sigat.usuarios SET estado='Inactiva' WHERE id='{CONSULTOR}';", role=None)
        assert self.execute(f"SELECT count(*) FROM sigat_api.sesion_vigente('{other}','{CONSULTOR}');") == "0"
        assert self.execute(f"SELECT count(*) FROM sigat.sesiones WHERE id='{other}' AND revocada_en IS NOT NULL;", role=None) == "1"
        assert self.execute("""
            SELECT count(*) FROM sigat.eventos_auditoria WHERE entidad='usuarios'
            AND (antes ?| ARRAY['password_hash','revision_credencial'] OR despues ?| ARRAY['password_hash','revision_credencial']);
        """, role=None) == "0"
        self.execute(f"UPDATE sigat.usuarios SET estado='Activa' WHERE id='{CONSULTOR}';", role=None)
        revision = self.execute("""
            SELECT "revisionCredencial" FROM sigat_api.identidad_login('consultor@fixtures.invalid');
        """, role="sigat_auth")
        self.execute(
            f"UPDATE sigat.usuarios SET password_hash='$2b$12$' || repeat('b',53) WHERE id='{CONSULTOR}';",
            role=None,
        )
        self.execute(f"SELECT * FROM sigat_api.crear_sesion('{CONSULTOR}','{revision}',3600);",
                     role="sigat_auth", expected="28000")
        self.session(CONSULTOR, "consultor@fixtures.invalid")
        print("OK jti, revocación, revisión de credencial y exclusión de datos secretos de auditoría")


def check_upgrade_v019(suite):
    assert suite.execute("SELECT to_regnamespace('sigat') IS NULL;", role=None) == "t", (
        "La prueba de actualización requiere una base inicializada con bootstrap y sin migraciones"
    )
    migrations = load_migrations()
    suite.execute(build_script(migrations[:18]), role=None)
    admin, funcionario, _ = suite.load_fixtures()
    record = json.loads(suite.execute(suite.save(funcionario, name="Recurso anterior a V019", zone=2, legacy=True)))
    rid = record["id"]

    def propose(version, name):
        fields = quote(json.dumps({"nombre": name}))
        return int(suite.execute(f"""SELECT sigat_api.crear_solicitud_inversion(
            '{funcionario}','recursos',{rid},'modificacion',{version},'Conservar zona histórica',{fields},NULL,NULL);"""))

    def approve(request):
        suite.execute(f"SELECT sigat_api.resolver_solicitud_inversion('{admin}',{request},true,'Comprobada');")

    approved = propose(record["version"], "Nombre anterior actualizado")
    approve(approved)
    pending = propose(record["version"] + 1, "Cambio pendiente en V018")
    snapshot = f"""
        SELECT jsonb_build_object('recurso',(SELECT to_jsonb(r) FROM sigat_api.recursos r WHERE id={rid}),
            'solicitudes',(SELECT jsonb_agg(s ORDER BY s->>'id') FROM sigat_api.leer_solicitudes_inversion('{admin}') s))
    """
    previous = json.loads(suite.execute(snapshot))
    assert previous["recurso"]["zona_id"] == 2
    assert previous["solicitudes"][0]["aplicado"]["zona_id"] == 2
    suite.execute(build_script(migrations), role=None)
    suite.check_migration_history()
    # V030 amplía la vista pública sin inventar una fecha para el histórico.
    previous["recurso"]["fechaAsignacion"] = None
    assert json.loads(suite.execute(snapshot)) == previous
    approve(pending)
    current = json.loads(suite.execute(snapshot))
    assert current["recurso"]["zona_id"] == 2
    assert current["solicitudes"][1]["aplicado"]["zona_id"] == 2
    suite.execute("DELETE FROM sigat.zonas_referencia WHERE id=2;", role=None, expected="23001")
    print("OK transición V018 → V019, zona histórica, solicitud pendiente, historial y FK conservados")


def check_upgrade_v028(suite):
    assert suite.execute("SELECT to_regnamespace('sigat') IS NULL;", role=None) == "t"
    migrations = load_migrations()
    suite.execute(build_script(migrations[:27]), role=None)
    admin, staff, _ = suite.load_fixtures()

    def propose(kind, rid, version, changes, expected=None):
        return suite.execute(f"""SELECT sigat_api.crear_solicitud_inversion(
            '{staff}','{kind}',{rid},'modificacion',{version},'Prueba de año',
            {quote(json.dumps(changes))},NULL,NULL);""", expected=expected)

    def resolve(request, approve=True, expected=None):
        suite.execute(f"SELECT sigat_api.resolver_solicitud_inversion('{admin}',{request},{approve},'Revisión de año');",
                      expected=expected)

    pending = {}
    for kind in ("recursos", "proyectos"):
        old = json.loads(suite.execute(suite.save(staff, kind=kind, legacy=True, year=2025)))
        pending[kind] = old["id"], propose(kind, old["id"], old["version"], {"anio": 2026})

        suite.execute(suite.save(staff, kind=kind, year=2026, legacy=True))
    suite.execute(build_script(migrations[:28]), role=None)
    for kind, (rid, request) in pending.items():
        read = f"SELECT anio,version FROM sigat_api.{kind} WHERE id={rid};"
        assert suite.execute(read) == "2025|1"
        resolve(request, expected="23514")
        resolve(request, False)
        propose(kind, rid, 1, {"anio": 2026}, expected="23514")
        resolve(propose(kind, rid, 1, {"nombre": "Histórico editado", "anio": 2025}))
        assert suite.execute(read) == "2025|2"
        resolve(propose(kind, rid, 2, {"anio": 2027}))
        assert suite.execute(read) == "2027|3"
        for year in (2026, 2101):
            suite.execute(suite.save(staff, kind=kind, legacy=True, year=year), expected="23514")
        for year in (2027, 2028, 2100):
            assert json.loads(suite.execute(suite.save(staff, kind=kind, legacy=True, year=year)))["anio"] == year
    print("V028 OK: altas, propuestas, aprobaciones, rechazos e históricos de recursos y proyectos")
    suite.execute(build_script(migrations), role=None)
    suite.check_migration_history()
    for kind, field in (("recursos", "fechaAsignacion"), ("proyectos", "fechaPresupuestaria")):
        assert suite.execute(f'SELECT count(*) FROM sigat_api.{kind} WHERE anio=2026 AND "{field}" IS NULL;') == "1"
    suite.execute((DATABASE / "tests" / "regresion_v029.sql").read_text(encoding="utf-8"), role=None)
    print("OK V029 edición de históricos sin fecha de 2026")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base")
    parser.add_argument("--actualizacion-v019", action="store_true", help="ensaya V018 → V019 sobre una base sin migraciones")
    parser.add_argument("--actualizacion-v028", action="store_true", help="ensaya V027 → V028 en una base vacía")
    args = parser.parse_args()
    base = args.base
    if not re.fullmatch(r"sigat_pruebas_[a-z0-9_]+", base):
        parser.error("la suite requiere una base de pruebas aislada")
    suite = Suite(base)
    if args.actualizacion_v028:
        check_upgrade_v028(suite)
        return
    if args.actualizacion_v019:
        check_upgrade_v019(suite)
        return
    suite.check_foundation()
    admin, funcionario, consultor = suite.load_fixtures()
    resource = suite.check_writes(admin, funcionario, consultor)
    suite.check_integrity_corrections(resource)
    suite.check_nonblocking_reads(admin, funcionario)
    suite.check_cancel_and_races(admin, funcionario, resource)
    suite.check_administrative_snapshot(resource)
    suite.check_reports(admin, consultor)
    suite.execute((DATABASE / "tests" / "regresion_v018.sql").read_text(encoding="utf-8"), role=None)
    suite.execute((DATABASE / "tests" / "regresion_v018_modificaciones.sql").read_text(encoding="utf-8"), role=None)
    print("OK registro, cambios efectivos, retiro, límites y conservación de la vinculación geográfica")
    for version in ("v029", "v032"):
        suite.execute((DATABASE / "tests" / f"regresion_{version}.sql").read_text(encoding="utf-8"), role=None)
        print(f"OK regresión {version.upper()}")
    suite.check_financial_dates(admin, funcionario)
    suite.check_project_dates(admin, funcionario)
    suite.check_idempotent_create(funcionario)
    suite.check_review(admin, funcionario, consultor)
    suite.check_idempotent_requests(admin, funcionario, consultor)
    suite.check_sessions(consultor)
    with_zone = json.loads(suite.execute(suite.save(admin, name="Con zona para agrupar", zone=2, amount=17, year=2098)))
    without_zone = json.loads(suite.execute(suite.save(admin, name="Sin zona para agrupar", zone=None, amount=19, year=2098)))
    assert with_zone["zona_id"] == 2 and without_zone["zona_id"] is None
    assert suite.execute("SELECT * FROM sigat_api.resumen(NULL,NULL,2098,NULL,'zona');").splitlines() == [
        "2|1|17|0|0", "sin-zona|1|19|0|0",
    ]
    assert suite.execute("SELECT * FROM sigat_api.resumen(NULL,NULL,2098,0,'zona');") == "sin-zona|1|19|0|0"
    assert suite.execute("SELECT * FROM sigat_api.resumen(NULL,NULL,2098,NULL,'anual');") == "2098|2|36|0|0"
    print("OK agrupación y filtros SQL con zona y sin zona, con totales conservados")


if __name__ == "__main__":
    main()
