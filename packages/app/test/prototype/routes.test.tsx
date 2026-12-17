import { productEn, productTr } from '@kaiwen-technologies/i18n/product';
import { screen } from '@testing-library/react';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRoutes, isPrototypeEnabled } from '../../src/routes';
import {
  type NavGroupId,
  PROTOTYPE_SCREENS,
  SCREEN_IDS,
  buildPath,
  navScreens,
  screenPaths,
} from '../../src/prototype/routes';
import { matchScreen } from '../../src/prototype/shell/current';
import { renderPrototype } from './helpers';

const srcDir = join(__dirname, '../../src/prototype');

function keysOf(o: unknown, prefix = ''): string[] {
  return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : keysOf(v, `${prefix}${k}.`),
  );
}

describe('prototype route registry', () => {
  it('has exactly one entry per screen, in the documented groups and under /app', () => {
    expect(PROTOTYPE_SCREENS.map((s) => s.id)).toEqual([...SCREEN_IDS]);
    expect(new Set(SCREEN_IDS).size).toBe(22);
    const all = PROTOTYPE_SCREENS.flatMap(screenPaths);
    expect(new Set(all).size).toBe(all.length);
    for (const p of all) expect(p === '/app' || p.startsWith('/app/'), p).toBe(true);
    const ids = (g: NavGroupId) => navScreens(g).map((s) => s.id);
    expect(ids('general')).toEqual(['overview', 'search', 'activity']);
    expect(ids('knowledge')).toEqual(['memories', 'workspaces', 'projects', 'graph']);
    expect(ids('versionControl')).toEqual(['history', 'branches', 'conflicts', 'impact']);
    expect(ids('agents')).toEqual(['agents', 'sessions', 'context', 'operations', 'retrieval']);
    expect(ids('system')).toEqual(['settings', 'privacy', 'backup', 'diagnostics']);
  });

  it('declares every capability status honestly, and uses all four', () => {
    const by = (c: string) => PROTOTYPE_SCREENS.filter((s) => s.capability === c).map((s) => s.id);
    expect(by('planned')).toEqual(['onboarding']);
    expect(by('experimental')).toEqual(['branches', 'conflicts', 'retrieval']);
    for (const c of ['implemented-backend', 'mock-experience'])
      expect(by(c).length).toBeGreaterThan(0);
  });

  it('has a feature page file, a catalogue entry in both languages and an icon for every screen', () => {
    const en = productEn as unknown as Record<string, { title: string; description: string }>;
    const tr = productTr as unknown as Record<string, { title: string; description: string }>;
    for (const s of PROTOTYPE_SCREENS) {
      expect(existsSync(join(srcDir, 'features', s.id, 'Page.tsx')), s.id).toBe(true);
      expect(en[s.id]?.title, s.id).toBeTruthy();
      expect(en[s.id]?.description, s.id).toBeTruthy();
      expect(tr[s.id]?.title, s.id).toBeTruthy();
      expect(tr[s.id]?.description, s.id).toBeTruthy();
      expect(s.titleKey).toBe(`product.${s.id}.title`);
      expect(s.icon).toBeTruthy();
    }
  });

  it('the Turkish catalogue has exactly the keys of the English one, none empty', () => {
    expect(keysOf(productTr).sort()).toEqual(keysOf(productEn).sort());
    const empty = keysOf(productTr).filter((k) => {
      const v = k
        .split('.')
        .reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], productTr);
      return typeof v !== 'string' || v.trim() === '';
    });
    expect(empty).toEqual([]);
  });

  it('is absent from the production route table and gated by the same rule as /preview', () => {
    expect(createRoutes({ previewEnabled: false }).map((r) => r.path)).toEqual(['/', '*']);
    expect(
      createRoutes({ previewEnabled: false, prototypeEnabled: false }).map((r) => r.path),
    ).toEqual(['/', '*']);
    expect(
      createRoutes({ previewEnabled: false, prototypeEnabled: true }).map((r) => r.path),
    ).toEqual(['/', '/app/*', '*']);
    expect(isPrototypeEnabled({ DEV: true })).toBe(true);
    expect(isPrototypeEnabled({ DEV: false, VITE_KAIWEN_PROTOTYPE: '1' })).toBe(true);
    expect(isPrototypeEnabled({ DEV: false })).toBe(false);
    expect(isPrototypeEnabled({ DEV: false, VITE_KAIWEN_PROTOTYPE: '0' })).toBe(false);
  });

  it('picks the most specific screen for an address', () => {
    expect(matchScreen('/app')?.screen.id).toBe('overview');
    expect(matchScreen('/app/memories/new')?.screen.id).toBe('editor');
    expect(matchScreen('/app/memories/mem_acme_001')?.screen.id).toBe('memories');
    expect(matchScreen('/app/memories/mem_acme_001/edit')?.screen.id).toBe('editor');
    expect(matchScreen('/app/history/cmt_acme_0001')?.params).toEqual({
      commitId: 'cmt_acme_0001',
    });
    expect(matchScreen('/app/nowhere')).toBeUndefined();
    expect(buildPath('/app/memories/:memoryId/edit', { memoryId: 'a b' })).toBe(
      '/app/memories/a%20b/edit',
    );
  });
});

describe('every screen routes end to end', () => {
  const addresses = PROTOTYPE_SCREENS.flatMap((s) =>
    screenPaths(s).map(
      (p) =>
        [
          s.id,
          buildPath(p, {
            memoryId: 'mem_acme_001',
            workspaceId: 'ws_acme',
            projectId: 'prj_billing',
            commitId: 'cmt_acme_0001',
            agentId: 'agt_claude',
            sessionId: 'ses_001',
          }),
        ] as const,
    ),
  );
  it.each(addresses)('%s renders its header at %s', async (id, path) => {
    renderPrototype({ path });
    const screenDef = PROTOTYPE_SCREENS.find((s) => s.id === id)!;
    const title = (productEn as unknown as Record<string, { title: string }>)[id]!.title;
    expect(screenDef).toBeDefined();
    const h1 = await screen.findByRole('heading', { level: 1, name: title });
    expect(h1).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText('Placeholder')).toBeInTheDocument();
  });

  it('shows a not-found state for an unknown address under /app', async () => {
    renderPrototype({ path: '/app/nowhere' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
  });
});

describe('sources', () => {
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(p) ? [p] : [];
    });
  }
  it('prototype components contain no hard-coded user-facing JSX text or attribute text', () => {
    const offenders: string[] = [];
    const tsx = files(srcDir).filter((p) => p.endsWith('.tsx'));
    expect(tsx.length).toBeGreaterThan(30);
    for (const f of tsx) {
      const src = readFileSync(f, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      for (const m of src.matchAll(/>\s*([A-Za-z][A-Za-z' ,.!?-]{2,}[A-Za-z.!?])\s*</g))
        offenders.push(`${f}: ${m[1]}`);
      for (const m of src.matchAll(/\b(aria-label|placeholder|title|alt)="([^"{}]+)"/g))
        offenders.push(`${f}: ${m[0]}`);
    }
    expect(offenders).toEqual([]);
  });

  it('opens no connection and uses no web storage: no fetch, XHR, WebSocket, EventSource, localStorage, sessionStorage, IndexedDB or cookie access', () => {
    const offenders: string[] = [];
    for (const f of files(srcDir)) {
      const src = readFileSync(f, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      for (const m of src.matchAll(
        /\b(fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie)/g,
      ))
        offenders.push(`${f}: ${m[1]}`);
    }
    expect(offenders).toEqual([]);
  });
});
