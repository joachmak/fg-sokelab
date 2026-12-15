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
  pageImageUrl: (filename, page, dpi = 50) =>
    `/api/pages/${encodeURIComponent(filename)}/${page}.png?dpi=${dpi}`,
};
