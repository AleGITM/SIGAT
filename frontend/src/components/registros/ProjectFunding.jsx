import { memo, useState } from "react";
import { usePortfolio } from "../../context/portfolioState";
import useSubmission from "../../hooks/useSubmission";
import { communeName } from "../../data/territory";
import { fundingCoverage, projectFundingRows } from "../../services/projectFunding";
import { money } from "../../utils/format";
import { DataTable } from "../workspace/Workspace";
import { ExistingFundingResources } from "./ProjectFundingFields";

export const ProjectFundingTable = memo(function ProjectFundingTable({ projects, data }) {
  if (!projects.length) return null;
  return <section className="ws-section">
    <h2>Financiamiento por proyecto</h2>
    <p className="ws-note">La cobertura acumulada considera todos los recursos vigentes vinculados al proyecto, incluso los asignados fuera del período o de la selección.</p>
    <DataTable rows={projectFundingRows(projects, data)} pageSize={15} caption="Presupuesto y financiamiento asociado por proyecto" columns={[
      { label: "Proyecto", render: (row) => <><strong>{row.nombre}</strong><small>#{row.id} · {communeName(row.comunaId)}</small></> },
      { label: "Presupuesto", numeric: true, render: (row) => money.format(row.presupuesto) },
      { label: "Financiamiento acumulado", numeric: true, render: (row) => money.format(row.asignado) },
      { label: "Financiamiento pendiente", numeric: true, render: (row) => money.format(row.pendiente) },
      { label: "Cobertura", numeric: true, render: fundingCoverage },
    ]} />
  </section>;
}, (a, b) => a.data.recursos === b.data.recursos && a.data.vinculosFinanciamiento === b.data.vinculosFinanciamiento
  && a.projects.length === b.projects.length && a.projects.every((project, index) => project === b.projects[index]));

export function ProjectFundingDetail({ project }) {
  const data = usePortfolio();
  const [row] = projectFundingRows([project], data);
  return <section>
    <h3>Financiamiento del proyecto</h3>
    <dl className="ws-details">
      <dt>Recursos asociados vigentes</dt><dd>{money.format(row.asignado)}</dd>
      <dt>Financiamiento pendiente</dt><dd>{money.format(row.pendiente)}</dd>
      <dt>Cobertura</dt><dd>{fundingCoverage(row)}</dd>
    </dl>
    {row.asociados.length ? <ul className="ws-funding-list">{row.asociados.map((resource) =>
      <li key={resource.id}>#{resource.id} · {resource.nombre} · {money.format(resource.monto_asignado)}
        {resource.estado === "Cancelado" && " · Cancelado"}</li>
    )}</ul> : <p className="ws-note">Todavía no hay recursos asociados.</p>}
  </section>;
}

export function ManageProjectFunding({ project, onSave }) {
  const data = usePortfolio();
  const [open, setOpen] = useState(false);
  const [agregar, setAgregar] = useState([]);
  const [retirar, setRetirar] = useState([]);
  const [message, setMessage] = useState("");
  const { busy, error, unconfirmed, submit } = useSubmission();
  const [{ asociados }] = projectFundingRows([project], data);

  if (!open) return <>
    <button type="button" className="ws-button ws-secondary" onClick={() => { setOpen(true); setMessage(""); }}>Gestionar financiamiento</button>
    {message && <p role="status">{message}</p>}
  </>;

  return <form className="ws-form" onSubmit={(event) => {
    event.preventDefault();
    void submit(async () => {
      await onSave({ agregar, retirar });
      setAgregar([]);
      setRetirar([]);
      setOpen(false);
      setMessage("Vínculos de financiamiento actualizados.");
    });
  }}>
    <fieldset className="ws-form-group ws-full" disabled={busy || unconfirmed}>
      <legend>Gestionar financiamiento</legend>
      <ExistingFundingResources project={project} selected={agregar} onChange={setAgregar} />
      {asociados.map((resource) => <label className="ws-checkbox ws-full" key={resource.id}>
        <input type="checkbox" checked={retirar.includes(resource.id)} onChange={(event) =>
          setRetirar(event.target.checked ? [...retirar, resource.id] : retirar.filter((id) => id !== resource.id))} />
        Retirar vínculo de #{resource.id} · {resource.nombre}
      </label>)}
    </fieldset>
    {error && <p role="alert" className="ws-error ws-full">{error}</p>}
    <div className="ws-form-footer ws-full">
      <button className="ws-button ws-secondary" disabled={busy || unconfirmed} type="button" onClick={() => {
        setAgregar([]); setRetirar([]); setOpen(false);
      }}>Cancelar cambios</button>
      <button className="ws-button" disabled={busy || (!agregar.length && !retirar.length)} type="submit">
        {unconfirmed ? "Recuperar confirmación" : "Guardar vínculos"}
      </button>
    </div>
  </form>;
}
