/** An initiative's flow: the sequence diagram from its design doc, drawn with the wiki's own renderer (pele) and its fonts, so it looks the same here. Loads only when this opens. */
import { useEffect, useState } from "react";
import { Icon } from "./Icons";

const WIKI_FONT = "-apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', Roboto, Oxygen, sans-serif";

export function FlowView({ code, doc, onClose }: { code: string; doc?: string; onClose: () => void }) {
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    import("pele/lazy")
      .then(async (pele) => {
        const out = await pele.renderAsync(code, { fontFamily: WIKI_FONT, idPrefix: "flow" });  // pele measures labels with this font
        if (live) setSvg(out.svg);
      })
      .catch((e) => { if (live) setError(String(e?.message ?? e)); });
    return () => { live = false; };
  }, [code]);
  return (
    <div className="flowback" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="flowbox" role="dialog" aria-modal="true" aria-label="Flow">
        <div className="row" style={{ marginBottom: 10 }}>
          <b>Flow</b>
          {doc && <a className="lnk" style={{ marginLeft: "auto" }} href={doc} target="_blank" rel="noopener noreferrer">Open in wiki ↗</a>}
          <button className="btn iconb" style={doc ? undefined : { marginLeft: "auto" }} onClick={onClose} aria-label="Close the flow" title="Close (Esc)"><Icon name="Close" size={18} /></button>
        </div>
        {error ? <div className="error" role="alert">Couldn't draw this diagram: {error}</div>
          : svg ? <div className="flowsvg" dangerouslySetInnerHTML={{ __html: svg }} />
          : <p className="empty">Drawing…</p>}
      </div>
    </div>
  );
}
