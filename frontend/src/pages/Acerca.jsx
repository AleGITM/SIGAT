import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import sitio from "../data/sitio.json";
import "./Acerca.css";

const cifras = [
  ["33", "comunas"],
  ["3", "provincias"],
  ["217", "distritos censales"],
  ["8", "áreas de inversión"],
];

const muestras = [
  {
    imagen: "/acerca/mapa.webp",
    alt: "Mapa satelital de la región con un polígono dibujado y el resumen de las inversiones que quedan dentro",
    pie: "Polígono dibujado sobre la vista satelital. Imagen © Esri, Maxar, Earthstar Geographics.",
    titulo: "Dibuja polígonos por área y consulta sus inversiones.",
    texto: "Traza un polígono, un rectángulo o un círculo sobre cualquier sector de la región y SIGAT muestra los recursos y proyectos que quedan dentro, con sus montos por área de inversión. También puedes comparar comunas y distritos censales.",
    enlace: ["/mapa", "Abrir el mapa"],
  },
  {
    imagen: "/acerca/indicadores.webp",
    alt: "Gráfico de barras con el monto asignado por área de inversión",
    pie: "Monto asignado por área de inversión.",
    titulo: "Montos por área, comuna y año.",
    texto: "El dashboard resume la inversión en gráficos y tablas, filtrando por provincia, comuna, área, período y zona.",
    enlace: ["/dashboard", "Ver el dashboard"],
  },
  {
    imagen: "/acerca/reportes.webp",
    alt: "Gráfico de evolución anual de asignaciones y presupuestos",
    pie: "Evolución anual de asignaciones y presupuestos.",
    titulo: "Reportes listos para descargar.",
    texto: "Cada consulta se descarga en PDF o CSV e incluye la comparación entre años.",
    enlace: ["/reportes", "Ir a reportes"],
  },
];

export default function Acerca() {
  const { hash } = useLocation();

  useEffect(() => {
    if (!hash) return;
    const frame = requestAnimationFrame(() => document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [hash]);

  const formacion = [sitio.carrera, sitio.institucion].filter(Boolean).join(", ");

  return <article className="acerca">
    <header className="acerca-cabecera">
      <p className="acerca-antetitulo">Acerca de</p>
      <h1>SIGAT</h1>
      <p className="acerca-bajada">Sistema de Gestión y Análisis Territorial. Registra la inversión municipal de la Región de O’Higgins y la muestra sobre el territorio donde ocurre.</p>
      <dl className="acerca-cifras">
        {cifras.map(([valor, nombre]) => <div key={nombre}><dt>{nombre}</dt><dd>{valor}</dd></div>)}
      </dl>
    </header>

    {muestras.map(({ imagen, alt, pie, titulo, texto, enlace: [ruta, accion] }) => <section className="acerca-muestra" key={imagen}>
      <figure>
        <img src={imagen} alt={alt} loading="lazy" decoding="async" />
        <figcaption>{pie}</figcaption>
      </figure>
      <div>
        <h2>{titulo}</h2>
        <p>{texto}</p>
        <Link to={ruta}>{accion}</Link>
      </div>
    </section>)}

    <dl className="acerca-ficha">
      <div>
        <dt>Quién lo usa</dt>
        <dd>La consulta es abierta. Cada funcionario municipal registra los recursos y proyectos de su comuna, y un administrador revisa cada solicitud antes de que se publique.</dd>
      </div>
      <div>
        <dt>Fuentes</dt>
        <dd>Límites comunales y provinciales de SUBDERE. Distritos censales del INE, Censo 2024. Mapa base de OpenStreetMap y Esri. Fotografías de Wikimedia Commons, con sus créditos en el inicio.</dd>
      </div>
      <div>
        <dt>Construido con</dt>
        <dd>React, Leaflet, Node.js, Express, PostgreSQL y PostGIS.</dd>
      </div>
      <div id="nosotros">
        <dt>Nosotros</dt>
        <dd>
          Proyecto de titulación de un equipo de tres estudiantes{formacion ? ` de ${formacion}` : ""}.
          {sitio.equipo.length > 0 && <> {sitio.equipo.map(({ nombre, rol }) => rol ? `${nombre} (${rol})` : nombre).join(", ")}.</>}
          {sitio.profesorGuia && <> Profesor guía: {sitio.profesorGuia}.</>}
        </dd>
      </div>
      <div id="contacto">
        <dt>Contáctanos</dt>
        <dd>
          {sitio.correo && <>¿Tienes una consulta o una sugerencia para mejorar SIGAT? Escríbenos a <a href={`mailto:${sitio.correo}`}>{sitio.correo}</a>. </>}
          Si trabajas en una municipalidad de la región, puedes <Link to="/login">solicitar una cuenta</Link>.
        </dd>
      </div>
    </dl>
  </article>;
}
