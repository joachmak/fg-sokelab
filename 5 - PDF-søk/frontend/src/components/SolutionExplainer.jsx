// Ferdig: forklaring av løsningsforslaget (vises bare når bryteren er på).
// Tallene (modeller, chunk-størrelse, vekter …) hentes fra koden i
// fasilitator/losning/, så forklaringen følger med hvis løsningen endres.
import { forwardRef, useEffect, useState } from "react";
import { api } from "../api.js";
import { fmtNumber } from "./format.js";

const MODEL_INFO = {
  "BAAI/bge-small-en-v1.5": { dim: 384, kind: "Tekst → vektor", note: "trent spesielt for søk (retrieval)" },
  "sentence-transformers/all-MiniLM-L6-v2": { dim: 384, kind: "Tekst → vektor", note: "rask og generell" },
  "sentence-transformers/clip-ViT-B-32": { dim: 512, kind: "Bilde og tekst → vektor", note: "bilder og tekst i samme vektorrom" },
  "cross-encoder/ms-marco-MiniLM-L-6-v2": { dim: null, kind: "(spørring, tekst) → score", note: "reranking" },
};

const v = (x) => (x === undefined || x === null ? "?" : typeof x === "object" ? JSON.stringify(x) : String(x));

function Step({ no, kind, title, children }) {
  return (
    <li className={`sol-step kind-${kind}`}>
      <span className="step-no">{no}</span>
      <div>
        <div className="sol-step-head">
          <span className="step-kind">{{ model: "Modell", opensearch: "OpenSearch", python: "Python", pdf: "PyMuPDF" }[kind]}</span>
          <strong>{title}</strong>
        </div>
        <div className="sol-step-body">{children}</div>
      </div>
    </li>
  );
}

function Source({ functions, names }) {
  const shown = functions.filter((f) => names.includes(f.name));
  if (!shown.length) return null;
  return (
    <details className="raw">
      <summary>Vis kildekoden ({shown.map((f) => `${f.name}()`).join(", ")})</summary>
      {shown.map((f) => (
        <pre key={f.name} className="code source">{f.source}</pre>
      ))}
    </details>
  );
}

function ModelCard({ name, usedFor }) {
  const info = MODEL_INFO[name] || {};
  return (
    <div className="model-card">
      <div className="model-name">
        <code>{name}</code>
      </div>
      <div className="small muted">
        {info.kind}
        {info.dim && <> · <strong>{info.dim} dimensjoner</strong></>}
        {info.note && <> · {info.note}</>}
      </div>
      <div className="model-use">{usedFor}</div>
    </div>
  );
}


// Figur: hvordan data flyter gjennom løsningsforslaget. Indekseringen fyller
// feltene i indeksen ovenfra, søket spør de samme feltene nedenfra.
function FNode({ x, y, w, h = 50, kind, title, sub, sub2 }) {
  return (
    <g className={`sf-node kind-${kind}`}>
      <rect x={x} y={y} width={w} height={h} rx="9" />
      <text x={x + 10} y={y + 20} className="sf-title">{title}</text>
      {sub && <text x={x + 10} y={y + 37} className="sf-sub">{sub}</text>}
      {sub2 && <text x={x + 10} y={y + 53} className="sf-sub">{sub2}</text>}
    </g>
  );
}

function FEdge({ d, label, lx, ly, anchor = "middle", both = false }) {
  return (
    <g>
      <path d={d} className="sf-edge" markerEnd="url(#sf-arrow)" markerStart={both ? "url(#sf-arrow)" : undefined} />
      {label && (
        <text x={lx} y={ly} textAnchor={anchor} className="sf-label">{label}</text>
      )}
    </g>
  );
}

