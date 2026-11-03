
import { useEffect, useState } from "react";
import { getDashboard } from "../services/mockApi";

const formatoCLP = new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
});

export default function Dashboard() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let activo = true;

    getDashboard()
      .then((resultado) => {
        if (activo) setDatos(resultado);
      })
      .catch(() => {
        if (activo) {
          setError("No se pudieron cargar las métricas.");
        }
      });

    return () => {
      activo = false;
    };
  }, []);

  return (
    <section className="dashboard-page">
      <div className="page-heading">
        <div>
          <h1>Dashboard</h1>
          <p>Resumen de recursos territoriales de SIGAT.</p>
        </div>
      </div>

      <p className="demo-notice">
        Datos temporales utilizados exclusivamente para demostración.
      </p>

      {error && <p role="alert">{error}</p>}

      {!datos && !error && <p>Cargando métricas...</p>}

      {datos && (
        <div className="metric-grid">
          <article className="metric-card">
            <span>Recursos registrados</span>
            <strong>{datos.total_recursos}</strong>
          </article>

          <article className="metric-card">
            <span>Zonas registradas</span>
            <strong>{datos.total_zonas}</strong>
          </article>

          <article className="metric-card">
            <span>Monto total asignado</span>
            <strong>{formatoCLP.format(datos.monto_total)}</strong>
          </article>
        </div>
      )}
    </section>
  );
}
