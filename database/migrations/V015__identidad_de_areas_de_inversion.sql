ALTER TABLE sigat.areas
    ADD COLUMN icono text,
    ADD COLUMN descripcion text;

UPDATE sigat.areas AS area
SET nombre = identidad.nombre, color = identidad.color, icono = identidad.icono, descripcion = identidad.descripcion
FROM (VALUES
    (3, 'Salud', '#29B6D8', 'HeartPulse', 'Comprende los recursos y proyectos destinados a mejorar la atención sanitaria, la prevención de enfermedades y la infraestructura de salud municipal.'),
    (4, 'Educación', '#E05B57', 'GraduationCap', 'Contempla inversiones en infraestructura educativa, equipamiento, tecnología y programas de apoyo al aprendizaje.'),
    (5, 'Seguridad pública', '#315A87', 'ShieldCheck', 'Abarca iniciativas de prevención del delito, vigilancia, protección ciudadana y fortalecimiento de la seguridad municipal.'),
    (2, 'Áreas verdes y espacios públicos', '#3B9965', 'Trees', 'Comprende la construcción, recuperación y mantenimiento de plazas, parques, jardines y espacios públicos.'),
    (6, 'Deportes y recreación', '#E68B35', 'Trophy', 'Contempla infraestructura deportiva, equipamiento y actividades destinadas a fomentar el deporte, la actividad física y la recreación.'),
    (1, 'Infraestructura y obras públicas', '#8973BA', 'Construction', 'Abarca obras de construcción, mejoramiento y conservación de infraestructura urbana, rural y municipal.'),
    (7, 'Desarrollo social', '#C077A5', 'HandHeart', 'Comprende iniciativas orientadas al bienestar social, la inclusión, la participación comunitaria y el apoyo a grupos vulnerables.'),
    (8, 'Medioambiente y servicios municipales', '#0D9488', 'Leaf', 'Contempla la gestión de residuos, el reciclaje, la limpieza urbana, la protección ambiental y el saneamiento comunal.')
) AS identidad(id, nombre, color, icono, descripcion)
WHERE area.id = identidad.id;

ALTER TABLE sigat.areas
    ALTER COLUMN icono SET NOT NULL,
    ALTER COLUMN descripcion SET NOT NULL,
    ADD CONSTRAINT areas_principales CHECK (id BETWEEN 1 AND 8),
    ADD CONSTRAINT areas_icono_valido CHECK (icono IN ('HeartPulse','GraduationCap','ShieldCheck','Trees','Trophy','Construction','HandHeart','Leaf')),
    ADD CONSTRAINT areas_descripcion_no_vacia CHECK (btrim(descripcion) <> '');

DO $$
BEGIN
    IF (SELECT count(*) FROM sigat.areas) <> 8 THEN
        RAISE EXCEPTION 'Se requieren las ocho áreas principales para definir su identidad';
    END IF;
END
$$;

CREATE OR REPLACE VIEW sigat_api.areas AS
SELECT id, nombre, color, activa, orden, icono, descripcion FROM sigat.areas;
