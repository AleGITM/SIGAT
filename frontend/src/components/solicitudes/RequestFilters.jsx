import { ROLE_LABELS } from "../../config/permissions";
import { communes } from "../../data/territory";
import { requestPriorities, requestStates, requestTypes } from "../../services/requestRules";
import { Filters } from "../workspace/Workspace";

const options = (values) => values.map((value) => ({ value, label: value }));

export default function RequestFilters({ params, setFilter, setFilters, clearFilters, requests, areas, history, admin }) {
  const selectedArea = params.get("area");
  const subareas = areas.filter((area) => !selectedArea || String(area.id) === selectedArea).flatMap((area) => area.subareas);
  const requestUsers = requests.flatMap((request) => history && request.resolucion
    ? [request.solicitante, request.resolucion.administrador] : [request.solicitante]);
  const people = [...new Map(requestUsers.filter(Boolean).map((person) => [person.id, { value: person.id, label: person.nombre }])).values()];
  const commune = { name: "comuna", label: "Comuna", options: communes.map((item) => ({ value: item.id, label: item.nombre })) };
  const advancedFields = [
    { name: "area", label: "Área", areas },
    { name: "subarea", label: "Subárea", options: subareas.map((item) => ({ value: item.id, label: item.nombre })) },
    ...(admin ? [
      { name: "solicitante", label: history ? "Usuario" : "Solicitante", options: people },
      { name: "rol", label: "Rol del solicitante", options: Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label })) },
    ] : []),
    { name: "tipo", label: "Tipo", options: Object.entries(requestTypes).map(([value, label]) => ({ value, label })) },
  ];
  const fields = history ? [commune, ...advancedFields] : [
    commune,
    { name: "estado", label: "Estado", options: options(requestStates) },
    { name: "prioridad", label: "Prioridad", options: options(requestPriorities) },
  ];
  const dateRange = <>
    <label>Desde<input type="date" value={params.get("desde") ?? ""} max={params.get("hasta") || undefined} onChange={(event) => setFilter("desde", event.target.value)} /></label>
    <label>Hasta<input type="date" value={params.get("hasta") ?? ""} min={params.get("desde") || undefined} onChange={(event) => setFilter("hasta", event.target.value)} /></label>
  </>;
  const active = [...advancedFields.map(({ name }) => name), "desde", "hasta"].filter((name) => params.get(name)).length;
  const advanced = history ? undefined : {
    label: active ? `Filtros avanzados (${active})` : "Filtros avanzados",
    fields: advancedFields,
    children: dateRange,
  };

  return <Filters {...{ params, clearFilters, fields, advanced }} searchLabel="Buscar nombre, usuario o identificador"
    setFilter={(name, value) => name === "area" ? setFilters({ area: value, subarea: null }) : setFilter(name, value)}>
    {history && dateRange}
    <label>Orden<select value={params.get("orden") ?? ""} onChange={(event) => setFilter("orden", event.target.value)}><option value="">Más recientes primero</option><option value="asc">Más antiguas primero</option>{!history && <option value="prioridad">Mayor prioridad primero</option>}</select></label>
  </Filters>;
}
