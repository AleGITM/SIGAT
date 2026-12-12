import { Link, useLocation } from "react-router-dom";
import useDistricts from "../../hooks/useDistricts";
import useRouteFilters from "../../hooks/useRouteFilters";
import { districtCommunes, districtTypes, districtTypeOptions, filterDistricts } from "../../services/districts";
import { surface } from "../../utils/format";
import { DataTable, FilteredEmpty, Filters, ModuleHeader } from "../../components/workspace/Workspace";

export default function CatalogoDistritos() {
  const { pathname, search } = useLocation();
  const { params, setFilter, clearFilters } = useRouteFilters("zonas-admin");
  const commune = params.get("comuna");
  const { districts, status, retry } = useDistricts(commune);
  const rows = filterDistricts(districts, params).map((zone) => ({ ...zone, id: zone.codigo }));
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Administración" title="Catálogo de distritos" description="Distritos censales de O’Higgins · INE, Censo 2024." />
    <Filters {...{ params, setFilter, clearFilters }} searchLabel="Buscar por nombre o código"
      fields={[{ name: "comuna", label: "Comuna", options: districtCommunes, territorial: true }, { name: "tipo", label: "Tipo de distrito", options: districtTypeOptions }]} />
    {status === "loading" && <p className="ws-summary" role="status">Cargando distritos censales…</p>}
    {status === "error" && <p className="ws-error" role="alert">No se pudo cargar el catálogo. <button type="button" className="ws-text-button" onClick={retry}>Reintentar</button></p>}
    {status === "ready" && <DataTable rows={rows} empty={<FilteredEmpty onClear={clearFilters} />} caption="Catálogo de distritos censales" columns={[
      { label: "Distrito", render: (zone) => <strong>{zone.nombre}</strong> },
      { label: "Código", render: (zone) => zone.codigo },
      { label: "Comuna", render: (zone) => zone.comuna },
      { label: "Tipo", render: (zone) => districtTypes[zone.tipo] },
      { label: "Superficie calculada", render: (zone) => `${surface.format(zone.area)} km²` },
      { label: "Acción", render: (zone) => <Link className="ws-button ws-secondary" id={`distrito-admin-${zone.codigo}`} data-restore-focus
        to={`/zonas?comuna=${zone.comunaId}&distrito=${zone.codigo}`}
        state={{ districtOrigin: pathname + search, rememberFilters: false }}>Consultar ficha</Link> },
    ]} />}
  </section>;
}
