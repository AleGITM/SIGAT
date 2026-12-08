import { Link, useLocation } from "react-router-dom";
import { districts, districtTypes } from "../../data/districts";
import useRouteFilters from "../../hooks/useRouteFilters";
import { surface } from "../../utils/format";
import { normalizeText } from "../../utils/normalizeText";
import { DataTable, FilteredEmpty, Filters, ModuleHeader } from "../../components/workspace/Workspace";

export default function CatalogoDistritos() {
  const { pathname, search } = useLocation();
  const { params, setFilter, clearFilters } = useRouteFilters("zonas-admin");
  const rows = districts.filter((zone) => normalizeText(`${zone.nombre} ${zone.codigo}`).includes(normalizeText(params.get("buscar"))) && (!params.get("tipo") || zone.tipo === params.get("tipo"))).map((zone) => ({ ...zone, id: zone.codigo }));
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Administración" title="Catálogo de distritos" description="Revisa el catálogo territorial de San Fernando y consulta la ficha de cada distrito." />
    <Filters {...{ params, setFilter, clearFilters }} searchLabel="Buscar nombre o código" fields={[{ name: "tipo", label: "Tipo de distrito", options: Object.entries(districtTypes).map(([value, label]) => ({ value, label })) }]} />
    <DataTable rows={rows} empty={<FilteredEmpty onClear={clearFilters} />} caption="Catálogo de distritos censales" columns={[
      { label: "Distrito", render: (zone) => <strong>{zone.nombre}</strong> },
      { label: "Código", render: (zone) => zone.codigo },
      { label: "Comuna", render: () => "San Fernando" },
      { label: "Tipo", render: (zone) => districtTypes[zone.tipo] },
      { label: "Superficie censal", render: (zone) => `${surface.format(zone.area)} km²` },
      { label: "Acción", render: (zone) => <Link className="ws-button ws-secondary" id={`distrito-admin-${zone.codigo}`} data-restore-focus to={`/zonas?distrito=${zone.codigo}`} state={{ districtOrigin: pathname + search, rememberFilters: false }}>Consultar ficha</Link> },
    ]} />
    <p className="ws-note">Catálogo de referencia INE · Censo 2017. Crear zonas o editar límites no está disponible. Se conserva la cartografía y su documentación de fuentes en el explorador territorial.</p>
  </section>;
}
