// Event titles from Permuta can start with a tag in brackets, the house style for shared calendars:
// "(Crescent 1st Ward) Church - First Sunday". On screen the name stands alone and the tag goes under it as a small #tag.

const LEAD = /^\(([^()]{1,48})\)\s*/;

/** The name without its leading "(tag)"s, and the tags. A title that is only a tag keeps it as the name. */
export function splitTag(title: string | null | undefined): { name: string; tags: string[] } {
  const whole = (title ?? "").trim();
  let t = whole;
  const tags: string[] = [];
  for (let m = t.match(LEAD); m; m = t.match(LEAD)) { const tag = m[1].trim(); if (tag) tags.push(tag); t = t.slice(m[0].length); }
  t = t.replace(/^[-–—:·|]\s*/, "").trim();
  return t ? { name: t, tags } : { name: whole, tags: [] };
}
