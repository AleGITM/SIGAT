import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import "./Solicitudes.css";

const priorityStyles = {
  Alta: { Icon: ArrowUp, tone: "high" },
  Media: { Icon: Minus, tone: "medium" },
  Baja: { Icon: ArrowDown, tone: "low" },
};

const stateStyles = { Pendiente: "pending", Aprobada: "approved", Rechazada: "rejected" };

export function RequestPriority({ value }) {
  const { Icon, tone } = priorityStyles[value];
  return <span className={`request-tag request-priority-${tone}`}><Icon size={14} aria-hidden="true" />Prioridad {value.toLowerCase()}</span>;
}

export function RequestState({ value }) {
  return <span className={`request-tag request-state-${stateStyles[value]}`}>{value}</span>;
}
