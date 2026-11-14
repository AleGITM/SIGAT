import { useEffect, useState } from "react";
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend } from "chart.js";
import { Bar, Doughnut } from "react-chartjs-2";
import { Wallet, MapPin, FolderOpen, ArrowUpRight, SlidersHorizontal, RotateCcw, Info } from "lucide-react";
import { getRecursos, getZonas, getCategorias } from "../services/mockApi";
import "./Dashboard.css";

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);
const moneda = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const porcentaje = new Intl.NumberFormat("es-CL", { style: "percent", maximumFractionDigits: 1 });
const colores = ["#167d8d", "#e5ac58", "#637cb3", "#8c6cad", "#4c9575"];
const inicial = { anio: "", zona: "", categoria: "" };
const tooltip = { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${moneda.format(typeof ctx.parsed === "number" ? ctx.parsed : ctx.parsed.x)}` } };

export default function Dashboard() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);
  const [filtros, setFiltros] = useState(inicial);
  useEffect(() => {
    let activo = true;
    Promise.all([getRecursos(), getZonas(), getCategorias()])
      .then(([recursos, zonas, categorias]) => { if (activo) setDatos({ recursos, zonas, categorias }); })
      .catch(() => { if (activo) setError("No se pudo cargar el resumen territorial. Intenta nuevamente."); });
    return () => { activo = false; };
  }, [intento]);

  const recursos = (datos?.recursos ?? []).filter((r) => (!filtros.anio || String(r.anio) === filtros.anio) && (!filtros.zona || String(r.zona_id) === filtros.zona) && (!filtros.categoria || String(r.categoria_id) === filtros.categoria));
  const total = recursos.reduce((suma, r) => suma + r.monto_asignado, 0);
  const zonasConRecursos = new Set(recursos.map((r) => r.zona_id)).size;
  const anios = [...new Set((datos?.recursos ?? []).map((r) => r.anio))].sort((a, b) => b - a);
  const agrupar = (catalogo, campo, filtro) => (catalogo ?? []).filter((item) => !filtro || String(item.id) === filtro).map((item) => ({ ...item, monto: recursos.filter((r) => r[campo] === item.id).reduce((suma, r) => suma + r.monto_asignado, 0) }));
  const porZona = agrupar(datos?.zonas, "zona_id", filtros.zona);
  const porCategoria = agrupar(datos?.categorias, "categoria_id", filtros.categoria);
  const nombre = (catalogo, id) => catalogo.find((item) => item.id === id)?.nombre ?? "Sin clasificar";
  const cambiar = (e) => setFiltros({ ...filtros, [e.target.name]: e.target.value });
  const hayFiltros = Object.values(filtros).some(Boolean);
  const metricas = [
    { titulo: "Monto total asignado", valor: moneda.format(total), detalle: "Inversión de la selección actual", Icono: Wallet },
    { titulo: "Recursos", valor: recursos.length, detalle: "Registros incluidos en el análisis", Icono: FolderOpen },
    { titulo: "Zonas con recursos", valor: `${zonasConRecursos} / ${datos?.zonas.length ?? 0}`, detalle: "Del total de zonas registradas", Icono: MapPin },
    { titulo: "Asignación promedio", valor: moneda.format(recursos.length ? total / recursos.length : 0), detalle: "Por recurso de la selección", Icono: ArrowUpRight },
  ];

  return (
    <section className="sigat-dashboard" aria-labelledby="dashboard-title">
      <header className="dash-heading"><div><p className="dash-eyebrow">PANORAMA TERRITORIAL</p><h1 id="dashboard-title">Dashboard</h1><p>Explora cómo se distribuyen los recursos entre las zonas de la comuna.</p></div><span className="dash-badge">Datos de demostración</span></header>
      <div className="dash-notice"><Info size={17} aria-hidden="true" /><span>Información ficticia para explorar SIGAT. Montos asignados expresados en pesos chilenos.</span></div>
      {error ? <div className="dash-state" role="alert"><p>{error}</p><button type="button" onClick={() => { setError(""); setIntento(intento + 1); }}>Reintentar</button></div> : !datos ? <div className="dash-state" role="status">Cargando resumen territorial…</div> : <>
        <form className="dash-filters" onSubmit={(e) => e.preventDefault()} aria-label="Filtros del Dashboard">
          <div className="dash-filter-title"><SlidersHorizontal size={18} aria-hidden="true" /><strong>Filtrar análisis</strong></div>
          <label>Año<select name="anio" value={filtros.anio} onChange={cambiar}><option value="">Todos los años</option>{anios.map((anio) => <option key={anio} value={anio}>{anio}</option>)}</select></label>
          <label>Zona<select name="zona" value={filtros.zona} onChange={cambiar}><option value="">Todas las zonas</option>{datos.zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}</select></label>
          <label>Categoría<select name="categoria" value={filtros.categoria} onChange={cambiar}><option value="">Todas las categorías</option>{datos.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
          <button type="button" disabled={!hayFiltros} onClick={() => setFiltros(inicial)}><RotateCcw size={15} aria-hidden="true" />Limpiar</button>
        </form>
        <p className="dash-result" role="status">{recursos.length} de {datos.recursos.length} recursos · {hayFiltros ? "Selección filtrada" : "Vista general"}</p>
        <div className="dash-metrics">{metricas.map(({ titulo, valor, detalle, Icono }, i) => <article key={titulo} className={`dash-metric ${i === 0 ? "dash-metric-primary" : ""}`}><div><span>{titulo}</span><Icono size={20} aria-hidden="true" /></div><strong>{valor}</strong><small>{detalle}</small></article>)}</div>
        {!recursos.length ? <div className="dash-state"><FolderOpen size={30} aria-hidden="true" /><h2>No hay recursos para esta selección</h2><p>Prueba otra combinación de filtros para explorar los datos disponibles.</p><button type="button" onClick={() => setFiltros(inicial)}>Mostrar todos los recursos</button></div> : <>
          <div className="dash-charts">
            <article className="dash-panel"><h2>Inversión por zona</h2><p className="dash-description">Compara el monto asignado a cada territorio.</p><div className="dash-chart"><Bar role="img" aria-label="Montos por zona. Detalle disponible a continuación." data={{ labels: porZona.map((z) => z.nombre), datasets: [{ label: "Monto asignado", data: porZona.map((z) => z.monto), backgroundColor: "#167d8d", borderRadius: 6, maxBarThickness: 36 }] }} options={{ indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip }, scales: { x: { beginAtZero: true, ticks: { callback: (valor) => `$${new Intl.NumberFormat("es-CL", { notation: "compact" }).format(valor)}` }, grid: { color: "#edf1f4" } }, y: { grid: { display: false } } } }} /></div><ul className="dash-breakdown">{porZona.map((z) => <li key={z.id}><span>{z.nombre}</span><strong>{moneda.format(z.monto)}</strong></li>)}</ul></article>
            <article className="dash-panel"><h2>Distribución por categoría</h2><p className="dash-description">Participación en el monto total de la selección.</p>{total > 0 ? <div className="dash-chart dash-doughnut"><Doughnut role="img" aria-label="Montos por categoría. Detalle disponible a continuación." data={{ labels: porCategoria.map((c) => c.nombre), datasets: [{ label: "Monto asignado", data: porCategoria.map((c) => c.monto), backgroundColor: porCategoria.map((_, i) => colores[i % colores.length]), borderWidth: 3, borderColor: "#fff", hoverOffset: 5 }] }} options={{ responsive: true, maintainAspectRatio: false, cutout: "73%", plugins: { legend: { display: false }, tooltip } }} /></div> : <p className="dash-state">La selección no tiene monto asignado.</p>}<ul className="dash-breakdown">{porCategoria.map((c, i) => <li key={c.id}><span><i style={{ backgroundColor: colores[i % colores.length] }} />{c.nombre}</span><strong>{porcentaje.format(total ? c.monto / total : 0)}<small>{moneda.format(c.monto)}</small></strong></li>)}</ul></article>
          </div>
          <article className="dash-panel"><h2>Resumen de recursos</h2><p className="dash-description">Detalle de los registros incluidos en el análisis.</p><div className="dash-table-scroll" role="region" aria-label="Tabla de recursos con desplazamiento horizontal" tabIndex={0}><table><caption className="dash-sr-only">Recursos de la selección actual y sus montos asignados</caption><thead><tr><th scope="col">Recurso</th><th scope="col">Zona</th><th scope="col">Categoría</th><th scope="col">Año</th><th scope="col" className="dash-money">Monto asignado</th></tr></thead><tbody>{recursos.map((r) => <tr key={r.id}><th scope="row"><strong>{r.nombre}</strong><small>{r.descripcion}</small></th><td>{nombre(datos.zonas, r.zona_id)}</td><td><span className="dash-category">{nombre(datos.categorias, r.categoria_id)}</span></td><td>{r.anio}</td><td className="dash-money">{moneda.format(r.monto_asignado)}</td></tr>)}</tbody><tfoot><tr><th scope="row" colSpan={4}>Total de la selección · {recursos.length} recursos</th><td className="dash-money">{moneda.format(total)}</td></tr></tfoot></table></div></article>
        </>}
        <p className="dash-footnote">Fuente: registros ficticios de SIGAT · Los filtros se aplican a todos los indicadores, gráficos y recursos.</p>
      </>}
    </section>
  );
}
