import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBlocker } from "react-router-dom";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { Circle, Pentagon, RectangleHorizontal } from "lucide-react";
import { bindPolygonDrawing } from "./polygonDrawing";
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import { isSavedPolygon } from "../../services/savedPolygons";
import { spatialColor } from "../../services/spatialColors";
import { geospatial } from "../../services/geospatial";
import { circlePolygon } from "../../utils/geometry";
import { analysisStore, checkTemporaryGeometry } from "../../services/analysisStore";

L.PM.setOptIn(true);

const zoneStyle = { color: "#965d22", weight: 2, fillColor: "#e8a45a", fillOpacity: 0.15 };
const selectedStyle = { color: "#894214", weight: 4, fillColor: "#e8a45a", fillOpacity: 0.33 };
const polygonOptions = { ...zoneStyle, className: "territorial-drawn-area", pmIgnore: false, bubblingMouseEvents: false };
const latLngs = (geometry) => L.GeoJSON.coordsToLatLngs(geometry.coordinates, 1);
const draftGeometry = (layer) => L.polygon(layer.getLatLngs()).toGeoJSON().geometry;
const drawLabels = { Rectangle: "Rectángulo", Circle: "Círculo", Polygon: "Polígono" };
const drawIcons = { Rectangle: RectangleHorizontal, Circle, Polygon: Pentagon };
const drawInstructions = {
  Rectangle: "Marca dos esquinas opuestas.",
  Circle: "Marca el centro y después un punto del borde.",
};
const idle = { mode: "consulta", count: 0, canUndo: false };

