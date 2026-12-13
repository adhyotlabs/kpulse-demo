import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { GoLink } from "../links";
import { post, put } from "../api";
import { Loading, Page, useMe } from "../Shell";
import { day, time } from "../format";
import { useApi } from "../useApi";
import { Icon } from "../Icons";
import ToolIcon from "../ToolIcon";

type Kind = { kind: string; count: number; columns: string[]; rows: (string | number | boolean | null)[][] };

type Run = { id: number; started_at: string; finished_at: string | null; ok: boolean; rows: number; error: string | null; log: string };
type Src = { name: string; label: string; tool: string; every_minutes: number; default_minutes: number; hidden: string[]; last_run: Run | null; next_at: string | null; history: Run[] };

const UNITS: [string, number][] = [["minutes", 1], ["hours", 60], ["days", 1440]];
const every = (m: number) => (m === 0 ? "Manual" : m === 1440 ? "Daily" : m % 1440 === 0 ? `Every ${m / 1440} days` : m % 60 === 0 && m >= 60 ? `Every ${m / 60} h` : `Every ${m} min`);
const unit = (m: number) => (m % 1440 === 0 ? 1440 : m % 60 === 0 ? 60 : 1);
const back = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - +new Date(iso)) / 60000)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const took = (r: Run) => (r.finished_at ? `${Math.max(0, Math.round((+new Date(r.finished_at) - +new Date(r.started_at)) / 1000))}s` : "…");

