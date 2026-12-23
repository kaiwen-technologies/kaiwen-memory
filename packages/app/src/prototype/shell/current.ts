import { matchPath, useLocation } from 'react-router';
import { PROTOTYPE_SCREENS, screenPaths, type ScreenDef } from '../routes';

export interface CurrentScreen {
  screen: ScreenDef;
  /** The address pattern that matched (e.g. `/app/memories/:memoryId`). */
  pattern: string;
  params: Record<string, string>;
}

/** The screen of an address, choosing the most specific pattern (static segments beat parameters). */
export function matchScreen(pathname: string): CurrentScreen | undefined {
  const candidates: (CurrentScreen & { rank: number })[] = [];
  for (const screen of PROTOTYPE_SCREENS) {
    for (const pattern of screenPaths(screen)) {
      const m = matchPath({ path: pattern, end: true }, pathname);
      if (m) {
        const params: Record<string, string> = {};
        for (const [k, v] of Object.entries(m.params)) if (v !== undefined) params[k] = v;
        candidates.push({ screen, pattern, params, rank: (pattern.match(/:/g) ?? []).length });
      }
    }
  }
  candidates.sort((a, b) => a.rank - b.rank);
  const best = candidates[0];
  return best && { screen: best.screen, pattern: best.pattern, params: best.params };
}

export function useCurrentScreen(): CurrentScreen | undefined {
  return matchScreen(useLocation().pathname);
}
