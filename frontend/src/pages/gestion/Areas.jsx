import { AreaLabel } from "../../components/areas/AreaIdentity";
import { useState } from "react";
import { usePortfolio } from "../../context/portfolioState";
import useSubmission from "../../hooks/useSubmission";
import useRouteFilters from "../../hooks/useRouteFilters";
import { normalizeText } from "../../utils/normalizeText";
import { Badge, DataTable, FilteredEmpty, Dialog, Filters, ModuleHeader } from "../../components/workspace/Workspace";

export default function Areas() {
  const data = usePortfolio();
  const { params, setFilter, clearFilters } = useRouteFilters("areas");
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState("");
  const { busy, error, submit } = useSubmission();
  const rows = data.areas.filter((area) => normalizeText(`${area.nombre} ${area.subareas.map((sub) => sub.nombre).join(" ")}`).includes(normalizeText(params.get("buscar"))) && (!params.get("estado") || String(area.activa) === params.get("estado")));
  const close = () => { if (!busy) setSelected(null); };
  return <section className="sigat-workspace">
    <ModuleHeader eyebrow="Administración" title="Áreas y subáreas" description="Ocho áreas principales comunes a recursos y proyectos. Sus nombres y colores se mantienen fijos." />
    <p className="ws-note">Las subáreas son un catálogo controlado y provisional, pendiente de validar con los datasets. Desactivar un área para nuevas asignaciones conserva sus referencias históricas.</p>
    {message && <p className="ws-feedback" role="status">{message}</p>}
    <Filters {...{ params, setFilter, clearFilters }} searchLabel="Buscar área o subárea" fields={[{ name: "estado", label: "Estado", options: [{ value: "true", label: "Activas" }, { value: "false", label: "Inactivas" }] }]} />
    <DataTable rows={rows} empty={<FilteredEmpty onClear={clearFilters} />} caption="Catálogo de ocho áreas y sus subáreas" columns={[
      { label: "Área", render: (area) => <AreaLabel areas={data.areas} id={area.id} /> },
      { label: "Subáreas provisionales", render: (area) => <ul className="ws-subareas-list">{area.subareas.map((sub) => <li key={sub.id}>{sub.nombre}{!sub.activa && " · Inactiva"}</li>)}</ul> },
      { label: "Estado", render: (area) => <Badge value={area.activa ? "Activa" : "Inactiva"} /> },
      { label: "Disponibilidad", render: (area) => <button type="button" className="ws-button ws-secondary" onClick={() => setSelected(area)} aria-haspopup="dialog">{area.activa ? "Desactivar para nuevas asignaciones" : "Reactivar"}</button> },
    ]} />
    {selected && <Dialog title={`${selected.activa ? "Desactivar" : "Reactivar"} área`} onClose={close}>
      <p className="ws-note"><strong>{selected.nombre}</strong>: se conservarán los registros y sus asignaciones. Solo cambiará su disponibilidad para nuevas asignaciones locales.</p>
      {error && <p role="alert" className="ws-error">{error}</p>}
      <div className="ws-form-footer"><button type="button" className="ws-button ws-secondary" onClick={close} disabled={busy}>Volver</button><button type="button" className="ws-button" disabled={busy} onClick={() => submit(async () => {
        await data.setAreaActive(selected.id, !selected.activa);
        setMessage("Disponibilidad actualizada.");
        setSelected(null);
      })}>{busy ? "Guardando…" : "Confirmar cambio"}</button></div>
    </Dialog>}
  </section>;
}
