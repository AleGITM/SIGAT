// Los índices siguen el orden de la selección que recibió PostGIS.
// El resumen por área incluye las inversiones que exceden el límite del detalle.
export function areaIds(result, index) {
  if (result.areasPorPoligono) return result.areasPorPoligono[index];
  const groups = result.individuales?.[index]?.areas ?? result.distribucion ?? [];
  return groups.filter((item) => item.dimension === "area").map((item) => Number(item.clave));
}

// Trabajamos en píxeles únicamente para colocar los iconos. Las intersecciones
// pares/impares excluyen huecos. Se descartan los tramos tocados por cualquier
// borde en toda la altura del icono para no invadir una concavidad.
function spans(rings, y, half, width, occupied) {
  const crossings = [];
  const blocked = [];
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1], b = ring[i];
      if (Math.min(a.y, b.y) > y + half || Math.max(a.y, b.y) < y - half) continue;
      const xAt = (h) => a.x + (b.x - a.x) * Math.max(0, Math.min(1, (h - a.y) / (b.y - a.y)));
      if ((a.y > y) !== (b.y > y)) crossings.push(xAt(y));
      const x1 = a.y === b.y ? a.x : xAt(y - half);
      const x2 = a.y === b.y ? b.x : xAt(y + half);
      blocked.push([Math.min(x1, x2), Math.max(x1, x2)]);
    }
  }
  crossings.sort((a, b) => a - b);
  for (const box of occupied) {
    if (Math.abs(box.y - y) < half + box.size / 2 + 2) {
      blocked.push([box.x - box.size / 2 - 2, box.x + box.size / 2 + 2]);
    }
  }
  blocked.sort(([a], [b]) => a - b);
  const free = [];
  for (let i = 1; i < crossings.length; i += 2) {
    let start = Math.max(0, crossings[i - 1]);
    const end = Math.min(width, crossings[i]);
    for (const [left, right] of blocked) {
      if (left >= end) break;
      if (left - start >= half * 2) free.push([start, left]);
      start = Math.max(start, right);
    }
    if (end - start >= half * 2) free.push([start, end]);
  }
  return free.sort(([a, b], [c, d]) => (d - c) - (b - a));
}

export function iconPositions(rings, count, viewport, occupied = []) {
  let top = viewport.y, bottom = 0;
  for (const ring of rings) for (const point of ring) {
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  top = Math.max(0, top);
  bottom = Math.min(viewport.y, bottom);
  if (!count || bottom <= top) return [];
  const rowOf = (size, gap) => {
    const step = size + gap;
    const rows = Math.floor((bottom - top + gap) / step);
    const offset = (top + bottom - (rows - 1) * step) / 2;
    const ys = Array.from({ length: rows }, (_, i) => offset + i * step);
    const anchor = (top + bottom) / 2;
    ys.sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor));
    for (const y of ys) {
      const span = spans(rings, y, size / 2, viewport.x, occupied).find(([left, right]) => right - left + gap >= count * step);
      if (span) {
        const x = (span[0] + span[1] - (count - 1) * step) / 2;
        return Array.from({ length: count }, (_, i) => ({ x: x + i * step, y, size }));
      }
    }
    return null;
  };
  for (const size of [30, 24, 18]) {
    const row = rowOf(size, 6);
    if (row) return row;
  }
  for (const size of [30, 24, 18, 12, 8, 4, 2]) {
    const gap = size >= 18 ? 6 : 1;
    const step = size + gap;
    const rows = Math.floor((bottom - top + gap) / step);
    const positions = [];
    const offset = (top + bottom - (rows - 1) * step) / 2;
    const ys = Array.from({ length: rows }, (_, i) => offset + i * step);
    const anchor = (top + bottom) / 2;
    ys.sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor));
    for (const y of ys) {
      for (const [left, right] of spans(rings, y, size / 2, viewport.x, occupied)) {
        const n = Math.min(count - positions.length, Math.floor((right - left + gap) / step));
        const x = (left + right - (n - 1) * step) / 2;
        for (let i = 0; i < n; i++) positions.push({ x: x + i * step, y, size });
        if (positions.length === count) return positions;
      }
    }
  }
  return [];
}
