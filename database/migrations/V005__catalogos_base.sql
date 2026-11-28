INSERT INTO sigat.roles (codigo, nombre) VALUES
    ('administrador','Administrador'), ('funcionario','Funcionario municipal'), ('consultor','Consultor');

INSERT INTO sigat.areas (id,nombre,color,orden) VALUES
    (3,'Salud','#29B6D8',1), (4,'Educación','#E05B57',2),
    (5,'Seguridad pública','#315A87',3), (2,'Áreas verdes y espacios públicos','#3B9965',4),
    (6,'Deportes y recreación','#E68B35',5), (1,'Infraestructura y obras públicas','#8973BA',6),
    (7,'Desarrollo social','#C077A5',7), (8,'Medioambiente y servicios municipales','#648B82',8);
ALTER TABLE sigat.areas ALTER COLUMN id RESTART WITH 9;

INSERT INTO sigat.subareas (area_id,slug,nombre,orden) VALUES
    (3,'salud-atencion','Atención primaria',1), (3,'salud-equipamiento','Equipamiento sanitario',2),
    (4,'educacion-infraestructura','Infraestructura educativa',1), (4,'educacion-apoyo','Apoyo educativo',2),
    (5,'seguridad-prevencion','Prevención comunitaria',1), (5,'seguridad-equipamiento','Equipamiento de seguridad',2),
    (2,'espacios-plazas','Plazas y parques',1), (2,'espacios-accesibilidad','Accesibilidad',2),
    (6,'deportes-recintos','Recintos deportivos',1), (6,'deportes-actividades','Actividad física y recreación',2),
    (1,'infra-equipamiento','Equipamiento comunitario',1), (1,'infra-conectividad','Conectividad local',2),
    (7,'social-apoyo','Apoyo comunitario',1), (7,'social-inclusion','Inclusión social',2),
    (8,'ambiente-residuos','Gestión de residuos',1), (8,'ambiente-servicios','Servicios municipales',2);

INSERT INTO sigat.regiones VALUES ('06','Región del Libertador General Bernardo O''Higgins');
INSERT INTO sigat.provincias VALUES
    ('061','06','Cachapoal'), ('062','06','Cardenal Caro'), ('063','06','Colchagua');

INSERT INTO sigat.comunas (cut,provincia_cut,nombre) VALUES
    ('06101','061','Rancagua'), ('06102','061','Codegua'), ('06103','061','Coinco'),
    ('06104','061','Coltauco'), ('06105','061','Doñihue'), ('06106','061','Graneros'),
    ('06107','061','Las Cabras'), ('06108','061','Machalí'), ('06109','061','Malloa'),
    ('06110','061','Mostazal'), ('06111','061','Olivar'), ('06112','061','Peumo'),
    ('06113','061','Pichidegua'), ('06114','061','Quinta de Tilcoco'), ('06115','061','Rengo'),
    ('06116','061','Requínoa'), ('06117','061','San Vicente'),
    ('06201','062','Pichilemu'), ('06202','062','La Estrella'), ('06203','062','Litueche'),
    ('06204','062','Marchihue'), ('06205','062','Navidad'), ('06206','062','Paredones'),
    ('06301','063','San Fernando'), ('06302','063','Chépica'), ('06303','063','Chimbarongo'),
    ('06304','063','Lolol'), ('06305','063','Nancagua'), ('06306','063','Palmilla'),
    ('06307','063','Peralillo'), ('06308','063','Placilla'), ('06309','063','Pumanque'), ('06310','063','Santa Cruz');
