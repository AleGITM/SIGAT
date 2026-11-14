import { lazy, Suspense, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, CheckCircle2, ExternalLink, FolderOpen, Info, Layers, MapPin, Search, Users, Wallet } from "lucide-react";
import geojsonTexto from "../data/sanFernandoDistritos.geojson?raw";
import territorio from "../data/sanFernandoTerritorio.json";
import demostracion from "../data/recursosZonasDemo.json";
import "./Zonas.css";

const ZonaMapa = lazy(() => import("../components/zonas/ZonaMapa"));
const geodatos = JSON.parse(geojsonTexto);
const numero = new Intl.NumberFormat("es-CL");
const superficie = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });
const moneda = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const tipos = { URBANO: "Urbano", RURAL: "Rural", MIXTO: "Mixto" };
const normalizar = (texto) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-CL").trim();
const zonas = geodatos.features.map((feature) => {
  const p = feature.properties;
  const recursos = demostracion.recursos.filter((r) => r.distrito === p.CODIGO_C17);
  return { feature, codigo: p.CODIGO_C17, numero: String(p.COD_DISTRI).padStart(2, "0"), nombre: territorio.nombresDistritos[p.COD_DISTRI], tipo: p.TIPO_DISTR, poblacion: p.T_POB, viviendas: p.T_VIV, area: p.SUPERFICIE__KM2_, recursos, monto: recursos.reduce((suma, r) => suma + r.monto, 0) };
}).sort((a, b) => a.numero.localeCompare(b.numero));

function Fuentes() {
  return <section className="zt-sources" aria-labelledby="zt-sources-title"><h2 id="zt-sources-title">Fuentes y alcance de los datos</h2><p>Consulta: 3 de noviembre de 2026. Base territorial y estadísticas: Censo 2017. Estos distritos son unidades operativas censales; no equivalen a barrios, localidades ni unidades vecinales.</p><div>{territorio.fuentes.map((fuente) => <a key={fuente.id} href={fuente.url} target="_blank" rel="noreferrer">{fuente.nombre}<ExternalLink size={13} aria-hidden="true" /></a>)}</div><p>La selección contiene 13 polígonos. No incluye «99 Rezagados», que no tiene polígono en esta capa. Las sumas por distrito no se presentan como totales oficiales de la comuna. Hay datos más recientes en el visualizador Censo 2024.</p></section>;
}

