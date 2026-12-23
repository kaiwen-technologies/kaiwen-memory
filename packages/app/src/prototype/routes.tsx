import type { ParseKeys } from '@kaiwen-technologies/i18n';
import {
  ActivityIcon,
  BotIcon,
  DatabaseBackupIcon,
  FolderKanbanIcon,
  GitBranchIcon,
  GitCompareArrowsIcon,
  GitForkIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  LayersIcon,
  LifeBuoyIcon,
  LockKeyholeIcon,
  NetworkIcon,
  NotebookTextIcon,
  PencilLineIcon,
  ScanSearchIcon,
  SearchIcon,
  SettingsIcon,
  SparklesIcon,
  StethoscopeIcon,
  TerminalSquareIcon,
  Building2Icon,
  type LucideIcon,
} from 'lucide-react';
import * as React from 'react';

/**
 * How much of a screen is real. Decided against contracts/api-catalogue.json, never by ambition:
 * - `implemented-backend`: the daemon API has the operations behind the screen (here they run on synthetic data).
 * - `mock-experience`: no daemon API for the concept yet; the screen simulates it (`proto.*` operation ids).
 * - `experimental`: internal and experimental in the daemon (catalogue `not_exposed`); not a stable contract.
 * - `planned`: planned only; nothing behind it exists.
 */
export type Capability = 'implemented-backend' | 'mock-experience' | 'experimental' | 'planned';

export type NavGroupId = 'general' | 'knowledge' | 'versionControl' | 'agents' | 'system';
export const NAV_GROUPS: readonly NavGroupId[] = [
  'general',
  'knowledge',
  'versionControl',
  'agents',
  'system',
];

export const SCREEN_IDS = [
  'onboarding',
  'overview',
  'search',
  'activity',
  'memories',
  'editor',
  'workspaces',
  'projects',
  'graph',
  'history',
  'branches',
  'conflicts',
  'impact',
  'agents',
  'sessions',
  'context',
  'operations',
  'retrieval',
  'settings',
  'privacy',
  'backup',
  'diagnostics',
] as const;
export type ScreenId = (typeof SCREEN_IDS)[number];

export interface ScreenDef {
  /** Also the feature directory name (`features/<id>/Page.tsx`) and the catalogue key (`product.<id>`). */
  id: ScreenId;
  /** Primary address. Always under `/app`. */
  path: string;
  /** Further addresses served by the same page (detail and creation routes). */
  extraPaths: readonly string[];
  group: NavGroupId;
  /** Whether the sidebar lists it (screens reached from another screen, or first-run screens, do not). */
  showInNav: boolean;
  /** Parent screen for the breadcrumb. */
  parent?: ScreenId;
  titleKey: ParseKeys;
  descriptionKey: ParseKeys;
  icon: LucideIcon;
  capability: Capability;
  /** The feature page. Feature agents replace the file, never this registry. */
  Page: React.LazyExoticComponent<React.ComponentType>;
}

export const PROTOTYPE_BASE_PATH = '/app';

function screen(
  id: ScreenId,
  def: Omit<ScreenDef, 'id' | 'titleKey' | 'descriptionKey' | 'extraPaths' | 'showInNav'> &
    Partial<Pick<ScreenDef, 'extraPaths' | 'showInNav'>>,
): ScreenDef {
  return {
    id,
    extraPaths: [],
    showInNav: true,
    ...def,
    titleKey: `product.${id}.title` as ParseKeys,
    descriptionKey: `product.${id}.description` as ParseKeys,
  };
}

interface PageModule {
  default: React.ComponentType;
}
interface PageLoader {
  (): Promise<PageModule>;
}
const lazyPage = (loader: PageLoader) => React.lazy(loader);

