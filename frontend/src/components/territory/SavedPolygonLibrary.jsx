import { useRef, useState } from "react";
import FormDialog from "../workspace/FormDialog";
import { Dialog } from "../workspace/Workspace";
import useSubmission from "../../hooks/useSubmission";
import { savedPolygons } from "../../services/savedPolygons";
import { normalizeText } from "../../utils/normalizeText";
import "./SavedPolygonLibrary.css";

const defaultColor = "#965d22";

function PolygonForm({ action, record, onClose, onSaved }) {
  const duplicate = action === "duplicate";
  const editing = action === "edit";
  const initial = {
    nombre: duplicate ? `Copia de ${record.nombre}`.slice(0, 100).trimEnd() : record.nombre,
    descripcion: record.descripcion ?? "",
    color: record.color ?? defaultColor,
    transparencia: record.transparencia ?? 70,
  };
  const [form, setForm] = useState(initial);
  const requestId = useRef(null);
  const { busy, error, submit } = useSubmission();
  const dirty = Object.keys(initial).some((key) => initial[key] !== form[key]);
  const set = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));
  const title = editing ? "Editar propiedades" : duplicate ? "Duplicar polígono" : "Guardar polígono temporal";
  return <FormDialog title={title} dirty={dirty || busy} onClose={() => { if (!busy) onClose(); }}>{(dismiss) =>
    <form className="ws-form" onSubmit={(event) => {
      event.preventDefault();
      void submit(async () => {
        let saved;
        if (editing) saved = await savedPolygons.update(record, form);
        else {
          const source = duplicate ? await savedPolygons.read(record.id) : record;
          requestId.current ??= crypto.randomUUID();
          saved = await savedPolygons.create({ id: requestId.current, ...form, geometry: source.geometry });
        }
        onSaved(saved);
      });
    }}>
      <label className="ws-full">Nombre<input required maxLength={100} value={form.nombre} disabled={busy}
        onChange={(event) => set("nombre", event.target.value)} /></label>
      <label className="ws-full">Descripción<textarea maxLength={1000} value={form.descripcion} disabled={busy}
        onChange={(event) => set("descripcion", event.target.value)} /></label>
      <label>Color<input type="color" value={form.color} disabled={busy} onChange={(event) => set("color", event.target.value)} /></label>
      <label>Transparencia · {form.transparencia} %
        <input type="range" min={0} max={100} value={form.transparencia} disabled={busy}
          onChange={(event) => set("transparencia", Number(event.target.value))} />
      </label>
      {dirty && <p className="ws-note ws-full">Hay cambios sin guardar.</p>}
      {error && <p className="ws-error ws-full" role="alert">{error}</p>}
      <div className="ws-form-footer ws-full">
        <button type="button" className="ws-button ws-secondary" onClick={dismiss} disabled={busy}>Volver</button>
        <button type="submit" className="ws-button" disabled={busy || !form.nombre.trim() || editing && !dirty}>
          {busy ? "Guardando…" : title}
        </button>
      </div>
    </form>
  }</FormDialog>;
}

function DeletePolygon({ record, onClose, onDeleted }) {
  const { busy, error, submit } = useSubmission();
  return <Dialog title="Eliminar polígono guardado" onClose={() => { if (!busy) onClose(); }}>
    <p>Se eliminará permanentemente «{record.nombre}».</p>
    {error && <p className="ws-error" role="alert">{error}</p>}
    <div className="ws-actions">
      <button type="button" className="ws-button ws-secondary" disabled={busy} onClick={onClose}>Volver</button>
      <button type="button" className="ws-button ws-danger" disabled={busy} onClick={() => void submit(async () => {
        await savedPolygons.remove(record);
        onDeleted(record);
      })}>Eliminar permanentemente</button>
    </div>
  </Dialog>;
}

export default function SavedPolygonLibrary({ library, user, zones, action, setAction, onLoad, onSaved, onDeleted, refresh, locked }) {
  const [search, setSearch] = useState("");
  const activeIds = new Set(zones.map(({ id }) => id));
  const query = normalizeText(search);
  const rows = library.rows.filter(({ nombre }) => normalizeText(nombre).includes(query));
  return <>
    <details className="saved-polygon-library">
      <summary>Polígonos guardados</summary>
      <label>Buscar por nombre<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      {library.loading && <p role="status">Cargando polígonos…</p>}
      {library.error && <p role="alert">{library.error} <button type="button" className="ws-text-button" onClick={refresh}>Reintentar</button></p>}
      {!library.loading && !library.error && rows.length === 0 && <p className="ws-note">
        {query ? "No hay polígonos que coincidan con la búsqueda." : "Todavía no hay polígonos guardados."}
      </p>}
      <ul>{rows.map((record) => <li key={record.id}>
        <strong><span className="saved-polygon-color" style={{ backgroundColor: record.color }} aria-hidden="true" />{record.nombre}</strong>
        {record.propietario.id !== user.id && <small>Propietario · {record.propietario.nombre}</small>}
        <div className="ws-actions">
          <button className="ws-button ws-secondary" type="button" onClick={() => onLoad(record.id)} disabled={locked || activeIds.has(record.id)}>
            {activeIds.has(record.id) ? "En el mapa" : "Cargar"}
          </button>
          <button className="ws-button ws-secondary" type="button" disabled={locked} onClick={() => setAction({ type: "edit", record })}>Propiedades</button>
          <button className="ws-button ws-secondary" type="button" disabled={locked} onClick={() => setAction({ type: "duplicate", record })}>Duplicar</button>
          <button className="ws-button ws-danger" type="button" disabled={locked} onClick={() => setAction({ type: "delete", record })}>Eliminar</button>
        </div>
      </li>)}</ul>
    </details>
    {action?.type === "delete" ? <DeletePolygon record={action.record} onClose={() => setAction(null)} onDeleted={onDeleted} />
      : action && <PolygonForm action={action.type} record={action.record} onClose={() => setAction(null)} onSaved={onSaved} />}
  </>;
}
