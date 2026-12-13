/** Links that keep the app's own click behaviour but are real <a href>s, so they can be opened in a new tab, copied, shared,
 *  and followed by an AI colleague (who can only open links). A plain click does exactly what the old button did, without a reload. */
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";

/** The address that opens an initiative, epic or theme panel on a page: `<page>?item=initiative/<key>`. */
export const itemHref = (page: string, item: string) => `${page}?${new URLSearchParams({ item })}`;

export function GoLink({ href, onGo, children, ...rest }: { href: string; onGo: () => void; children?: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick">) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;  // new tab, new window, download: the browser's own
    e.preventDefault();
    onGo();
  };
  return <a href={href} onClick={click} {...rest}>{children}</a>;
}