function SolutionFlowFigure({ s, p, idx }) {
  const short = (m) => (m || "?").split("/").pop();
  const textDim = MODEL_INFO[s.TEXT_MODEL]?.dim ?? "?";
  const imageDim = MODEL_INFO[s.IMAGE_MODEL]?.dim ?? "?";
  const cand = v(s.CANDIDATES);
  return (
    <figure className="sf">
      <div className="sf-wrap">
        <svg viewBox="0 0 1000 598" role="img" aria-label="Dataflyten i løsningsforslaget: indeksering og søk">
          <defs>
            <marker id="sf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className="sf-arrowhead" />
            </marker>
          </defs>

          <text x="20" y="20" className="sf-lane">INDEKSERING · process_pdf()</text>

          {/* PDF-en deles i to spor: bilder (øverst) og tekst */}
          <FNode x={20} y={34} w={82} h={128} kind="pdf" title="iir.pdf" sub="fra Postgres" />
          <FEdge d="M102,59 L120,59" />
          <FEdge d="M102,137 L120,137" />

          <FNode x={120} y={34} w={300} kind="pdf" title="Bilder" sub="get_images() · ≥ 50×50 px · + figurtekst" />
          <FEdge d="M420,59 L820,59" label="PIL-bilder (ikke skannede sider)" lx={620} ly={52} />
          <FNode x={820} y={34} w={144} kind="model" title={`CLIP ${short(s.IMAGE_MODEL).replace("clip-", "")}`} sub={`bilde → ${imageDim} dim`} />

          <FNode x={120} y={112} w={130} kind="pdf" title="Tekst per side" sub="page.get_text()" />
          <FEdge d="M250,137 L270,137" />
          <FNode x={270} y={112} w={150} kind="python" title="Rens" sub="NFKC · støy · orddeling" />
          <FEdge d="M420,137 L440,137" />
          <FNode x={440} y={112} w={170} kind="python" title="Chunks" sub={`${v(p.CHUNK_WORDS)} ord · ${v(p.CHUNK_OVERLAP)} overlapp`} />
          <FEdge d="M610,137 L630,137" />
          <FNode x={630} y={112} w={170} kind="model" title={short(s.TEXT_MODEL)} sub={`tekst → ${textDim} dim`} />

          {/* Skannede sider: lite tekst + bilde → OCR, og så videre til rensingen */}
          <FEdge d="M185,162 L185,192" label={`< ${v(p.OCR_MIN_CHARS)} tegn?`} lx={191} ly={181} anchor="start" />
          <FNode x={120} y={192} w={200} kind="model" title="OCR · Tesseract" sub={`get_textpage_ocr() · ${v(p.OCR_DPI)} dpi`} />
          <FEdge d="M320,217 L345,217 L345,164" />

          {/* Indeksen */}
          <g className="sf-index">
            <rect x="20" y="266" width="960" height="108" rx="12" />
            <text x="36" y="287" className="sf-title">OpenSearch-indeks «{v(p.INDEX_NAME)}»</text>
            {idx && (
              <text x="282" y="287" className="sf-sub">
                {fmtNumber(idx.types.text)} chunks · {fmtNumber(idx.types.image)} bilder · {fmtNumber(idx.pages)} sider
                {idx.ocr_pages ? ` · ${fmtNumber(idx.ocr_pages)} med OCR` : ""}
              </text>
            )}
          </g>
          <FNode x={36} y={305} w={384} h={52} kind="field" title="filename · page · type · ocr" sub="metadata – hvilken side treffet kommer fra (text | image)" />
          <FNode x={440} y={305} w={170} h={52} kind="field" title="text" sub="english → invertert indeks" />
          <FNode x={630} y={305} w={170} h={52} kind="field" title="text_vector" sub={`HNSW · ${textDim} dim`} />
          <FNode x={820} y={305} w={144} h={52} kind="field" title="image_vector" sub={`HNSW · ${imageDim} dim`} />

          {/* Inn i indeksen (tegnes etter indeksboksen, så pilene ligger over den) */}
          <FEdge d="M525,162 L525,303" label="teksten" lx={531} ly={220} anchor="start" />
          <FEdge d="M715,162 L715,303" label="vektor" lx={721} ly={220} anchor="start" />
          <FEdge d="M892,84 L892,303" label="vektor" lx={898} ly={220} anchor="start" />

          <text x="20" y="406" className="sf-lane">SØK · search()</text>

          {/* Spørringen går til tre søk samtidig */}
          <FNode x={20} y={420} w={170} kind="query" title="Spørring" sub="fra frontend / eval" />
          <FEdge d="M190,445 L430,445" label="samme spørring til alle tre" lx={310} ly={437} />
          <rect x="430" y="412" width="545" height="66" rx="12" className="sf-group" />
          <FNode x={440} y={420} w={170} kind="opensearch" title="BM25 (match)" sub="på text · type = text" />
          <FNode x={630} y={420} w={170} kind="opensearch" title="bge + prefiks → kNN" sub="på text_vector" />
          <FNode x={820} y={420} w={144} kind="opensearch" title="CLIP-tekst → kNN" sub="på image_vector" />
          <FEdge d="M525,420 L525,357" both />
          <FEdge d="M715,420 L715,357" both />
          <FEdge d="M892,420 L892,357" both />

          {/* Tre rangerte lister → én side-liste */}
          <FEdge d="M525,470 L525,514" label={`${cand} chunks`} lx={531} ly={498} anchor="start" />
          <FEdge d="M715,470 L715,514" label={`${cand} chunks`} lx={721} ly={498} anchor="start" />
          <FEdge d="M892,470 L892,514" label="10 bilder" lx={898} ly={498} anchor="start" />
          <FNode
            x={440}
            y={514}
            w={524}
            h={66}
            kind="python"
            title="maxP – fra chunks til sider, i hver liste for seg"
            sub="f.eks. sidene 117, 117, 42, 117, 88 → 117, 42, 88"
            sub2="siden får plassen til sin beste chunk · poengene fra OpenSearch kastes"
          />
          <FEdge d="M440,539 L420,539" />
          <text x="436" y="506" textAnchor="end" className="sf-label">3 rangerte sidelister</text>
          <FNode x={220} y={514} w={200} kind="python" title="Reciprocal Rank Fusion" sub={`Σ vekt / (${v(s.RRF_K)} + plassering)`} />
          <FEdge d="M220,539 L190,539" />
          <FNode x={20} y={514} w={170} kind="result" title="Topp k sider" sub="tilbake til frontend" />
        </svg>
      </div>
      <figcaption className="small muted">
        Indekseringen (øverst) fyller feltene i indeksen; søket (nederst) spør de samme feltene. Pilene mellom søkene og
        indeksen går begge veier: query inn, treff ut.
      </figcaption>
    </figure>
  );
}

