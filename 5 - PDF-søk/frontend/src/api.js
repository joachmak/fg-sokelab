// Ferdig: små hjelpefunksjoner for å snakke med søke-API-et.

async function request(path, options) {
  const res = await fetch(path, options);
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (!res.ok) {
    const detail = typeof body === "object" && body?.detail ? body.detail : text;
    const error = new Error(detail || `HTTP ${res.status}`);
    error.status = res.status;
    throw error;
  }
  return body;
}

export const api = {
  documents: () => request("/api/documents"),
  upload: (file) => {
    const form = new FormData();
    form.append("file", file);
    return request("/api/documents", { method: "POST", body: form });
  },
  reindex: () => request("/api/reindex", { method: "POST" }),
  search: (q, k = 10) => request(`/api/search?q=${encodeURIComponent(q)}&k=${k}`),
  evalDev: () => request("/api/eval/dev"),
  evalFile: (file) => {
    const form = new FormData();
    form.append("file", file);
    return request("/api/eval", { method: "POST", body: form });
  },
  submit: () => request("/api/submit", { method: "POST" }),
  team: () => request("/api/team"),
  setTeam: (team) =>
    request("/api/team", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ team }),
    }),
  mode: () => request("/api/mode"),
  setMode: (mode) =>
    request("/api/mode", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    }),
  inspect: {
    traceUrl: (q, k = 10) => `/api/inspect/trace?q=${encodeURIComponent(q)}&k=${k}`,
    trace: (q, k = 10) => request(api.inspect.traceUrl(q, k), { method: "POST" }),
    overview: () => request("/api/inspect/overview"),
    solution: () => request("/api/inspect/solution"),
    docs: (index, params = {}) => {
      const qs = new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""),
      );
      return request(`/api/inspect/indices/${encodeURIComponent(index)}/docs?${qs}`);
    },
  },
  pageImageUrl: (filename, page, dpi = 50) =>
    `/api/pages/${encodeURIComponent(filename)}/${page}.png?dpi=${dpi}`,
};
