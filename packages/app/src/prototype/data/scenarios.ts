import { WS } from './fixtures';
import type { Dataset } from './store';

/**
 * Demo scenarios. A scenario changes what the synthetic adapter answers; it never changes a real system.
 * The selection lives in memory only (nothing is stored).
 */
export const SCENARIO_IDS = [
  'normal',
  'empty',
  'loading',
  'error',
  'restricted',
  'conflict',
  'disconnected',
  'redacted',
] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];
export const DEFAULT_SCENARIO: ScenarioId = 'normal';

export function isScenarioId(v: unknown): v is ScenarioId {
  return typeof v === 'string' && (SCENARIO_IDS as readonly string[]).includes(v);
}

/** Restricted access: the caller may read this one workspace only; everything else is not visible. */
export const RESTRICTED_WORKSPACE_ID = WS.lab;
/** Restricted access: a project inside the visible workspace whose records are hidden (and never counted). */
export const RESTRICTED_HIDDEN_PROJECT_ID = 'prj_pipeline';
/** Redacted content: every memory of this project was redacted by its owner. */
export const REDACTED_PROJECT_ID = 'prj_portal';
/** Loading: how long every answer is delayed. */
export const LOADING_DELAY_MS = 1200;

export function datasetFor(scenario: ScenarioId): Dataset {
  return scenario === 'empty' ? 'empty' : 'normal';
}
