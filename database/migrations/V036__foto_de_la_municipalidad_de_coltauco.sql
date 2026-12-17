CREATE TEMP TABLE fotos_nuevas (comuna_cut text, pagina text, original text, ruta text, autor text, licencia text, url_licencia text, descripcion text, cambios text) ON COMMIT DROP;

INSERT INTO fotos_nuevas VALUES
    ('06104', 'https://commons.wikimedia.org/wiki/File:Edificio_Municipalidad_de_Coltauco.jpg', 'https://upload.wikimedia.org/wikipedia/commons/8/8f/Edificio_Municipalidad_de_Coltauco.jpg', '/inicio/coltauco.webp', 'Marco Antonio Correa Flores', 'CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0', 'Antigua carreta de madera en los jardines de la Municipalidad de Coltauco', 'Versión reducida; presentación circular mediante CSS en el marcador.');

INSERT INTO sigat.fuentes (conjunto, revision, clase, titulo, publicador, url, obtenida_el)
SELECT 'foto-' || comuna_cut, '2026-12-17', 'licenciada', 'Fotografía de la sede municipal', 'Wikimedia Commons', pagina, '2026-12-17 12:00:00+00'
FROM fotos_nuevas
ON CONFLICT (conjunto, revision) DO NOTHING;

INSERT INTO sigat.fotos_municipales (
    comuna_cut, fuente_id, url_original, ruta_publicada, autor, licencia, url_licencia,
    descripcion, fecha_captura, revisada_el, cambios
)
SELECT n.comuna_cut, f.id, n.original, n.ruta, n.autor, n.licencia, n.url_licencia,
       n.descripcion, NULL, DATE '2026-12-17', n.cambios
FROM fotos_nuevas n
JOIN sigat.fuentes f ON f.conjunto = 'foto-' || n.comuna_cut AND f.revision = '2026-12-17'
ON CONFLICT (comuna_cut) DO NOTHING;
