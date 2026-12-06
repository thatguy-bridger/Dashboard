import type { CSSProperties } from "react";

/** An event's tags as small #tags under its name (see lib/evtitle.ts). The # takes the event's colour. */
export function EvTags({ tags, color, className }: { tags: string[]; color?: string | null; className?: string }) {
  if (!tags.length) return null;
  return (
    <div className={`ev-tags ${className ?? ""}`} style={color ? ({ ["--c" as string]: color } as CSSProperties) : undefined}>
      {tags.map((t) => <span key={t} className="ev-tag"><i>#</i>{t}</span>)}
    </div>
  );
}