function SavedDraftGuard() {
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    currentLocation.pathname !== nextLocation.pathname
    || new URLSearchParams(nextLocation.search).get("modo") !== "analizar");
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm("¿Descartar los cambios de geometría sin guardar?")) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  useEffect(() => {
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  return null;
}

export default function TemporaryZones({ zones, coloredZones, selectedId, controls, active, snapOfficial, onOfficialSnapChange, comparisonColors, onSelect, onUpdateSaved, onSavedEditChange }) {
  const map = useMap();
  const registry = useRef(null);
  const keyboardAction = useRef(null);
  const cancelButton = useRef(null);
  const selectZone = useEffectEvent((id) => { if (active) onSelect(id); });
  const persistSaved = useEffectEvent(onUpdateSaved);
  const informSavedEdit = useEffectEvent(onSavedEditChange);
  const [message, notifyError] = useState("");
  const [tool, setTool] = useState(idle);
  const [snap, setSnap] = useState(false);
  const [validating, setValidating] = useState(false);
  const personalSnapping = useEffectEvent(() => snap);
  const selected = zones.find(({ id }) => id === selectedId);

  useEffect(() => {
    const group = L.featureGroup().addTo(map);
    const layers = new Map();
    let draft = null;
    let drawingShape = null;
    let drawSnapping = false;
    let edit = null;
    let rejection = "";
    let nativeFinish = false;
    let pending = null;

    function abortValidation() {
      if (!pending) return;
      pending.abort();
      pending = null;
      setValidating(false);
    }

    function rejectVertex(message) {
      rejection = message;
      notifyError(message);
    }

    function rejectEdit() {
      clearVertex();
      setTool((current) => ({ ...current, canRemove: false }));
      rejectVertex("El vértice volvió a su posición anterior porque los lados del polígono se cruzaban.");
    }

    let unbindDrawing;
    function finishPolygon() {
      if (!draft || draft.getLatLngs().length < 3 || pending) return;
      // Un intento rechazado no forma parte del anillo. Validar de nuevo el
      // cierre real con los vértices aceptados, también al pulsar el origen.
      rejection = "";
      notifyError("");
      saveDrawing(draftGeometry(draft));
    }

    async function confirm(geometry, onSave, replacedId, savedZone = false) {
      if (pending) return;
      if (rejection) { notifyError(rejection); return; }
      let controller;
      try {
        checkTemporaryGeometry(geometry, savedZone ? [] : analysisStore.getSnapshot().zones, replacedId);
        controller = new AbortController();
        pending = controller;
        setValidating(true);
        if (!savedZone) await geospatial.measureArea([geometry], controller.signal);
        if (!controller.signal.aborted && !rejection) await onSave(controller.signal);
      } catch (error) {
        if (!controller?.signal.aborted) notifyError(error.message);
      } finally {
        if (controller && pending === controller) {
          pending = null;
          setValidating(false);
        }
      }
    }
    map.pm.setLang("es");
    map.pm.setGlobalOptions({ layerGroup: group, allowSelfIntersection: false, pathOptions: polygonOptions });

    function setDrawing(active) {
      layers.forEach(({ layer }) => { layer.options.bubblingMouseEvents = active; });
    }

    function add(zone) {
      const layer = L.polygon(latLngs(zone.geometry), polygonOptions);
      layer.options.bubblingMouseEvents = Boolean(draft);
      layer.options.snapIgnore = !personalSnapping();
      const entry = { layer, geometry: zone.geometry, zone };
      const select = () => { if (!draft && !edit) selectZone(zone.id); };
      layer.on("click", select);
      entry.dispose = () => {
        layer.off("click", select);
        group.removeLayer(layer);
        layers.delete(zone.id);
      };
      layers.set(zone.id, entry);
      group.addLayer(layer);
      return entry;
    }

    function updateDrawing({ marker, type } = {}) {
      abortValidation();
      rejection = "";
      notifyError("");
      // Cerrar sobre el primer nodo pasa por la misma confirmación que el botón.
      if (type === "pm:vertexadded" && marker && draft.getLatLngs().length === 1) {
        marker.off("click", map.pm.Draw.Polygon._finishShape, map.pm.Draw.Polygon);
        const layer = draft;
        marker.on("click", () => {
          if (draft === layer) finishPolygon();
        });
      }
      setTool({ mode: "dibujo", shape: drawingShape, count: draft.getLatLngs().length, canUndo: draft.getLatLngs().length > 0 });
    }
    const drawStart = ({ shape, workingLayer }) => {
      draft = workingLayer;
      drawingShape = shape;
      setDrawing(true);
      if (shape === "Polygon") {
        unbindDrawing = bindPolygonDrawing(map, draft, finishPolygon, rejectVertex);
        draft.on("pm:vertexadded pm:vertexremoved", updateDrawing);
        updateDrawing();
      } else setTool({ ...idle, mode: "dibujo", shape });
    };
    const drawEnd = () => {
      unbindDrawing?.();
      unbindDrawing = null;
      draft?.off("pm:vertexadded pm:vertexremoved", updateDrawing);
      draft = null;
      drawingShape = null;
      rejection = "";
      if (!nativeFinish) {
        abortValidation();
        notifyError("");
      }
      nativeFinish = false;
      setDrawing(false);
      setTool(idle);
    };
    function saveDrawing(geometry, name) {
      void confirm(geometry, () => {
        const zone = analysisStore.add(geometry, name);
        add(zone);
        stop();
        selectZone(zone.id);
      });
    }
    const create = ({ layer, shape }) => {
      group.removeLayer(layer);
      if (!draft || rejection || pending) return;
      nativeFinish = true;
      if (shape === "Circle") {
        const { lat, lng } = layer.getLatLng();
        const radius = layer.getRadius();
        if (radius <= 0) { notifyError("El círculo necesita un radio mayor que cero."); return; }
        saveDrawing(circlePolygon([lng, lat], radius), "Círculo temporal");
      } else saveDrawing(layer.toGeoJSON().geometry, shape === "Rectangle" ? "Rectángulo temporal" : undefined);
    };

    function clearVertex() {
      edit.vertex?.getElement()?.classList.remove("polygon-vertex-selected");
      edit.vertex = null;
    }

    function selectVertex({ markerEvent }) {
      clearVertex();
      const marker = markerEvent.target;
      const point = marker.getLatLng();
      const ring = edit.layer.getLatLngs().find((vertices) => vertices.some((vertex) => vertex.equals(point)));
      edit.vertex = marker;
      marker.getElement()?.classList.add("polygon-vertex-selected");
      setTool({ mode: "edicion", saved: Boolean(edit.zone), canUndo: edit.history.length > 1, canRemove: (ring?.length ?? 0) > 3 });
    }

    function updateEdit() {
      clearVertex();
      abortValidation();
      rejection = "";
      notifyError("");
      const geometry = edit.layer.toGeoJSON().geometry;
      if (JSON.stringify(geometry) === JSON.stringify(edit.history.at(-1))) return;
      edit.history.push(geometry);
      setTool({ mode: "edicion", saved: Boolean(edit.zone), canUndo: true });
    }

    function stop(restore = true) {
      abortValidation();
      rejection = "";
      if (draft) map.pm.disableDraw(drawingShape);
      if (edit) {
        const { layer, history } = edit;
        clearVertex();
        layer.off("pm:edit", updateEdit);
        layer.off("pm:vertexclick", selectVertex);
        layer.off("pm:layerreset", rejectEdit);
        layer.off("pm:markerdragstart", abortValidation);
        layer.pm.disable();
        if (restore) layer.setLatLngs(latLngs(history[0]));
        edit = null;
      }
      setTool(idle);
      notifyError("");
    }

    registry.current = {
      layers, add, stop,
      isEditing: (id) => edit?.id === id,
      cancel() {
        if (edit?.zone && edit.history.length > 1 && !window.confirm("¿Descartar los cambios de geometría sin guardar?")) return;
        stop();
      },
      startDraw(shape, snappable) {
        stop();
        drawSnapping = snappable;
        map.pm.enableDraw(shape, { snappable, tooltips: false, continueDrawing: false });
      },
      startEdit(id, snappable) {
        const entry = layers.get(id);
        if (!entry) return;
        stop();
        edit = { id, zone: isSavedPolygon(id) ? entry.zone : null, layer: entry.layer, history: [entry.geometry], options: {
          snappable, allowSelfIntersection: false, removeLayerBelowMinVertexCount: false,
        } };
        edit.layer.on("pm:edit", updateEdit);
        edit.layer.on("pm:vertexclick", selectVertex);
        edit.layer.on("pm:layerreset", rejectEdit);
        edit.layer.on("pm:markerdragstart", abortValidation);
        edit.layer.pm.enable(edit.options);
        setTool({ mode: "edicion", saved: Boolean(edit.zone), canUndo: false });
      },
      removeVertex() {
        edit?.vertex?.fire("contextmenu");
      },
      undo() {
        abortValidation();
        rejection = "";
        notifyError("");
        if (draft) {
          if (draft.getLatLngs().length === 1) {
            map.pm.disableDraw();
            map.pm.enableDraw("Polygon", { snappable: drawSnapping, tooltips: false, continueDrawing: false });
          } else {
            // Geoman usa este método en su propia acción «Eliminar último vértice».
            map.pm.Draw.Polygon._removeLastVertex();
          }
          return;
        }
        if (!edit || edit.history.length < 2) return;
        clearVertex();
        edit.history.pop();
        edit.layer.pm.disable();
        edit.layer.setLatLngs(latLngs(edit.history.at(-1)));
        edit.layer.pm.enable(edit.options);
        setTool({ mode: "edicion", saved: Boolean(edit.zone), canUndo: edit.history.length > 1 });
        notifyError("");
      },
      finish() {
        if (draft) {
          if (rejection) {
            // Evitar cerrar accidentalmente un triángulo tras rechazar la cuarta esquina.
            notifyError(`${rejection} Para cerrar con los ${draft.getLatLngs().length} vértices aceptados, pulsa de nuevo «Finalizar dibujo».`);
            rejection = "";
            return;
          }
          finishPolygon();
          return;
        }
        if (!edit) return;
        const { id, layer, zone } = edit;
        const geometry = layer.toGeoJSON().geometry;
        void confirm(geometry, async (signal) => {
          if (zone) {
            await persistSaved(zone, geometry, signal);
            if (signal.aborted) return;
          } else analysisStore.update(id, geometry);
          stop(false);
        }, id, Boolean(zone));
      },
      remove(id) {
        if (edit?.id === id) stop();
        layers.get(id)?.dispose();
      },
    };
    map.on("pm:drawstart", drawStart);
    map.on("pm:drawend", drawEnd);
    map.on("pm:create", create);
    return () => {
      pending?.abort();
      unbindDrawing?.();
      map.off("pm:drawstart", drawStart);
      map.off("pm:drawend", drawEnd);
      map.off("pm:create", create);
      if (draft) map.pm.disableDraw(drawingShape);
      if (edit) edit.layer.pm.disable();
      layers.forEach(({ dispose }) => dispose());
      map.removeLayer(group);
      registry.current = null;
    };
  }, [map]);

  useEffect(() => {
    const { layers, add, remove, isEditing } = registry.current;
    const remaining = new Set(zones.map(({ id }) => id));
    layers.forEach((_entry, id) => { if (!remaining.has(id)) remove(id); });
    for (const zone of zones) {
      const entry = layers.get(zone.id) ?? add(zone);
      entry.zone = zone;
      if (entry.geometry !== zone.geometry && !isEditing(zone.id)) {
        entry.layer.setLatLngs(latLngs(zone.geometry));
        entry.geometry = zone.geometry;
      }
      const style = zone.id === selectedId ? selectedStyle : zoneStyle;
      const savedStyle = isSavedPolygon(zone.id) ? { color: zone.color, fillColor: zone.color,
        fillOpacity: 1 - zone.transparencia / 100, dashArray: "6 4" } : { dashArray: null, fillOpacity: coloredZones.has(zone.id) ? 0 : style.fillOpacity };
      const color = zone.color ?? spatialColor(zone.id);
      entry.layer.setStyle(comparisonColors || coloredZones.has(zone.id) ? { ...style, ...savedStyle, color, fillColor: color } : { ...style, ...savedStyle });
      if (zone.id === selectedId) entry.layer.bringToFront();
    }
  }, [zones, selectedId, comparisonColors, coloredZones]);

  useEffect(() => {
    registry.current.layers.forEach(({ layer }) => { layer.options.snapIgnore = !snap; });
  }, [snap]);

  useEffect(() => {
    informSavedEdit(Boolean(tool.saved), Boolean(tool.saved && tool.canUndo), Boolean(tool.saved && validating));
  }, [tool.saved, tool.canUndo, validating]);

  useEffect(() => () => { informSavedEdit(false, false, false); }, []);

  useEffect(() => {
    if (!active) registry.current?.stop();
  }, [active]);

  useEffect(() => {
    if (tool.mode === "consulta" || !active || validating && tool.saved) return;
    const cancel = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      registry.current.cancel();
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [tool.mode, tool.saved, active, validating]);

  // Los botones de inicio se desmontan mientras se dibuja o edita.
  useLayoutEffect(() => {
    if (!active || !controls) {
      keyboardAction.current = null;
      return;
    }
    if (!keyboardAction.current) return;
    if (tool.mode !== "consulta") {
      cancelButton.current?.focus();
      return;
    }
    if (document.activeElement === document.body || controls.contains(document.activeElement)) {
      controls.querySelector(`[data-action="${keyboardAction.current}"]`)?.focus();
    }
    keyboardAction.current = null;
  }, [active, controls, tool.mode]);

  if (!controls || !active) return null;
  const drawing = tool.mode === "dibujo";
  const editing = tool.mode === "edicion";
  const drawingPolygon = drawing && tool.shape === "Polygon";
  return createPortal(<div role="group" className="polygon-controls" data-editing={editing || undefined} aria-label="Dibujo y edición de polígonos">
    <div className="polygon-state" role="status">
      {drawingPolygon ? `Dibujo · ${tool.count} ${tool.count === 1 ? "vértice" : "vértices"}`
        : drawing ? `${drawLabels[tool.shape]} · ${drawInstructions[tool.shape]}` : editing ? "Edición de vértices" : "Polígonos temporales"}
    </div>
    {tool.saved && tool.canUndo && <p className="ws-note">Geometría sin guardar.</p>}
    {tool.saved && tool.canUndo && <SavedDraftGuard />}
    <div className="ws-actions">
      {tool.mode === "consulta" && validating ? <>
        <span role="status">Validando…</span>
        <button type="button" className="ws-button ws-secondary" onClick={() => registry.current.cancel()}>Cancelar validación</button>
      </> : tool.mode === "consulta" ? <>
        {Object.entries(drawLabels).map(([shape, label]) => {
          const Icon = drawIcons[shape];
          return <button key={shape} type="button" className="ws-button ws-secondary polygon-draw"
            data-action={shape} onClick={(event) => {
              keyboardAction.current = event.detail === 0 ? shape : null;
              registry.current.startDraw(shape, snap || snapOfficial);
            }}><Icon size={16} aria-hidden="true" />Dibujar {label.toLowerCase()}</button>;
        })}
        <details className="polygon-advanced" open={snap || snapOfficial || undefined}>
          <summary>Opciones avanzadas</summary>
          <div className="ws-actions">
            <button type="button" className="ws-button ws-secondary" disabled={!selected}
              data-action="edit" onClick={(event) => {
                keyboardAction.current = event.detail === 0 ? "edit" : null;
                registry.current.startEdit(selected.id, snap || snapOfficial);
              }}>Editar polígono enfocado</button>
            <label className="polygon-snap"><input type="checkbox" checked={snap} onChange={(event) => setSnap(event.target.checked)} /> Ajustar vértices a trazados</label>
            <label className="polygon-snap"><input type="checkbox" checked={snapOfficial} onChange={(event) => onOfficialSnapChange(event.target.checked)} /> Ajustar a límites oficiales</label>
          </div>
        </details>
      </> : <>
        {(editing || drawingPolygon) && <><button type="button" className="ws-button" disabled={validating || (drawing && tool.count < 3)} onClick={() => registry.current.finish()}>
          {validating ? "Validando…" : editing ? "Confirmar edición" : "Finalizar dibujo"}
        </button>
        <button type="button" className="ws-button ws-secondary" disabled={validating || !tool.canUndo} onClick={() => registry.current.undo()}>
          {editing ? "Deshacer cambio" : "Quitar último vértice"}
        </button></>}
        {editing && <button type="button" className="ws-button ws-secondary" disabled={!tool.canRemove}
          onClick={() => registry.current.removeVertex()}>Quitar vértice seleccionado</button>}
        <button ref={cancelButton} type="button" className="ws-button ws-secondary" disabled={Boolean(validating && tool.saved)} onClick={() => registry.current.cancel()}>
          {editing ? "Cancelar edición" : "Cancelar dibujo"}
        </button>
      </>}
    </div>
    {message && <p className="ws-error polygon-message" role="alert">{message}</p>}
  </div>, controls);
}