/** Every screen of the prototype, in navigation order. */
export const PROTOTYPE_SCREENS: readonly ScreenDef[] = [
  screen('onboarding', {
    path: '/app/welcome',
    group: 'general',
    showInNav: false,
    icon: SparklesIcon,
    capability: 'planned',
    Page: lazyPage(() => import('./features/onboarding/Page')),
  }),
  screen('overview', {
    path: '/app',
    group: 'general',
    icon: LayoutDashboardIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/overview/Page')),
  }),
  screen('search', {
    path: '/app/search',
    group: 'general',
    icon: SearchIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/search/Page')),
  }),
  screen('activity', {
    path: '/app/activity',
    group: 'general',
    icon: ActivityIcon,
    capability: 'mock-experience',
    Page: lazyPage(() => import('./features/activity/Page')),
  }),
  screen('memories', {
    path: '/app/memories',
    extraPaths: ['/app/memories/:memoryId'],
    group: 'knowledge',
    icon: NotebookTextIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/memories/Page')),
  }),
  screen('editor', {
    path: '/app/memories/:memoryId/edit',
    extraPaths: ['/app/memories/new'],
    group: 'knowledge',
    showInNav: false,
    parent: 'memories',
    icon: PencilLineIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/editor/Page')),
  }),
  screen('workspaces', {
    path: '/app/workspaces',
    extraPaths: ['/app/workspaces/:workspaceId'],
    group: 'knowledge',
    icon: Building2Icon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/workspaces/Page')),
  }),
  screen('projects', {
    path: '/app/projects',
    extraPaths: ['/app/projects/:projectId'],
    group: 'knowledge',
    icon: FolderKanbanIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/projects/Page')),
  }),
  screen('graph', {
    path: '/app/graph',
    group: 'knowledge',
    icon: NetworkIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/graph/Page')),
  }),
  screen('history', {
    path: '/app/history',
    extraPaths: ['/app/history/:commitId'],
    group: 'versionControl',
    icon: HistoryIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/history/Page')),
  }),
  screen('branches', {
    path: '/app/branches',
    group: 'versionControl',
    icon: GitBranchIcon,
    capability: 'experimental',
    Page: lazyPage(() => import('./features/branches/Page')),
  }),
  screen('conflicts', {
    path: '/app/conflicts',
    group: 'versionControl',
    icon: GitCompareArrowsIcon,
    capability: 'experimental',
    Page: lazyPage(() => import('./features/conflicts/Page')),
  }),
  screen('impact', {
    path: '/app/impact',
    group: 'versionControl',
    icon: GitForkIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/impact/Page')),
  }),
  screen('agents', {
    path: '/app/agents',
    extraPaths: ['/app/agents/:agentId'],
    group: 'agents',
    icon: BotIcon,
    capability: 'mock-experience',
    Page: lazyPage(() => import('./features/agents/Page')),
  }),
  screen('sessions', {
    path: '/app/sessions',
    extraPaths: ['/app/sessions/:sessionId'],
    group: 'agents',
    icon: TerminalSquareIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/sessions/Page')),
  }),
  screen('context', {
    path: '/app/context',
    group: 'agents',
    icon: LayersIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/context/Page')),
  }),
  screen('operations', {
    path: '/app/operations',
    group: 'agents',
    icon: LifeBuoyIcon,
    capability: 'mock-experience',
    Page: lazyPage(() => import('./features/operations/Page')),
  }),
  screen('retrieval', {
    path: '/app/retrieval',
    group: 'agents',
    icon: ScanSearchIcon,
    capability: 'experimental',
    Page: lazyPage(() => import('./features/retrieval/Page')),
  }),
  screen('settings', {
    path: '/app/settings',
    group: 'system',
    icon: SettingsIcon,
    capability: 'mock-experience',
    Page: lazyPage(() => import('./features/settings/Page')),
  }),
  screen('privacy', {
    path: '/app/privacy',
    group: 'system',
    icon: LockKeyholeIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/privacy/Page')),
  }),
  screen('backup', {
    path: '/app/backup',
    group: 'system',
    icon: DatabaseBackupIcon,
    capability: 'implemented-backend',
    Page: lazyPage(() => import('./features/backup/Page')),
  }),
  screen('diagnostics', {
    path: '/app/diagnostics',
    group: 'system',
    icon: StethoscopeIcon,
    capability: 'mock-experience',
    Page: lazyPage(() => import('./features/diagnostics/Page')),
  }),
];

export function screenById(id: ScreenId): ScreenDef {
  const s = PROTOTYPE_SCREENS.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown screen ${id}`);
  return s;
}

/** All addresses of a screen (primary first). */
export const screenPaths = (s: ScreenDef): string[] => [s.path, ...s.extraPaths];

/** Navigation entries of a group, in registry order. */
export const navScreens = (group: NavGroupId): ScreenDef[] =>
  PROTOTYPE_SCREENS.filter((s) => s.group === group && s.showInNav);

/** Builds a concrete address from a pattern, e.g. `buildPath('/app/memories/:memoryId', { memoryId })`. */
export function buildPath(pattern: string, params: Record<string, string> = {}): string {
  return pattern.replace(/:([A-Za-z]+)/g, (_, k: string) => encodeURIComponent(params[k] ?? ''));
}