export default function Zonas() {
  const [busqueda, setBusqueda] = useState("");
  const [tipo, setTipo] = useState("");
  const [seleccion, setSeleccion] = useState(null);
  const tituloDetalle = useRef(null);
  const ultimaTarjeta = useRef(null);
  const consulta = normalizar(busqueda);
  const visibles = zonas.filter((zona) => (!tipo || zona.tipo === tipo) && normalizar(`${zona.nombre} ${zona.numero} ${zona.codigo} ${tipos[zona.tipo]}`).includes(consulta));
  const limpiar = () => { setBusqueda(""); setTipo(""); };
  const abrir = (zona, boton) => {
    ultimaTarjeta.current = boton;
    setSeleccion(zona);
    requestAnimationFrame(() => { tituloDetalle.current?.focus(); tituloDetalle.current?.scrollIntoView({ block: "start", behavior: "instant" }); });
  };
  const volver = () => { setSeleccion(null); requestAnimationFrame(() => ultimaTarjeta.current?.focus()); };
  const indicadores = [
    { titulo: "Distritos encontrados", valor: `${visibles.length} / ${zonas.length}`, detalle: "Polígonos de la base censal 2017", Icono: Layers },
    { titulo: "Población censada · 2017", valor: numero.format(visibles.reduce((s, z) => s + z.poblacion, 0)), detalle: "Suma de los distritos encontrados", Icono: Users },
    { titulo: "Recursos de ejemplo", valor: visibles.reduce((s, z) => s + z.recursos.length, 0), detalle: "Asignación territorial demostrativa", Icono: FolderOpen },
    { titulo: "Monto de ejemplo", valor: moneda.format(visibles.reduce((s, z) => s + z.monto, 0)), detalle: "Simulación; no es inversión oficial", Icono: Wallet },
  ];

  return <section className="sigat-zonas" aria-labelledby="zt-title">
    <header className="zt-heading"><div><p className="zt-eyebrow">EXPLORADOR TERRITORIAL</p><h1 id="zt-title">Zonas Territoriales</h1><p>San Fernando · Provincia de Colchagua · Región de O’Higgins, Chile</p></div><span className="zt-badge"><CheckCircle2 size={14} aria-hidden="true" /> Base INE · Censo 2017</span></header>
    <div className="zt-notice"><Info size={19} aria-hidden="true" /><div><strong>Territorios reales, inversión de demostración</strong><p>Consulta distritos con nombres y polígonos del INE. Los proyectos, montos y sus asignaciones son ficticios. La cartografía de 2017 es referencial y no acredita límites legales vigentes.</p></div></div>
    <div hidden={Boolean(seleccion)}>
      <div className="zt-metrics">{indicadores.map(({ titulo, valor, detalle, Icono }) => <article key={titulo}><div><span>{titulo}</span><Icono size={19} aria-hidden="true" /></div><strong>{valor}</strong><small>{detalle}</small></article>)}</div>
      <form className="zt-search-panel" onSubmit={(e) => e.preventDefault()} aria-label="Buscar zonas territoriales"><label className="zt-search-label" htmlFor="zt-search">Buscar por nombre o código<div><Search size={18} aria-hidden="true" /><input id="zt-search" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Ej. Roma, Estación o 630103" /></div></label><label htmlFor="zt-type">Tipo de distrito<select id="zt-type" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos los tipos</option>{Object.entries(tipos).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}</select></label><button type="button" className="zt-button zt-secondary" disabled={!busqueda && !tipo} onClick={limpiar}>Limpiar filtros</button></form>
      <div className="zt-results-heading"><h2>Explora los distritos</h2><p role="status">{visibles.length} {visibles.length === 1 ? "resultado" : "resultados"} · Orden por número censal</p></div>
      {visibles.length ? <div className="zt-cards">{visibles.map((zona) => <article className="zt-card" key={zona.codigo}><div className="zt-card-top"><span className="zt-zone-icon"><MapPin size={21} aria-hidden="true" /></span><span className={`zt-type zt-type-${zona.tipo.toLowerCase()}`}>{tipos[zona.tipo]}</span></div><p className="zt-code">DISTRITO {zona.numero} · {zona.codigo}</p><h3>{zona.nombre}</h3><p className="zt-card-location">San Fernando · Colchagua</p><dl className="zt-card-stats"><div><dt>Población · 2017</dt><dd>{numero.format(zona.poblacion)}</dd></div><div><dt>Superficie censal</dt><dd>{superficie.format(zona.area)} km²</dd></div></dl><div className="zt-card-demo"><span>Inversión demostrativa</span><strong>{moneda.format(zona.monto)}</strong><small>{zona.recursos.length ? `${zona.recursos.length} recurso de ejemplo` : "Sin recursos de ejemplo asociados"}</small></div><button type="button" className="zt-button zt-card-button" onClick={(e) => abrir(zona, e.currentTarget)} aria-label={`Ver detalle de ${zona.nombre}`}>Ver detalle<ArrowUpRight size={17} aria-hidden="true" /></button></article>)}</div> : <div className="zt-empty"><Search size={30} aria-hidden="true" /><h3>No encontramos distritos</h3><p>Prueba otro nombre, código o tipo de distrito.</p><button type="button" className="zt-button" onClick={limpiar}>Mostrar todos</button></div>}
    </div>
    {seleccion && <div className="zt-detail"><button type="button" className="zt-button zt-secondary" onClick={volver}><ArrowLeft size={16} aria-hidden="true" />Volver a los resultados</button><div className="zt-detail-heading"><div><p className="zt-code">DISTRITO {seleccion.numero} · {seleccion.codigo}</p><h2 ref={tituloDetalle} tabIndex={-1}>{seleccion.nombre}</h2><p>San Fernando · Colchagua · Región de O’Higgins</p></div><span className="zt-type">{tipos[seleccion.tipo]} · Clasificación INE 2017</span></div><div className="zt-detail-grid"><section className="zt-panel"><h3>Ficha territorial</h3><dl className="zt-facts"><div><dt>Unidad territorial</dt><dd>Distrito censal</dd></div><div><dt>Código en la capa INE</dt><dd>{seleccion.codigo}</dd></div><div><dt>Código comunal normalizado</dt><dd>{territorio.codigoComuna}</dd></div><div><dt>Población · Censo 2017</dt><dd>{numero.format(seleccion.poblacion)} personas</dd></div><div><dt>Viviendas · Censo 2017</dt><dd>{numero.format(seleccion.viviendas)}</dd></div><div><dt>Superficie de la capa censal</dt><dd>{superficie.format(seleccion.area)} km²</dd></div><div><dt>Sistema de coordenadas</dt><dd>WGS 84 · EPSG:4326</dd></div></dl><a className="zt-source-link" href={territorio.fuentes.find((f) => f.id === "nombres").url} target="_blank" rel="noreferrer">Ver nombres en publicación INE<ExternalLink size={14} aria-hidden="true" /></a></section><section className="zt-panel"><h3>Límite geográfico de referencia</h3><Suspense fallback={<p role="status">Cargando polígono local…</p>}><ZonaMapa feature={seleccion.feature} nombre={seleccion.nombre} /></Suspense></section></div><section className="zt-panel zt-demo-resources"><div className="zt-resource-heading"><div><h3>Recursos asociados · Demostración</h3><p>{demostracion.advertencia}</p></div><strong>{moneda.format(seleccion.monto)}</strong></div>{seleccion.recursos.length ? <ul>{seleccion.recursos.map((recurso) => <li key={recurso.id}><div><strong>{recurso.nombre}</strong><small>{recurso.categoria} · {recurso.anio} · {recurso.id}</small></div><span>{moneda.format(recurso.monto)}</span></li>)}</ul> : <p className="zt-no-resources">Sin recursos de ejemplo asociados. Esto no indica ausencia de inversión pública real.</p>}</section></div>}
    <Fuentes />
  </section>;
}
