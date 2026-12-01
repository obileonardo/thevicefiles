// The game logo a picture-less crossover card shows (Card's glowLogo; Chime, 1 Dec 2026: a wall of identical
// "ROCKSTAR CROSSOVER" tiles). Kept apart from media.ts so games.ts (which reads the file system) loads only here.
import type { Find } from './content';
import { gamesOfFind, logoOf } from './games';

export const glowLogoOf = (f: Find) => {
  if (f.spoiler || f.mature) return null;
  const g = gamesOfFind(f)[0];
  return g ? logoOf(g)?.src ?? null : null;
};
