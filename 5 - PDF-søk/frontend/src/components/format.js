// Ferdig: små formateringshjelpere for «Under panseret».

export function fmtMs(ms) {
  if (ms === null || ms === undefined) return "–";
  if (ms < 1) return `${ms.toFixed(2)} ms`;
  if (ms < 100) return `${ms.toFixed(1)} ms`;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function fmtBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "kB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function fmtNumber(n) {
  return n === null || n === undefined ? "–" : n.toLocaleString("no");
}

// Tekst som backend kan ha kortet ned til {__text__, length}
export function textOf(value) {
  if (value && typeof value === "object" && "__text__" in value) return value.__text__ + " …";
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  return JSON.stringify(value);
}

// En kort, menneskelig beskrivelse av en OpenSearch-query, f.eks. «match på text»
export function describeQuery(query) {
  if (!query || typeof query !== "object") return null;
  const [type] = Object.keys(query);
  if (!type) return null;
  const inner = query[type];
  if (type === "bool") {
    const parts = ["must", "should", "filter", "must_not"]
      .filter((k) => inner?.[k])
      .map((k) => {
        const clauses = Array.isArray(inner[k]) ? inner[k] : [inner[k]];
        return `${k}: ${clauses.map(describeQuery).filter(Boolean).join(" + ")}`;
      });
    return `bool (${parts.join(", ")})`;
  }
  if (["match", "match_phrase", "term", "terms", "knn", "neural", "prefix", "wildcard", "range"].includes(type)) {
    const field = inner && typeof inner === "object" ? Object.keys(inner)[0] : null;
    return field ? `${type} på ${field}` : type;
  }
  if (type === "multi_match") return `multi_match på ${(inner?.fields || []).join(", ")}`;
  if (type === "hybrid") return `hybrid (${(inner?.queries || []).map(describeQuery).join(" + ")})`;
  return type;
}

export const SPAN_LABELS = {
  search: "Din kode",
  opensearch: "OpenSearch",
  model: "Modell",
  custom: "Eget steg",
};