export default function DataSources() {
  const me = useMe();
  const { data, error, reload } = useApi<Src[]>("/api/sources");
  const [sp, setSp] = useSearchParams();
  const sel = sp.get("source");  // which source's history is shown: in the address, so it can be linked
  const setSel = (name: string) => setSp({ source: name });
  const [busy, setBusy] = useState<string | null>(null);
  const [rowsOf, setRowsOf] = useState<Src | null>(null);
  const [kind, setKind] = useState(0);
  const [cfg, setCfg] = useState(false);
  const [hid, setHid] = useState<string[]>([]);
  const [mins, setMins] = useState(0);
  const [saving, setSaving] = useState(false);
  const openRows = (s: Src, configure: boolean) => { setKind(0); setCfg(configure); setHid(s.hidden); setMins(s.every_minutes); setRowsOf(s); };
  const save = async () => { if (!rowsOf) return; setSaving(true); try { await put(`/api/sources/${rowsOf.name}/settings`, { every_minutes: mins === rowsOf.default_minutes ? null : mins, hidden: hid }); reload(); setRowsOf(null); } finally { setSaving(false); } };
  const recs = useApi<Kind[]>(rowsOf ? `/api/sources/${rowsOf.name}/records` : null);
  if (!data) return <Page title="Data sources"><Loading error={error} /></Page>;
  const run = async (name: string) => { setBusy(name); try { await post(`/api/sources/${name}/run`); reload(); } finally { setBusy(null); } };
  const failing = data.filter((s) => s.last_run && !s.last_run.ok).length;
  const pick = data.find((s) => s.name === (sel ?? data[0]?.name));
  return (
    <Page title="Data sources" intro="Scheduled runs that copy each tool's data into KPulse."
      right={<div className="row"><span className="pill ok">{data.length - failing} healthy</span>{failing > 0 && <span className="pill off">{failing} failing</span>}</div>}>
      <div className="stack" style={{ gap: 10 }}>
        <table className="srctable" style={{ minWidth: 720, tableLayout: "fixed", fontSize: 13, margin: "0 0 -6px" }}>
          <colgroup><col style={{ width: "34%" }} /><col style={{ width: "15%" }} /><col style={{ width: "20%" }} /><col style={{ width: "23%" }} /><col style={{ width: "8%" }} /></colgroup>
          <thead><tr><th scope="col">Job</th><th scope="col">Schedule</th><th scope="col">Last run</th><th scope="col">Result</th><th scope="col"><span className="sr">Actions</span></th></tr></thead>
        </table>
        {[...new Set(data.map((s) => s.tool))].map((tool) => {
          const jobs = data.filter((s) => s.tool === tool);
          const bad = jobs.filter((s) => s.last_run && !s.last_run.ok).length;
          return (
            <section key={tool} className="card scroll" style={{ padding: 0 }}>
              <header className="srchead" style={{ display: "flex", alignItems: "center", gap: 14, padding: "18px 22px 14px" }}>
                <ToolIcon tool={tool === "Gitea Actions" ? "Gitea" : tool} size={26} />
                <div style={{ flex: 1, display: "flex", alignItems: "baseline" }}>
                  <h2 style={{ margin: 0 }}>{tool}</h2>
                  <span className="k">{jobs.length} {jobs.length === 1 ? "job" : "jobs"}</span>
                </div>
                {bad > 0 && <span className="pill off">{bad} failing</span>}
              </header>
              <table className="srctable" style={{ minWidth: 720, tableLayout: "fixed", fontSize: 13 }} aria-label={`${tool} jobs`}>
                <colgroup><col style={{ width: "34%" }} /><col style={{ width: "15%" }} /><col style={{ width: "20%" }} /><col style={{ width: "23%" }} /><col style={{ width: "8%" }} /></colgroup>
                <tbody>{jobs.map((s) => (
                  <tr key={s.name} style={{ background: pick?.name === s.name ? "#FBF9F6" : undefined, cursor: "pointer" }} onClick={() => setSel(s.name)}>
                    <td><GoLink className="lnk" style={{ fontSize: 13, fontWeight: 600 }} href={`/settings/sources?${new URLSearchParams({ source: s.name })}`} onGo={() => setSel(s.name)}>{s.label}</GoLink></td><td>{every(s.every_minutes)}</td>
                    <td title={s.last_run ? `${day(s.last_run.started_at)} ${time(s.last_run.started_at)}` : undefined}>{s.last_run ? `${back(s.last_run.started_at)} · ${took(s.last_run)}` : "Never"}</td>
                    <td>{!s.last_run ? <span className="pill idle">Not run</span> : s.last_run.ok ? <><span className="pill ok">OK</span> <button className="lnk2" title="See the rows this run copied in" aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); openRows(s, false); }}>{s.last_run.rows} rows</button></> :
                <><span className="pill off">Failed</span> <span className="k">{s.last_run.error?.split(":")[0]}</span></>}</td>
                    <td style={{ textAlign: "right" }}>{me?.is_admin && <span style={{ display: "inline-flex", gap: 2, flexWrap: "nowrap", whiteSpace: "nowrap" }}>
                <button className="btn iconb" style={{ minHeight: 28 }} disabled={busy === s.name} aria-label={`Run ${s.label} now`} title={busy === s.name ? "Running…" : "Run now"} onClick={(e) => { e.stopPropagation(); run(s.name); }}><Icon name="Run" size={16} /></button>
                <button className="btn iconb" style={{ minHeight: 28 }} aria-label={`Configure ${s.label}`} title="Configure" onClick={(e) => { e.stopPropagation(); openRows(s, true); }}><Icon name="Configure" size={16} /></button></span>}</td>
                  </tr>))}</tbody>
              </table>
            </section>);
        })}
      </div>
      {pick && (
        <section className="card stack" style={{ gap: 12 }}>
          <h2 style={{ margin: 0 }}>{pick.label}: last {pick.history.length} {pick.history.length === 1 ? "run" : "runs"}</h2>
          {pick.history.length === 0 ? <p className="empty">No runs yet.</p> : <>
            <div role="img" aria-label={`${pick.history.filter((r) => r.ok).length} of ${pick.history.length} runs succeeded`} style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
              {[...pick.history].reverse().map((r) => <span key={r.id} title={`${day(r.started_at)} ${time(r.started_at)} ${r.ok ? "OK" : r.error}`} style={{ width: 18, height: 28, borderRadius: 4, background: r.ok ? "#2E7D5B" : "#A83232" }} />)}
            </div>
            <pre className="log">{pick.history[0].error ? `${pick.history[0].error}\n\n${pick.history[0].log}` : pick.history[0].log}</pre>
          </>}
        </section>
      )}
      {rowsOf && (
        <div className="mback" onMouseDown={(e) => { if (e.target === e.currentTarget) setRowsOf(null); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={`${rowsOf.label} rows`} style={{ minHeight: 0, maxHeight: "86vh", display: "flex", flexDirection: "column" }}>
            <header className="mhead">
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2>{rowsOf.label}: what is copied in</h2>
                <span className="k">From {rowsOf.tool}. Newest {recs.data?.[kind] ? Math.min(100, recs.data[kind].count) : ""} rows of each kind, with every column KPulse keeps.</span>
              </div>
              <button className="btn iconb" onClick={() => setRowsOf(null)} aria-label="Close" title="Close (Esc)"><Icon name="Close" size={18} /></button>
            </header>
            <div className="mbody" style={{ overflow: "auto" }}>
              {!recs.data ? <Loading error={recs.error} /> : recs.data.length === 0 && !cfg ? <p className="empty">No rows yet.</p> : <>
                <div className="row" style={{ marginBottom: 10 }}>{recs.data.map((k, i) => <button key={k.kind} className={i === kind ? "btn on" : "btn"} onClick={() => setKind(i)}>{k.kind} <span className="k">{k.count}</span></button>)}</div>
                {cfg && (
                  <div className="stack" style={{ gap: 10, marginBottom: 12 }}>
                    <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                      <label>Sync <select value={mins === 0 ? "manual" : "auto"} onChange={(e) => setMins(e.target.value === "manual" ? 0 : rowsOf.default_minutes || 60)}><option value="auto">automatically</option><option value="manual">manually (only when I press Run)</option></select></label>
                      {mins > 0 && <label>every <input type="number" min={1} style={{ width: 64 }} value={mins % 1440 === 0 ? mins / 1440 : mins % 60 === 0 ? mins / 60 : mins} onChange={(e) => setMins(Math.max(1, +e.target.value || 1) * unit(mins))} />
                        <select value={unit(mins)} onChange={(e) => setMins((mins / unit(mins)) * +e.target.value)}>{UNITS.map(([n, m]) => <option key={n} value={m}>{n}</option>)}</select></label>}
                      <span className="k">Default: {every(rowsOf.default_minutes).toLowerCase()}</span>
                    </div>
                    {recs.data[kind] && <div><span className="k">Columns to show for {recs.data[kind].kind} (the data is still copied in; this only changes what you see here)</span>
                      <div className="row" style={{ flexWrap: "wrap", gap: 12, marginTop: 6 }}>{recs.data[kind].columns.map((c) => { const id = `${recs.data![kind].kind}.${c}`; return <label key={id}><input type="checkbox" checked={!hid.includes(id)} onChange={(e) => setHid(e.target.checked ? hid.filter((h) => h !== id) : [...hid, id])} /> {c}</label>; })}</div></div>}
                    <div className="row"><button className="btn primary" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save"}</button><button className="btn" onClick={() => setCfg(false)}>Cancel</button></div>
                  </div>)}
                {recs.data[kind] && (() => { const k = recs.data[kind]; const idx = k.columns.map((c, j) => j).filter((j) => !(cfg ? hid : rowsOf.hidden).includes(`${k.kind}.${k.columns[j]}`)); return <table>
                  <thead><tr>{idx.map((j) => <th key={j} style={{ textAlign: "left" }}>{k.columns[j]}</th>)}</tr></thead>
                  <tbody>{k.rows.map((r, i) => <tr key={i}>{idx.map((j) => <td key={j} style={{ whiteSpace: "nowrap", maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis" }} title={String(r[j] ?? "")}>{r[j] === null || r[j] === undefined ? "" : String(r[j])}</td>)}</tr>)}</tbody>
                </table>; })()}
              </>}
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
