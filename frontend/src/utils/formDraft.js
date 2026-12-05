export function hasDraftChanges(initial, draft) {
  return Object.keys(initial).some((name) => String(initial[name] ?? "") !== String(draft[name] ?? ""));
}
