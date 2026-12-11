import { api } from "./api.js";

const path = "/solicitudes-cuenta";

export const accountRequests = {
  submit: (body) => api(path, { method: "POST", body }),
  pending: (signal) => api(path, { signal }),
  resolve: (id, body) => api(`${path}/${id}`, { method: "PATCH", body }),
};
