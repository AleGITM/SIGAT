import { api } from "./api.js";

const path = "/poligonos-personalizados";
const prefix = "guardado-";
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const normalize = (record) => ({ ...record, id: prefix + record.id });

export const isSavedPolygon = (id) => typeof id === "string" && id.startsWith(prefix) && uuidPattern.test(id.slice(prefix.length));
export const savedSelection = (selection = "") => selection?.split(",").filter(isSavedPolygon) ?? [];
const keyOf = (id) => id.slice(prefix.length);

export const savedPolygons = {
  list: async (query, signal) => (await api(path + query, { signal })).map(normalize),
  read: async (id, signal) => normalize(await api(`${path}/${keyOf(id)}`, { signal })),
  create: async (body) => normalize(await api(path, { method: "POST", body })),
  update: async ({ id, version }, body, signal) => normalize(await api(`${path}/${keyOf(id)}`,
    { method: "PATCH", body: { ...body, version }, signal })),
  remove: ({ id, version }) => api(`${path}/${keyOf(id)}?version=${version}`, { method: "DELETE" }),
};

export const savedGeometryQuery = (ids) => ids.length
  ? `?${new URLSearchParams({ ids: ids.map(keyOf).join(",") })}` : null;
