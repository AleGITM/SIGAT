CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE roles (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(50) UNIQUE NOT NULL,
    permisos TEXT 
);

CREATE TABLE usuarios (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    rol_id INTEGER REFERENCES roles(id)
);

CREATE TABLE categorias (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE zonas (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    geom GEOMETRY(Polygon, 4326) 
);

CREATE TABLE recursos (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    descripcion TEXT,
    monto_asignado NUMERIC(12,2) NOT NULL, 
    anio INTEGER NOT NULL, 
    zona_id INTEGER REFERENCES zonas(id) ON DELETE CASCADE,
    categoria_id INTEGER REFERENCES categorias(id),
    usuario_id INTEGER REFERENCES usuarios(id) 
);

CREATE INDEX idx_recursos_zona ON recursos(zona_id);
CREATE INDEX idx_zonas_geom ON zonas USING GIST (geom);
CREATE INDEX idx_recursos_categoria ON recursos(categoria_id);
CREATE INDEX idx_recursos_usuario ON recursos(usuario_id);