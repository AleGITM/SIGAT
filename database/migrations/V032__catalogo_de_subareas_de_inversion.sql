-- No se cambian áreas, vínculos ni documentos históricos. Las cuatro
-- denominaciones sin equivalente en su área solo se retiran si no se usaron.
LOCK TABLE sigat.subareas, sigat.recursos, sigat.proyectos, sigat.solicitudes_inversion
    IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
    anterior text;
BEGIN
    FOREACH anterior IN ARRAY ARRAY['espacios-accesibilidad','infra-conectividad','social-apoyo','ambiente-servicios']
    LOOP
        IF EXISTS (SELECT FROM sigat.recursos WHERE subarea_slug=anterior)
          OR EXISTS (SELECT FROM sigat.proyectos WHERE subarea_slug=anterior)
          OR EXISTS (SELECT FROM sigat.solicitudes_inversion
                     WHERE anterior IN (original->>'subareaId', propuesta->>'subareaId', aplicado->>'subareaId'))
          OR EXISTS (SELECT FROM sigat.eventos_auditoria WHERE entidad <> 'subareas'
                     AND (antes::text LIKE '%"'||anterior||'"%' OR despues::text LIKE '%"'||anterior||'"%')) THEN
            RAISE EXCEPTION 'Subárea % en uso sin equivalencia inequívoca. Se requiere revisión antes de migrar.', anterior;
        END IF;
        DELETE FROM sigat.subareas WHERE slug=anterior;
    END LOOP;
END
$$;

-- Reservar las posiciones definitivas sin colisiones con el orden anterior.
ALTER TABLE sigat.subareas ADD CONSTRAINT subareas_slug_unico UNIQUE (slug);
UPDATE sigat.subareas SET orden=orden+100;
INSERT INTO sigat.subareas (area_id,slug,nombre,orden) VALUES
    (3,'salud-atencion','Atención primaria',1),
    (3,'salud-infraestructura','Infraestructura sanitaria',2),
    (3,'salud-equipamiento','Equipamiento e insumos médicos',3),
    (3,'salud-prevencion','Prevención y promoción de la salud',4),
    (3,'salud-mental','Salud mental',5),
    (3,'salud-rehabilitacion','Rehabilitación',6),
    (4,'educacion-infraestructura','Infraestructura educativa',1),
    (4,'educacion-materiales','Equipamiento y materiales educativos',2),
    (4,'educacion-tecnologia','Tecnología educativa',3),
    (4,'educacion-apoyo','Talleres y apoyo pedagógico',4),
    (4,'educacion-transporte','Transporte escolar',5),
    (4,'educacion-inicial','Educación inicial',6),
    (5,'seguridad-videovigilancia','Videovigilancia',1),
    (5,'seguridad-patrullaje','Patrullaje municipal',2),
    (5,'seguridad-equipamiento','Equipamiento de seguridad',3),
    (5,'seguridad-prevencion','Prevención del delito',4),
    (5,'seguridad-infraestructura','Infraestructura de seguridad',5),
    (5,'seguridad-emergencias','Emergencias y protección civil',6),
    (2,'espacios-plazas','Plazas y parques',1),
    (2,'espacios-jardineria','Jardinería y paisajismo',2),
    (2,'espacios-arbolado','Arbolado urbano',3),
    (2,'espacios-mobiliario','Mobiliario urbano',4),
    (2,'espacios-juegos','Juegos infantiles',5),
    (2,'espacios-riego','Sistemas de riego',6),
    (6,'deportes-recintos','Infraestructura deportiva',1),
    (6,'deportes-equipamiento','Equipamiento deportivo',2),
    (6,'deportes-talleres','Talleres y escuelas deportivas',3),
    (6,'deportes-competencias','Competencias y eventos deportivos',4),
    (6,'deportes-actividades','Actividades recreativas',5),
    (1,'infra-vialidad','Vialidad y pavimentación',1),
    (1,'infra-veredas','Veredas y accesibilidad',2),
    (1,'infra-alumbrado','Alumbrado público',3),
    (1,'infra-equipamiento','Infraestructura comunitaria',4),
    (1,'infra-edificios','Edificios municipales',5),
    (1,'infra-agua','Agua potable y alcantarillado',6),
    (1,'infra-drenaje','Drenaje de aguas lluvias',7),
    (7,'social-asistencia','Asistencia social',1),
    (7,'social-mayores','Personas mayores',2),
    (7,'social-infancia','Infancia y juventud',3),
    (7,'social-inclusion','Discapacidad e inclusión',4),
    (7,'social-organizaciones','Organizaciones comunitarias',5),
    (7,'social-cultura','Cultura y patrimonio',6),
    (7,'social-empleo','Empleo y emprendimiento',7),
    (8,'ambiente-residuos','Gestión de residuos',1),
    (8,'ambiente-reciclaje','Reciclaje',2),
    (8,'ambiente-limpieza','Limpieza y aseo público',3),
    (8,'ambiente-proteccion','Protección ambiental',4),
    (8,'ambiente-mascotas','Tenencia responsable de mascotas',5),
    (8,'ambiente-educacion','Educación ambiental',6),
    (8,'ambiente-energia','Eficiencia energética',7)
ON CONFLICT (area_id,slug) DO UPDATE SET nombre=excluded.nombre, orden=excluded.orden;

DO $$
BEGIN
    IF (SELECT count(*) FROM sigat.subareas) <> 50 OR EXISTS (SELECT FROM sigat.subareas WHERE orden>7) THEN
        RAISE EXCEPTION 'El catálogo previo contiene clasificaciones no previstas. Revisa sus equivalencias.';
    END IF;
END
$$;
