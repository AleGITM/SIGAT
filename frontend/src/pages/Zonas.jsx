import { useLayoutEffect, useRef } from "react";
import { ArrowUpRight, CheckCircle2, ExternalLink, FolderOpen, Info, Layers, MapPin, Search, Users, Wallet } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import FichaDistrito from "../components/zonas/FichaDistrito";
import { districts, districtTypes } from "../data/districts";
import { money, number, surface } from "../utils/format";
import { normalizeText } from "../utils/normalizeText";
import useRouteFilters from "../hooks/useRouteFilters";
import territorio from "../data/sanFernandoTerritorio.json";
import demostracion from "../data/recursosZonasDemo.json";
import "./Zonas.css";

const zonas = districts.map((district) => {
  const recursos = demostracion.recursos.filter((recurso) => recurso.distrito === district.codigo);
  return { ...district, recursos, monto: recursos.reduce((total, recurso) => total + recurso.monto, 0) };
});

function Fuentes() {
  return <section className="zt-sources" aria-labelledby="zt-sources-title"><h2 id="zt-sources-title">Fuentes y alcance de los datos</h2><p>Consulta: 3 de noviembre de 2026. Base territorial y estadísticas: Censo 2017. Estos distritos son unidades operativas censales; no equivalen a barrios, localidades ni unidades vecinales.</p><div>{territorio.fuentes.map((fuente) => <a key={fuente.id} href={fuente.url} target="_blank" rel="noreferrer">{fuente.nombre}<ExternalLink size={13} aria-hidden="true" /></a>)}</div><p>La selección contiene 13 polígonos. No incluye «99 Rezagados», que no tiene polígono en esta capa. Las sumas por distrito no se presentan como totales oficiales de la comuna. Hay datos más recientes en el visualizador Censo 2024.</p></section>;
}

