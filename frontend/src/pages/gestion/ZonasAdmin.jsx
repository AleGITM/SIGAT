import { Link } from "react-router-dom";
import { territorialZones } from "../../data/territorialZones";
import useRouteFilters from "../../hooks/useRouteFilters";
import { normalizeText } from "../../utils/normalizeText";
import { DataTable, Filters, ModuleHeader } from "../../components/workspace/Workspace";

const tipos = { URBANO: "Urbano", RURAL: "Rural", MIXTO: "Mixto" };
export default function ZonasAdmin() {
  const { params, setFilter, clearFilters } = useRouteFilters("zonas-admin");
  const rows = territorialZones.filter((zone) => normalizeText(`${zone.nombre} ${zone.codigo}`).includes(normalizeText(params.get("buscar"))) && (!params.get("tipo") || zone.tipo === params.get("tipo"))).map((zone) => ({ ...zone, id: zone.codigo }));
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Administración" title="Administrar zonas" description="Revisa el catálogo territorial de San Fernando y consulta la ficha de cada distrito." />
    <Filters {...{ params, setFilter, clearFilters }} searchLabel="Buscar nombre o código" fields={[{ name: "tipo", label: "Tipo de distrito", options: Object.entries(tipos).map(([value, label]) => ({ value, label })) }]} />
    <DataTable rows={rows} caption="Catálogo de distritos censales" columns={[
      { label: "Distrito", render: (zone) => <strong>{zone.nombre}</strong> },
      { label: "Código", render: (zone) => zone.codigo },
      { label: "Comuna", render: () => "San Fernando" },
      { label: "Tipo", render: (zone) => tipos[zone.tipo] },
      { label: "Superficie censal", render: (zone) => `${new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 }).format(zone.area)} km²` },
      { label: "Acción", render: (zone) => <Link className="ws-button ws-secondary" to={`/zonas?distrito=${zone.codigo}`}>Consultar ficha</Link> },
    ]} />
    <p className="ws-note">Catálogo de referencia INE · Censo 2017. Crear zonas o editar límites no está disponible. Se conserva la cartografía y su documentación de fuentes en el explorador territorial.</p>
  </section>;
}
