import { useEffect, useState } from "react";
import { PERMISSIONS, ROLE_LABELS, hasPermission } from "../../config/permissions";
import AccountRequests from "../../components/accounts/AccountRequests";
import { investments } from "../../services/investments";
import useRouteFilters from "../../hooks/useRouteFilters";
import { normalizeText } from "../../utils/normalizeText";
import { Badge, DataTable, FilteredEmpty, Dialog, Filters, ModuleHeader } from "../../components/workspace/Workspace";
import { municipalityName } from "../../data/territory";

const permissionLabels = {
  VIEW_PUBLIC: "Consultar información pública", VIEW_REPORTS: "Consultar reportes",
  VIEW_REQUESTS: "Consultar solicitudes", REPORT_INCONSISTENCY: "Reportar inconsistencias",
  VIEW_HISTORY: "Consultar historial oficial", REVIEW_REQUESTS: "Resolver solicitudes y definir prioridades",
  CREATE_RESOURCE: "Registrar recursos", EDIT_RESOURCE: "Editar recursos", DELETE_RESOURCE: "Solicitar cancelación de recursos",
  CREATE_PROJECT: "Registrar proyectos", EDIT_PROJECT: "Editar proyectos", DELETE_PROJECT: "Solicitar cancelación de proyectos",
  MANAGE_ZONES: "Consultar el catálogo de distritos", MANAGE_CATEGORIES: "Administrar áreas y subáreas", MANAGE_USERS: "Consultar cuentas y resolver solicitudes",
};

export default function Usuarios() {
  const [result, setResult] = useState({ usuarios: [], loading: true, error: "" });
  const [attempt, setAttempt] = useState(0);
  const { usuarios, loading, error } = result;
  useEffect(() => {
    const controller = new AbortController();
    investments.users(controller.signal).then((usuarios) => {
      if (!controller.signal.aborted) setResult({ usuarios, loading: false, error: "" });
    }).catch((failure) => {
      if (!controller.signal.aborted) setResult({ usuarios: [], loading: false, error: failure.message });
    });
    return () => controller.abort();
  }, [attempt]);
  const { params, setFilter, clearFilters } = useRouteFilters("usuarios");
  const [selected, setSelected] = useState(null);
  const rows = usuarios.filter((user) => normalizeText(`${user.nombre} ${user.email}`).includes(normalizeText(params.get("buscar"))) && (!params.get("rol") || user.role === params.get("rol")));
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Administración" title="Usuarios y permisos" description="Revisa las solicitudes de acceso, las cuentas registradas y los permisos por rol." />
    <AccountRequests onResolved={() => setAttempt((value) => value + 1)} />
    <h2>Cuentas registradas</h2>
    {loading && <p role="status">Cargando usuarios…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => { setResult({ usuarios: [], loading: true, error: "" }); setAttempt(attempt + 1); }}>Reintentar</button></p>}
    <Filters {...{ params, setFilter, clearFilters }} searchLabel="Buscar nombre o correo" fields={[{ name: "rol", label: "Rol", options: Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label })) }]} />
    {!loading && !error && <DataTable rows={rows} empty={<FilteredEmpty onClear={clearFilters} />} caption="Usuarios y roles asignados" columns={[
      { label: "Usuario", render: (user) => <><strong>{user.nombre}</strong><small>{user.email}</small></> },
      { label: "Rol", render: (user) => ROLE_LABELS[user.role] },
      { label: "Municipalidad", render: (user) => municipalityName(user.comunaId) },
      { label: "Estado", render: (user) => <Badge value={user.estado} /> },
      { label: "Permisos", render: (user) => <button type="button" className="ws-button ws-secondary" onClick={() => setSelected(user)} aria-haspopup="dialog" aria-label={`Ver permisos de ${user.nombre}`}>Ver permisos</button> },
    ]} />}

    {selected && <Dialog title={`Permisos de ${selected.nombre}`} onClose={() => setSelected(null)}>
      <p className="ws-note">{ROLE_LABELS[selected.role]} · {municipalityName(selected.comunaId)}</p>
      <ul className="ws-permissions">{Object.entries(permissionLabels).map(([key, label]) => <li key={key}><span>{label}</span><strong>{hasPermission(selected, PERMISSIONS[key]) ? "Permitido" : "Sin permiso"}</strong></li>)}</ul>
      <p className="ws-note">Los filtros de consulta están disponibles para todos los perfiles. En Solicitudes, solo administración puede filtrar por solicitante y rol.</p>
      {selected.role === "funcionario" && <p className="ws-note">La consulta es regional. Las modificaciones de recursos y proyectos se restringen a su comuna asignada; no puede aprobar solicitudes de cancelación.</p>}
      <button type="button" className="ws-button ws-secondary" onClick={() => setSelected(null)}>Cerrar permisos</button>
    </Dialog>}
  </section>;
}
