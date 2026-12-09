// Counts as the site writes them: 1,000, never 1000 (Chime, 8 Dec 2026). Build time and in the browser alike, so a
// count a script rewrites keeps the build's format.
export const formatCount = (n: number) => n.toLocaleString('en-GB');
