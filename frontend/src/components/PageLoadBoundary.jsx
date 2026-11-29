import { Component, Suspense } from "react";

export default class PageLoadBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <div className="page-load-status">
        <p role="alert">No se pudo cargar esta página.</p>
        <button type="button" onClick={() => window.location.reload()}>Recargar página</button>
      </div>;
    }

    return <Suspense fallback={<p className="page-load-status" role="status">Cargando página…</p>}>
      {this.props.children}
    </Suspense>;
  }
}
