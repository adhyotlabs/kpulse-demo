/** The important links of an initiative, taken from its release doc in the wiki. A name with nothing behind it is greyed out. */
import { Icon } from "./Icons";

const LABELS = ["Release Doc", "Penpot", "Spec", "Design", "Flow", "Test Plan"];

export function LinksBar({ links, onFlow }: { links: Record<string, string>; onFlow?: () => void }) {
  return (
    <div className="lbar" aria-label="Important links">
      {LABELS.map((l) => l === "Flow" && onFlow
        ? <button key={l} type="button" className="lchip" onClick={onFlow} title="See the flow diagram"><Icon name={l} size={15} />{l}</button>
        : links[l]
        ? <a key={l} className="lchip" href={links[l]} target="_blank" rel="noopener noreferrer" title={`Open ${l} in a new tab`}><Icon name={l} size={15} />{l}</a>
        : <span key={l} className="lchip unset" aria-disabled="true" title={`${l}: no link yet`}><Icon name={l} size={15} />{l}</span>)}
    </div>
  );
}
