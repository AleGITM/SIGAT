export function resolveRouteFilters(search, defaults = {}) {
  return new URLSearchParams(search || defaults);
}

export function updateRouteFilters(params, changes) {
  const next = new URLSearchParams(params);
  for (const [name, value] of Object.entries(changes)) {
    if (value === "" || value == null) next.delete(name);
    else next.set(name, value);
  }
  return next;
}

export function savedRoute(path, key) {
  try {
    const search = sessionStorage.getItem(`sigat.route.${key}`);
    return search ? `${path}?${search}` : path;
  } catch {
    return path;
  }
}