export default function Zonas({ title = "Zonas Territoriales" }) {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { params, setFilter, clearFilters } = useRouteFilters("territorio");
  const busqueda = params.get("buscar") ?? "";
  const tipo = params.get("tipo") ?? "";
  const seleccion = zonas.find((zona) => String(zona.codigo) === params.get("distrito")) ?? null;
  const tituloDetalle = useRef(null);
  const ultimaTarjeta = useRef(null);
  const buscador = useRef(null);
  const anterior = useRef(Boolean(seleccion));

  useLayoutEffect(() => {
    const fichaAbierta = Boolean(seleccion);
    if (fichaAbierta === anterior.current) return;
    anterior.current = fichaAbierta;
    if (fichaAbierta) tituloDetalle.current?.focus();
    else (ultimaTarjeta.current ?? buscador.current)?.focus({ preventScroll: true });
  }, [seleccion]);
  const consulta = normalizeText(busqueda);
  const visibles = zonas.filter((zona) => (!tipo || zona.tipo === tipo) && normalizeText(`${zona.nombre} ${zona.numero} ${zona.codigo} ${districtTypes[zona.tipo]}`).includes(consulta));
  const limpiar = clearFilters;
  const abrir = (zona, boton) => {
    ultimaTarjeta.current = boton;
    setFilter("distrito", String(zona.codigo), { replace: false, state: { fromDistrictList: true } });
  };
  const volver = () => {
    if (state?.districtOrigin || state?.fromDistrictList) navigate(-1);
    else setFilter("distrito", "");
  };
  const recursos = visibles.reduce((total, zona) => total + zona.recursos.length, 0);
  const monto = visibles.reduce((total, zona) => total + zona.monto, 0);
  const indicadores = visibles.length ? [
    { titulo: "Distritos encontrados", valor: `${visibles.length} / ${zonas.length}`, detalle: "Polígonos de la base censal 2017", Icono: Layers },
    { titulo: "Población censada · 2017", valor: number.format(visibles.reduce((s, z) => s + z.poblacion, 0)), detalle: "Suma de los distritos encontrados", Icono: Users },
    ...(recursos ? [{ titulo: "Recursos de ejemplo", valor: recursos, detalle: "Asignación territorial demostrativa", Icono: FolderOpen }] : []),
    ...(monto > 0 ? [{ titulo: "Monto de ejemplo", valor: money.format(monto), detalle: "Simulación; no es inversión oficial", Icono: Wallet }] : []),
  ] : [];

  return <section className="sigat-zonas" aria-labelledby="zt-title">
    <header className="zt-heading"><div><p className="zt-eyebrow">EXPLORADOR TERRITORIAL</p><h1 id="zt-title">{title}</h1><p>San Fernando · Provincia de Colchagua · Región de O’Higgins, Chile</p></div><span className="zt-badge"><CheckCircle2 size={14} aria-hidden="true" /> Base INE · Censo 2017</span></header>
    <div className="zt-notice"><Info size={19} aria-hidden="true" /><div><strong>Territorios reales, inversión de demostración</strong><p>Consulta distritos con nombres y polígonos del INE. Los proyectos, montos y sus asignaciones son ficticios. La cartografía de 2017 es referencial y no acredita límites legales vigentes.</p></div></div>
    <div hidden={Boolean(seleccion)}>
      {indicadores.length > 0 && <div className="zt-metrics">{indicadores.map(({ titulo, valor, detalle, Icono }) => <article key={titulo}><div><span>{titulo}</span><Icono size={19} aria-hidden="true" /></div><strong>{valor}</strong><small>{detalle}</small></article>)}</div>}
      <form className="zt-search-panel" onSubmit={(e) => e.preventDefault()} aria-label="Buscar zonas territoriales"><label className="zt-search-label" htmlFor="zt-search">Buscar por nombre o código<div><Search size={18} aria-hidden="true" /><input ref={buscador} id="zt-search" type="search" value={busqueda} onChange={(e) => setFilter("buscar", e.target.value)} placeholder="Ej. Roma, Estación o 630103" /></div></label><label htmlFor="zt-type">Tipo de distrito<select id="zt-type" value={tipo} onChange={(e) => setFilter("tipo", e.target.value)}><option value="">Todos los tipos</option>{Object.entries(districtTypes).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}</select></label><button type="button" className="zt-button zt-secondary" disabled={!busqueda && !tipo} onClick={limpiar}>Limpiar filtros</button></form>
      <div className="zt-results-heading"><h2>Explora los distritos</h2><p role="status">{visibles.length} {visibles.length === 1 ? "resultado" : "resultados"} · Orden por número censal</p></div>
      {visibles.length ? <div className="zt-cards">{visibles.map((zona) => <article className="zt-card" key={zona.codigo}><div className="zt-card-top"><span className="zt-zone-icon"><MapPin size={21} aria-hidden="true" /></span><span className={`zt-type zt-type-${zona.tipo.toLowerCase()}`}>{districtTypes[zona.tipo]}</span></div><p className="zt-code">DISTRITO {zona.numero} · {zona.codigo}</p><h3>{zona.nombre}</h3><p className="zt-card-location">San Fernando · Colchagua</p><dl className="zt-card-stats"><div><dt>Población · 2017</dt><dd>{number.format(zona.poblacion)}</dd></div><div><dt>Superficie censal</dt><dd>{surface.format(zona.area)} km²</dd></div></dl>{zona.recursos.length > 0 && <div className="zt-card-demo"><span>Inversión demostrativa</span>{zona.monto > 0 && <strong>{money.format(zona.monto)}</strong>}<small>{zona.recursos.length} {zona.recursos.length === 1 ? "recurso" : "recursos"} de ejemplo</small></div>}<button type="button" className="zt-button zt-card-button" onClick={(e) => abrir(zona, e.currentTarget)} aria-label={`Ver detalle de ${zona.nombre}`}>Ver detalle<ArrowUpRight size={17} aria-hidden="true" /></button></article>)}</div> : <div className="zt-empty"><Search size={30} aria-hidden="true" /><h3>No encontramos distritos</h3><p>Prueba otro nombre, código o tipo de distrito.</p><button type="button" className="zt-button" onClick={limpiar}>Mostrar todos</button></div>}
    </div>
    {seleccion && <FichaDistrito distrito={seleccion} tituloRef={tituloDetalle} onBack={volver} backLabel={state?.districtOrigin ? "Volver a Administrar zonas" : "Volver a los resultados"} />}
    <Fuentes />
    <Link className="zt-button zt-secondary" to="/mapa">Mapa territorial</Link>
  </section>;
}
