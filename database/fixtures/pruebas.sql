\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
    IF current_database() !~ '^sigat_pruebas_[a-z0-9_]+$' THEN
        RAISE EXCEPTION 'Los fixtures requieren una base aislada sigat_pruebas_*';
    END IF;
END
$$;
SET LOCAL ROLE sigat_owner;

INSERT INTO sigat.usuarios (id,nombre,email,password_hash,rol_codigo,comuna_cut) VALUES
    ('10000000-0000-0000-0000-000000000001','Administrador de pruebas','admin@fixtures.invalid',
     '$2b$12$' || repeat('a',53),'administrador',NULL),
    ('10000000-0000-0000-0000-000000000002','Funcionario de pruebas','funcionario@fixtures.invalid',
     '$2b$12$' || repeat('a',53),'funcionario','06301'),
    ('10000000-0000-0000-0000-000000000003','Consultor de pruebas','consultor@fixtures.invalid',
     '$2b$12$' || repeat('a',53),'consultor',NULL);

\if :{?sigat_sin_zonas}
\else
\set sigat_sin_zonas false
\endif
INSERT INTO sigat.fuentes (conjunto,revision,clase,titulo,publicador,url,obtenida_el) VALUES
    ('fixture','1','operativa','Fuente sintética de verificación','Pruebas SIGAT','https://fixtures.invalid/',now());
\if :sigat_sin_zonas
\else
ALTER TABLE sigat.zonas_referencia ALTER COLUMN id RESTART WITH 3;
INSERT INTO sigat.zonas_referencia (id,tipo,nombre) VALUES (1,'generica','Zona genérica de prueba');
INSERT INTO sigat.zonas_referencia (id,tipo,nombre,comuna_cut,geom,fuente_id)
SELECT 2,'geografica','Zona geográfica de prueba','06301',l.geom,f.id
FROM sigat.limites_comunales l CROSS JOIN sigat.fuentes f
WHERE l.comuna_cut='06301' AND f.conjunto='fixture';
\endif
COMMIT;
