// El catálogo procede de la cartera pública. Los filtros y las fichas
// incluyen las clasificaciones históricas aunque dejen de estar activas.
export function areaSubareas(areas, areaId) {
  return areas.find((area) => String(area.id) === String(areaId))?.subareas ?? [];
}

export function subareaName(areas, areaId, subareaId) {
  return areaSubareas(areas, areaId).find((item) => item.id === subareaId)?.nombre ?? "Sin subárea";
}

export function availableSubareas(areas, areaId, original) {
  return areaSubareas(areas, areaId).filter((entry) => entry.activa
    || (String(areaId) === String(original?.categoria_id) && entry.id === original?.subareaId));
}