const SolutionExplainer = forwardRef(function SolutionExplainer({ onShowMapping }, ref) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.inspect
      .solution()
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) {
    return (
      <section className="panel" ref={ref} id="losning">
        <h2>🎓 Slik virker løsningsforslaget</h2>
        <div className="error">{error}</div>
      </section>
    );
  }
  if (!data) {
    return (
      <section className="panel" ref={ref} id="losning">
        <h2>🎓 Slik virker løsningsforslaget</h2>
        <p className="muted">Laster …</p>
      </section>
    );
  }

  const s = data.search.constants;
  const p = data.pipeline.constants;
  const idx = data.index;
  const weights = s.WEIGHTS || {};
  const rrfK = s.RRF_K ?? 60;
  const example = (1 / (rrfK + 1)) * (weights.bm25 ?? 1) + (1 / (rrfK + 3)) * (weights.dense ?? 1);

  return (
    <section className="panel solution-panel" ref={ref} id="losning">
      <h2>🎓 Slik virker løsningsforslaget</h2>
      <p>
        Løsningen er et <strong>hybridsøk</strong>: den kombinerer leksikalsk søk (BM25), semantisk søk (tekst-embeddings)
        og multimodalt søk (bilde-embeddings), og slår rangeringene sammen med <strong>Reciprocal Rank Fusion</strong>.
        Skannede sider uten tekstlag leses med <strong>OCR</strong> (Tesseract). Den
        får ca. 0,72 nDCG@10 på dev-settet. Koden ligger i <code>fasilitator/losning/</code>.
      </p>

      <SolutionFlowFigure s={s} p={p} idx={idx} />

      <h3>Modellene</h3>
      <div className="model-grid">
        <ModelCard
          name={s.TEXT_MODEL}
          usedFor={
            <>
              <strong>Indeksering:</strong> hver tekst-chunk blir en vektor i feltet <code>text_vector</code>.{" "}
              <strong>Søk:</strong> spørringen blir en vektor – med prefikset <q>{v(s.QUERY_INSTRUCTION).trim()}</q>, som
              modellkortet anbefaler for spørringer (ikke for dokumentene).
            </>
          }
        />
        <ModelCard
          name={s.IMAGE_MODEL}
          usedFor={
            <>
              <strong>Indeksering:</strong> hvert bilde i PDF-en blir en vektor i <code>image_vector</code>.{" "}
              <strong>Søk:</strong> spørringen encodes som <em>tekst</em> med CLIP, og havner i samme rom som bildene – så
              «bowtie structure of the web» kan finne et diagram.
            </>
          }
        />
      </div>
      <p className="small muted">
        Samme modell må brukes ved indeksering og søk – ellers sammenligner man vektorer fra to ulike rom. Modellene lastes
        via <code>shared/models.py</code>, så tidene vises i tidslinjen når dere søker.
      </p>

      <div className="sol-columns">
        <div>
          <h3>search() – steg for steg</h3>
          <ol className="sol-steps">
            <Step no={1} kind="model" title="Spørringen → tekstvektor">
              <code>{v(s.TEXT_MODEL)}</code> med instruksjonsprefikset, normalisert til lengde 1.
            </Step>
            <Step no={2} kind="model" title="Spørringen → CLIP-vektor">
              <code>{v(s.IMAGE_MODEL)}</code> sin tekst-encoder, så den kan sammenlignes med bildevektorene.
            </Step>
            <Step no={3} kind="opensearch" title="BM25 på teksten">
              <code>match</code> på <code>text</code> (english-analyzer), filtrert til <code>type: text</code>. Henter{" "}
              {v(s.CANDIDATES)} chunks. Finner sider som bruker de samme ordene som spørringen.
            </Step>
            <Step no={4} kind="opensearch" title="kNN på tekstvektorene">
              <code>knn</code> på <code>text_vector</code>, {v(s.CANDIDATES)} nærmeste chunks. Finner sider som{" "}
              <em>betyr</em> det samme, selv med andre ord.
            </Step>
            <Step no={5} kind="opensearch" title="kNN på bildevektorene">
              <code>knn</code> på <code>image_vector</code>, 10 nærmeste bilder. Finner figurer og skjermbilder.
            </Step>
            <Step no={6} kind="python" title="maxP: fra chunks til sider">
              OpenSearch rangerer chunks, men vi vil ha sider – og en side kan ha mange chunks. I hver av de tre
              rangeringene beholdes bare første (beste) chunk fra hver side; senere chunks fra samme side hoppes over.
              Treff på sidene 117, 117, 42, 117, 88 blir altså 117, 42, 88, og side 42 rykker opp fra plass 3 til 2.
              Ut kommer tre rangerte lister med unike sider. Poengene fra OpenSearch brukes ikke videre – RRF ser bare
              på plasseringene.
            </Step>
            <Step no={7} kind="python" title="Reciprocal Rank Fusion">
              <div className="formula">
                score(side) = Σ<sub>rangering</sub> vekt / ({rrfK} + plassering)
              </div>
              BM25-score (f.eks. 12,3) og cosinus (0–1) er på helt ulike skalaer, så RRF ser bare på{" "}
              <em>plasseringene</em>. Vekter:{" "}
              {Object.entries(weights).map(([k, w], i) => (
                <span key={k}>
                  {i > 0 && ", "}
                  <code>{k}</code> = {w}
                </span>
              ))}
              . Eksempel: en side som er nr. 1 i BM25 og nr. 3 i kNN får{" "}
              <code>
                1/{rrfK + 1} + 1/{rrfK + 3} = {example.toFixed(4)}
              </code>
              .
            </Step>
            <Step no={8} kind="python" title="Topp k">
              Sorter sidene etter RRF-score, ta de <code>k</code> beste og legg ved et utdrag fra første tekst-chunk.
            </Step>
          </ol>
          <p className="small muted">Kjør et søk over for å se steg 1–5 live i tidslinjen, med tider og JSON.</p>
          <Source functions={data.search.functions} names={["search", "_hits"]} />
        </div>

        <div>
          <h3>setup_index()</h3>
          <p>
            Sletter indeksen <code>{v(p.INDEX_NAME)}</code> hvis den finnes, og lager den på nytt med k-NN slått på. Hvert
            dokument har <code>filename</code>, <code>page</code> og <code>type</code> (<code>text</code> eller{" "}
            <code>image</code>), teksten analysert med <code>english</code>-analyzeren (stemming), og to vektorfelt med
            HNSW-indeks (faiss, <code>innerproduct</code> – som er cosinus når vektorene er normalisert).{" "}
            <button className="link" onClick={onShowMapping}>
              Se mappingen ↓
            </button>
          </p>

          <h3>process_pdf() – steg for steg</h3>
          <ol className="sol-steps">
            <Step no={1} kind="pdf" title="Les teksten side for side">
              <code>pymupdf.open()</code> og <code>page.get_text()</code> for hver side. Sidenummeret (1-basert) følger med
              hele veien.
            </Step>
            <Step no={2} kind="model" title="OCR på skannede sider">
              <code>page_text()</code>: Har siden under {v(p.OCR_MIN_CHARS)} tegn tekst, men minst ett bilde, er den trolig
              skannet. Da rendres den i {v(p.OCR_DPI)} dpi og leses med Tesseract via{" "}
              <code>page.get_textpage_ocr()</code>. Bare disse sidene får OCR – det tar ca. 1 s per side, så hele boka ville
              tatt 10–20 minutter. OCR-teksten kan ha feil (f.eks. blir <code>◮Figure</code> til <code>&gt; Figure</code>),
              og chunkene får <code>ocr: true</code>.
            </Step>
            <Step no={3} kind="python" title="Rens teksten">
              <code>clean_page_text()</code>: NFKC-normalisering (<code>ﬁ</code> → <code>fi</code>), fjerner vannmerket og
              andre støylinjer, sidetall øverst på siden, slår sammen ord delt med bindestrek over linjeskift, og samler
              mellomrom.
            </Step>
            <Step no={4} kind="python" title="Del opp i chunks">
              <code>chunk_words()</code>: vinduer på {v(p.CHUNK_WORDS)} ord med {v(p.CHUNK_OVERLAP)} ords overlapp
              (steg på {(p.CHUNK_WORDS ?? 0) - (p.CHUNK_OVERLAP ?? 0)}), så en setning på en grense havner helt i minst én
              chunk. Hver chunk blir ett dokument med <code>type: text</code>.
            </Step>
            <Step no={5} kind="pdf" title="Hent ut bildene">
              <code>page.get_images()</code>; bilder under 50×50 piksler (ikoner o.l.) hoppes over, CMYK gjøres om til RGB.
              Som tekst får bildet figurtekstene på siden (linjer som starter med <code>◮Figure</code>/
              <code>◮Table</code>). Hvert bilde blir ett dokument med <code>type: image</code>. Skannede sider hoppes over:
              der er «bildet» hele siden, og teksten er allerede med fra OCR.
            </Step>
            <Step no={6} kind="model" title="Embeddings">
              Alle chunks gjennom <code>{v(p.TEXT_MODEL)}</code> (batch 64), alle bilder gjennom{" "}
              <code>{v(p.IMAGE_MODEL)}</code> (batch 16). Dette er den tregeste delen – på CPU tar det et par minutter.
            </Step>
            <Step no={7} kind="opensearch" title="Bulk-indeksering">
              <code>helpers.bulk()</code> sender dokumentene i bolker på 200, og <code>refresh</code> gjør dem søkbare med
              en gang.
            </Step>
          </ol>
          {idx && (
            <div className="facts">
              <div className="fact">
                <div className="fact-label">Sider</div>
                <div className="fact-value">{fmtNumber(idx.pages)}</div>
              </div>
              <div className="fact">
                <div className="fact-label">Tekst-chunks</div>
                <div className="fact-value">{fmtNumber(idx.types.text)}</div>
              </div>
              <div className="fact">
                <div className="fact-label">Bilder</div>
                <div className="fact-value">{fmtNumber(idx.types.image)}</div>
              </div>
              <div className="fact">
                <div className="fact-label">Sider med OCR</div>
                <div className="fact-value">{fmtNumber(idx.ocr_pages ?? 0)}</div>
              </div>
            </div>
          )}
          <Source functions={data.pipeline.functions} names={["setup_index", "page_text", "clean_page_text", "chunk_words", "process_pdf"]} />
        </div>
      </div>
    </section>
  );
});

export default SolutionExplainer;
