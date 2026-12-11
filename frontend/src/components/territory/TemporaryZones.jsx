import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import { spatialColor } from "../../services/spatialColors";
import { geospatial } from "../../services/geospatial";
import { analysisStore, checkTemporaryGeometry } from "../../services/analysisStore";

L.PM.setOptIn(true);

const zoneStyle = { color: "#965d22", weight: 2, fillColor: "#e8a45a", fillOpacity: 0.15 };
const selectedStyle = { color: "#894214", weight: 4, fillColor: "#e8a45a", fillOpacity: 0.33 };
const polygonOptions = { ...zoneStyle, pmIgnore: false, bubblingMouseEvents: false };
const latLngs = (geometry) => L.GeoJSON.coordsToLatLngs(geometry.coordinates, 1);
const draftGeometry = (layer) => L.polygon(layer.getLatLngs()).toGeoJSON().geometry;
const idle = { mode: "consulta", count: 0, canUndo: false };

export default function TemporaryZones({ zones, selectedId, controls, active, comparisonColors, onSelect }) {
  const map = useMap();
  const registry = useRef(null);
  const selectZone = useEffectEvent((id) => { if (active) onSelect(id); });
  const [message, notifyError] = useState("");
  const [tool, setTool] = useState(idle);
  const [snap, setSnap] = useState(false);
  const [validating, setValidating] = useState(false);
  const selected = zones.find(({ id }) => id === selectedId);

  useEffect(() => {
    const group = L.featureGroup().addTo(map);
    const layers = new Map();
    let draft = null;
    let drawSnapping = false;
    let edit = null;
    let rejected = false;
    let pending = null;

    function abortValidation() {
      if (!pending) return;
      pending.abort();
      pending = null;
      setValidating(false);
    }

    function rejectVertex() {
      rejected = true;
      notifyError("El vértice no se añadió o se restituyó para proteger la geometría. Corrige el trazado o deshaz el último cambio.");
    }

    function checkClick() {
      if (!draft) return;
      const layer = draft;
      const count = draft.getLatLngs().length;
      queueMicrotask(() => {
        if (draft === layer && draft.getLatLngs().length === count) rejectVertex();
      });
    }

    async function confirm(geometry, onSave, replacedId) {
      if (pending) return;
      if (rejected) { rejectVertex(); return; }
      let controller;
      try {
        checkTemporaryGeometry(geometry, analysisStore.getSnapshot().zones, replacedId);
        controller = new AbortController();
        pending = controller;
        setValidating(true);
        await geospatial.measureArea([geometry], controller.signal);
        if (!controller.signal.aborted && !rejected) onSave();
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
      const entry = { layer, geometry: zone.geometry };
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
      rejected = false;
      notifyError("");
      // Cerrar sobre el primer nodo pasa por la misma confirmación que el botón.
      if (type === "pm:vertexadded" && marker && draft.getLatLngs().length === 1) {
        marker.off("click");
        marker.on("click", () => saveDrawing(draftGeometry(draft)));
      }
      setTool({ mode: "dibujo", count: draft.getLatLngs().length, canUndo: draft.getLatLngs().length > 0 });
    }
    const drawStart = ({ workingLayer }) => {
      draft = workingLayer;
      setDrawing(true);
      draft.on("pm:vertexadded pm:vertexremoved", updateDrawing);
      updateDrawing();
    };
    const drawEnd = () => {
      draft?.off("pm:vertexadded pm:vertexremoved", updateDrawing);
      draft = null;
      setDrawing(false);
      setTool(idle);
    };
    function saveDrawing(geometry) {
      void confirm(geometry, () => {
        const zone = analysisStore.add(geometry);
        add(zone);
        stop();
        selectZone(zone.id);
      });
    }
    const create = ({ layer }) => {
      group.removeLayer(layer);
      map.removeLayer(layer);
      if (draft) rejectVertex();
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
      setTool({ mode: "edicion", canUndo: edit.history.length > 1, canRemove: (ring?.length ?? 0) > 3 });
    }

    function updateEdit() {
      clearVertex();
      abortValidation();
      rejected = false;
      const geometry = edit.layer.toGeoJSON().geometry;
      if (JSON.stringify(geometry) === JSON.stringify(edit.history.at(-1))) return;
      edit.history.push(geometry);
      setTool({ mode: "edicion", canUndo: true });
      notifyError("");
    }

    function stop(restore = true) {
      abortValidation();
      rejected = false;
      if (draft) map.pm.disableDraw();
      if (edit) {
        const { layer, history } = edit;
        clearVertex();
        layer.off("pm:edit", updateEdit);
        layer.off("pm:vertexclick", selectVertex);
        layer.off("pm:layerreset", rejectVertex);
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
      startDraw(snappable) {
        stop();
        drawSnapping = snappable;
        map.pm.enableDraw("Polygon", { snappable, tooltips: false, continueDrawing: false });
      },
      startEdit(id, snappable) {
        const entry = layers.get(id);
        if (!entry) return;
        stop();
        edit = { id, layer: entry.layer, history: [entry.geometry], options: {
          snappable, allowSelfIntersection: false, removeLayerBelowMinVertexCount: false,
        } };
        edit.layer.on("pm:edit", updateEdit);
        edit.layer.on("pm:vertexclick", selectVertex);
        edit.layer.on("pm:layerreset", rejectVertex);
        edit.layer.on("pm:markerdragstart", abortValidation);
        edit.layer.pm.enable(edit.options);
        setTool({ mode: "edicion", canUndo: false });
      },
      removeVertex() {
        edit?.vertex?.fire("contextmenu");
      },
      undo() {
        abortValidation();
        rejected = false;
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
        setTool({ mode: "edicion", canUndo: edit.history.length > 1 });
        notifyError("");
      },
      finish() {
        if (draft) {
          saveDrawing(draftGeometry(draft));
          return;
        }
        if (!edit) return;
        const { id, layer } = edit;
        const geometry = layer.toGeoJSON().geometry;
        void confirm(geometry, () => {
          analysisStore.update(id, geometry);
          stop(false);
        }, id);
      },
      remove(id) {
        if (edit?.id === id) stop();
        layers.get(id)?.dispose();
      },
    };
    map.on("click", checkClick);
    map.on("pm:drawstart", drawStart);
    map.on("pm:drawend", drawEnd);
    map.on("pm:create", create);
    return () => {
      pending?.abort();
      map.off("click", checkClick);
      map.off("pm:drawstart", drawStart);
      map.off("pm:drawend", drawEnd);
      map.off("pm:create", create);
      if (draft) map.pm.disableDraw();
      if (edit) edit.layer.pm.disable();
      layers.forEach(({ dispose }) => dispose());
      map.removeLayer(group);
      registry.current = null;
    };
  }, [map]);

  useEffect(() => {
    const { layers, add, remove } = registry.current;
    const remaining = new Set(zones.map(({ id }) => id));
    layers.forEach((_entry, id) => { if (!remaining.has(id)) remove(id); });
    for (const zone of zones) {
      const entry = layers.get(zone.id) ?? add(zone);
      if (entry.geometry !== zone.geometry) {
        entry.layer.setLatLngs(latLngs(zone.geometry));
        entry.geometry = zone.geometry;
      }
      const style = zone.id === selectedId ? selectedStyle : zoneStyle;
      const color = spatialColor(zone.id);
      entry.layer.setStyle(comparisonColors ? { ...style, color, fillColor: color } : style);
      if (zone.id === selectedId) entry.layer.bringToFront();
    }
  }, [zones, selectedId, comparisonColors]);

  useEffect(() => {
    if (!active) registry.current?.stop();
  }, [active]);

  useEffect(() => {
    if (tool.mode === "consulta" || !active) return;
    const cancel = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      registry.current.stop();
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [tool.mode, active]);

  if (!controls || !active) return null;
  const drawing = tool.mode === "dibujo";
  const editing = tool.mode === "edicion";
  return createPortal(<div className="polygon-controls" aria-label="Dibujo y edición de polígonos">
    <div className="polygon-state" role="status">
      {drawing ? `Dibujo · ${tool.count} ${tool.count === 1 ? "vértice" : "vértices"}` : editing ? "Edición de vértices" : "Polígonos temporales"}
    </div>
    <div className="ws-actions">
      {tool.mode === "consulta" ? <>
        <button type="button" className="ws-button ws-secondary" onClick={() => registry.current.startDraw(snap)}>Dibujar polígono</button>
        <button type="button" className="ws-button ws-secondary" disabled={!selected}
          onClick={() => registry.current.startEdit(selected.id, snap)}>Editar polígono enfocado</button>
        <label className="polygon-snap"><input type="checkbox" checked={snap} onChange={(event) => setSnap(event.target.checked)} /> Ajustar vértices</label>
      </> : <>
        <button type="button" className="ws-button" disabled={validating || (drawing && tool.count < 3)} onClick={() => registry.current.finish()}>
          {validating ? "Validando…" : editing ? "Confirmar edición" : "Finalizar dibujo"}
        </button>
        <button type="button" className="ws-button ws-secondary" disabled={validating || !tool.canUndo} onClick={() => registry.current.undo()}>
          {editing ? "Deshacer cambio" : "Quitar último vértice"}
        </button>
        {editing && <button type="button" className="ws-button ws-secondary" disabled={!tool.canRemove}
          onClick={() => registry.current.removeVertex()}>Quitar vértice seleccionado</button>}
        <button type="button" className="ws-button ws-secondary" onClick={() => registry.current.stop()}>
          {editing ? "Cancelar edición" : "Cancelar dibujo"}
        </button>
      </>}
    </div>
    {message && <p className="ws-error polygon-message" role="alert">{message}</p>}
  </div>, controls);
}
