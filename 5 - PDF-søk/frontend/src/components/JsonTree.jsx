// Ferdig: sammenleggbar visning av JSON, med spesialvisning for vektorer og
// lange tekster som backend har kortet ned (se backend/shared/tracing.py).
import { useState } from "react";

function isSpecial(v) {
  return v && typeof v === "object" && !Array.isArray(v) &&
    ("__vector__" in v || "__text__" in v || "__more__" in v || "__bytes__" in v);
}

function Special({ value }) {
  if ("__vector__" in value) {
    return (
      <span className="jt-vector" title="Vektoren er kortet ned for visning">
        vektor[{value.__vector__}] [{value.preview.join(", ")}, …]
      </span>
    );
  }
  if ("__text__" in value) {
    return (
      <span className="jt-string">
        "{value.__text__}…"<span className="jt-meta"> ({value.length} tegn totalt)</span>
      </span>
    );
  }
  if ("__more__" in value) return <span className="jt-meta">… {value.__more__} til</span>;
  return <span className="jt-meta">{value.__bytes__} bytes</span>;
}

function Leaf({ value }) {
  if (value === null) return <span className="jt-null">null</span>;
  if (typeof value === "string") return <span className="jt-string">"{value}"</span>;
  if (typeof value === "number") return <span className="jt-number">{value}</span>;
  if (typeof value === "boolean") return <span className="jt-bool">{String(value)}</span>;
  return <span>{String(value)}</span>;
}

function Node({ name, value, depth, openDepth, last }) {
  const [open, setOpen] = useState(depth < openDepth);
  const comma = last ? "" : ",";
  const key = name !== undefined && <span className="jt-key">{JSON.stringify(name)}: </span>;

  if (value === null || typeof value !== "object" || isSpecial(value)) {
    return (
      <div className="jt-line">
        {key}
        {isSpecial(value) ? <Special value={value} /> : <Leaf value={value} />}
        {comma}
      </div>
    );
  }

  const isArray = Array.isArray(value);
  const entries = isArray ? value.map((v, i) => [i, v]) : Object.entries(value);
  const [l, r] = isArray ? ["[", "]"] : ["{", "}"];

  if (entries.length === 0) {
    return <div className="jt-line">{key}{l}{r}{comma}</div>;
  }

  return (
    <div className="jt-node">
      <div className="jt-line jt-toggle" onClick={() => setOpen(!open)}>
        <span className="jt-caret">{open ? "▾" : "▸"}</span>
        {key}
        {l}
        {!open && (
          <span className="jt-meta"> {entries.length} {isArray ? "elementer" : "felt"} </span>
        )}
        {!open && r + comma}
      </div>
      {open && (
        <>
          <div className="jt-children">
            {entries.map(([k, v], i) => (
              <Node
                key={k}
                name={isArray ? undefined : k}
                value={v}
                depth={depth + 1}
                openDepth={openDepth}
                last={i === entries.length - 1}
              />
            ))}
          </div>
          <div className="jt-line">{r}{comma}</div>
        </>
      )}
    </div>
  );
}

export default function JsonTree({ data, openDepth = 2, title }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // utklippstavlen er ikke tilgjengelig
    }
  }

  return (
    <div className="jt">
      <div className="jt-header">
        {title && <span className="jt-title">{title}</span>}
        <button className="link jt-copy" onClick={copy}>
          {copied ? "Kopiert ✓" : "Kopier JSON"}
        </button>
      </div>
      <div className="jt-body">
        <Node value={data} depth={0} openDepth={openDepth} last />
      </div>
    </div>
  );
}
