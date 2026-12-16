import { useState } from "react";
import { Ban } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import CancellationDialog from "./Cancelaciones";
import ListadoGestion from "./ListadoGestion";
import { canAccessRecord } from "../../config/permissions";
import { useAuth } from "../../context/useAuth";
import { usePortfolio } from "../../context/portfolioState";
import { submitCreate, submitFunding } from "../../services/createOperation";
import { investmentFields } from "../../services/investments";
import { changePermission } from "../../services/requestRules";

export default function GestionRegistros({ kind }) {
  const { user } = useAuth();
  const { [kind]: records, areas, zonas, solicitudes, createRecord, createFundedProject, editProjectFunding, createRequest, portfolioLoading, portfolioError } = usePortfolio();
  const [params] = useSearchParams();
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState(null);
  const formalRequests = solicitudes.filter((request) => request.kind === kind && request.tipo !== "revision");
  const pending = new Set(formalRequests.filter((request) => request.estado === "Pendiente").map((request) => request.registroId));
  const latest = new Map(formalRequests.reverse().map((request) => [request.registroId, request]));

  const originReview = solicitudes.find((entry) => String(entry.id) === params.get("revisionOrigen")
    && entry.kind === kind && entry.tipo === "revision" && entry.estado === "Aprobada");

  function blocked(item) {
    if (item.estado === "Cancelado") return "Registro cancelado";
    if (pending.has(item.id)) return "Hay una solicitud pendiente";
    return "";
  }

  async function request(item, tipo, justificacion, draft) {
    const revisionOrigenId = tipo === "modificacion" && originReview?.registroId === item.id ? originReview.id : null;
    const { id } = await createRequest(kind, item, tipo, justificacion, draft, revisionOrigenId ? { revisionOrigenId } : {});
    setMessage(`Solicitud enviada a revisión administrativa. Folio #${id}.`);
  }

  return <ListadoGestion
    {...{ kind, records, areas, zonas, user, message, originReview }}
    loading={portfolioLoading} readError={portfolioError}
    onCreate={async (draft) => {
      const fields = investmentFields(kind, draft);
      const { existentes, nuevos } = draft.financiamiento;
      if (kind === "proyectos" && (existentes.length || nuevos.length)) {
        const body = { proyecto: fields, existentes, nuevos: nuevos.map(({ nombre, monto_asignado, fechaAsignacion }) =>
          ({ nombre: nombre.trim(), monto_asignado: Number(monto_asignado), fechaAsignacion })) };
        await submitFunding(user.id, null, body, (key) => createFundedProject(body, key));
      } else {
        await submitCreate(user.id, kind, fields, createRecord);
      }
      setMessage("Registro guardado.");
    }}
    onFundingChange={(project, body) => submitFunding(user.id, project.id, body,
      (key) => editProjectFunding(project.id, body, key))}
    onModify={(item, draft, reason) => request(item, "modificacion", reason, draft)}
    editBlockReason={blocked}
    renderStatus={(item) => {
      const entry = latest.get(item.id);
      return entry && <small><Link to={`/gestion/solicitudes?detalle=${entry.id}`}>Solicitud {entry.estado.toLowerCase()}</Link></small>;
    }}
    renderActions={(item, onOpen) => canAccessRecord(user, changePermission(kind, "cancelacion"), item) && (
      <button type="button" className="ws-button ws-danger" disabled={Boolean(blocked(item))} onClick={() => { onOpen?.(); setSelected(item); }}
        aria-haspopup="dialog" aria-label={`Solicitar cancelación de ${item.nombre}`}><Ban size={15} aria-hidden="true" />Solicitar cancelación</button>
    )}
  >
    {selected && <CancellationDialog record={selected} onClose={() => setSelected(null)} onSubmit={async (reason) => {
      await request(selected, "cancelacion", reason);
      setSelected(null);
    }} />}
  </ListadoGestion>;
}
