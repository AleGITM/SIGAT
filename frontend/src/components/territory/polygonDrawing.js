import L from "leaflet";

// Píxeles CSS, independientes del zoom geográfico y del escalado de pantalla.
const closeDistance = 24;

// Geoman 2.20 comprueba el clic sin ajustar antes de leer el marcador ajustado.
// Sustituir solo los dos manejadores de entrada de este dibujo, sin alterar
// el prototipo ni la edición, los rectángulos o los círculos.
export function bindPolygonDrawing(map, layer, finish, reject) {
  const draw = map.pm.Draw.Polygon;
  const hint = L.tooltip({ direction: "top", offset: [0, -8], interactive: false })
    .setContent("Cerrar polígono");

  function preview(event) {
    const vertices = layer.getLatLngs();
    const first = vertices[0];
    if (vertices.length >= 3 && map.latLngToContainerPoint(first)
      .distanceTo(map.latLngToContainerPoint(event.latlng)) <= closeDistance) {
      // El origen tiene prioridad incluso si hay una frontera más cercana.
      draw._hintMarker.setLatLng(first);
      draw._handleSelfIntersection(true, first);
      hint.setLatLng(first).addTo(map);
      return first;
    }
    hint.remove();
    // Recalcular también al pulsar: en pantallas táctiles puede no haber mousemove.
    draw._syncHintMarker({ ...event });
    return draw._hintMarker.getLatLng();
  }

  function click(event) {
    const effective = preview(event);
    const vertices = layer.getLatLngs();
    if (vertices.length >= 3 && effective.equals(vertices[0])) {
      finish();
      return;
    }
    if (vertices.some((point) => point.equals(effective))) {
      reject("El vértice ya existe en este polígono.");
      return;
    }
    // _createVertex conserva la validación nativa de autointersecciones.
    const count = vertices.length;
    draw._createVertex({ ...event, latlng: effective });
    if (layer.getLatLngs().length === count && draw._doesSelfIntersect) {
      reject("El vértice no se añadió porque el nuevo lado cruza otro lado del polígono.");
    }
  }

  function hideHint() { hint.remove(); }
  map.off("mousemove", draw._syncHintMarker, draw);
  map.off("click", draw._createVertex, draw);
  map.on("mousemove", preview);
  map.on("click", click);
  map.on("mouseout zoomstart", hideHint);
  layer.on("pm:vertexremoved", hideHint);
  return () => {
    hideHint();
    layer.off("pm:vertexremoved", hideHint);
    map.off("mousemove", preview);
    map.off("click", click);
    map.off("mouseout zoomstart", hideHint);
  };
}
