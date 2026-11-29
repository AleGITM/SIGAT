export async function readMunicipalities(cut, signal) {
  const isCatalog = cut === undefined;
  const path = isCatalog ? "" : `/${encodeURIComponent(cut)}`;
  const response = await fetch(`/api/municipalidades${path}`, { signal });
  const payload = await response.json();

  if (!isCatalog && response.status === 404 && payload?.code === "MUNICIPALITY_NOT_FOUND") return null;

  if (!response.ok || payload?.status !== "OK"
    || (isCatalog ? !Array.isArray(payload.data) : payload.data?.id !== cut)) {
    throw new Error("No se pudo consultar la información municipal.");
  }
  return payload.data;
}
