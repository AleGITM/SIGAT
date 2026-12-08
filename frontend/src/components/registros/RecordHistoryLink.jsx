import { Link } from "react-router-dom";
import { canAccessRecord, hasPermission, PERMISSIONS as P } from "../../config/permissions";
import { changePermission } from "../../services/requestRules";

export default function RecordHistoryLink({ user, kind, item }) {
  if (!hasPermission(user, P.VIEW_HISTORY) || !canAccessRecord(user, changePermission(kind, "modificacion"), item)) return null;
  return <Link className="ws-button ws-secondary" to={`/gestion/historial?kind=${kind}&registro=${item.id}`}>Ver historial de este registro</Link>;
}
