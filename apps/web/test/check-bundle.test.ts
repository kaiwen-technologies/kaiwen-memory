// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PROTOTYPE_MARKERS,
  SHOWCASE_MARKERS,
  findShowcaseLeaks,
} from '../../../scripts/check-bundle.mjs';

const dirs: string[] = [];
function dist(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'kaiwen-bundle-'));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('fe:check-bundle', () => {
  it('passes a bundle without showcase markers', () => {
    expect(
      findShowcaseLeaks(dist({ 'index.html': '<html></html>', 'assets/index-abc.js': 'x' })),
    ).toEqual([]);
  });

  it('fails on every marker, in any file type', () => {
    for (const marker of SHOWCASE_MARKERS) {
      const leaks = findShowcaseLeaks(dist({ 'assets/index-abc.js': `a("${marker}")` }));
      expect(leaks.length, marker).toBe(1);
    }
  });

  it('fails on a showcase chunk file name', () => {
    expect(findShowcaseLeaks(dist({ 'assets/PreviewPage-123.js': '' })).length).toBe(1);
  });

  it('the Turkish catalogue marker is valid UTF-8 and is found in a bundle that contains the catalogue string', () => {
    const source = readFileSync(join(__dirname, '../../../scripts/check-bundle.mjs'));
    // a lone cp1254 byte (0xFE) would make the file invalid UTF-8 and the marker never match
    expect(() => new TextDecoder('utf-8', { fatal: true }).decode(source)).not.toThrow();
    const turkish = SHOWCASE_MARKERS.find((m) => m.includes('sentetik'))!;
    expect(turkish).toBe('Bu sayfadaki her şey sentetik');
    const leaks = findShowcaseLeaks(
      dist({ 'assets/index-abc.js': 'x="Bu sayfadaki her şey sentetik önizleme verisidir."' }),
    );
    expect(leaks.length).toBe(1);
  });

  it('fails on every prototype marker and on a prototype chunk file name', () => {
    expect(PROTOTYPE_MARKERS.length).toBeGreaterThanOrEqual(3);
    for (const marker of PROTOTYPE_MARKERS) {
      const leaks = findShowcaseLeaks(dist({ 'assets/index-abc.js': `a("${marker}")` }));
      expect(leaks.length, marker).toBe(1);
    }
    expect(findShowcaseLeaks(dist({ 'assets/PrototypeApp-123.js': '' })).length).toBe(1);
  });

  it('the Turkish prototype marker is found when the bundle contains the catalogue string', () => {
    const turkish = PROTOTYPE_MARKERS.find((m) => m.includes('sentetik'))!;
    expect(turkish).toBe('Demo ortam\u0131 \u2014 sentetik veri');
    const leaks = findShowcaseLeaks(
      dist({ 'assets/x.js': 'x="Demo ortamı — sentetik veri, arka plan hizmeti yok"' }),
    );
    expect(leaks.length).toBe(1);
  });
});
