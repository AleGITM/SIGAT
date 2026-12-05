import { createPath, Link, useLocation } from "react-router-dom";
import { ChartNoAxesCombined } from "lucide-react";
import { dashboardLink } from "../../utils/dashboardLink";

export default function MapDashboardLink({ filters, children }) {
  const mapOrigin = createPath(useLocation());
  return <Link className="ws-button ws-secondary" id="open-territorial-dashboard" data-restore-focus to={dashboardLink(filters)}
    state={{ mapOrigin, rememberFilters: false }}>
    <ChartNoAxesCombined size={16} aria-hidden="true" />{children}
  </Link>;
}
