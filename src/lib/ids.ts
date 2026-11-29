// Ids that are unique on a page and the same on every build (#96 review N3): a counter kept on the page's own render
// (Astro.locals), so two copies of a component on one page differ and two builds of the same page write the same HTML.
export function pageId(locals: object, prefix: string): string {
  const l = locals as { vfIdCount?: number };
  l.vfIdCount = (l.vfIdCount ?? 0) + 1;
  return `${prefix}-${l.vfIdCount}`;
}
