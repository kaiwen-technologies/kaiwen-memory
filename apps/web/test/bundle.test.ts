// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { build, type Rollup } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Strings that exist only in the Node-only SDK runtime; none may reach a browser bundle. */
const SDK_RUNTIME_MARKERS = [
  '@kaiwen-technologies/memory', // SDK_NAME (user-agent)
  'KaiwenSdkError',
  'NodeFetchTransport',
  'UnsupportedEnvironmentError',
  'node:crypto',
  'node:fs',
  'node:net',
  'node:http',
];

/** Strings that exist only in the product prototype (WP-06I) and its lazily registered catalogues. */
const PROTOTYPE_MARKERS = [
  'kaiwen-prototype-sentinel',
  'Demo environment \u2014 synthetic data, no daemon',
  'Demo ortam\u0131 \u2014 sentetik veri',
  'Acme Demo Studio',
];

async function bundle(
  previewFlag: string | undefined,
  prototypeFlag?: string,
): Promise<{ file: string; code: string }[]> {
  if (previewFlag === undefined) delete process.env.VITE_KAIWEN_PREVIEW;
  else process.env.VITE_KAIWEN_PREVIEW = previewFlag;
  if (prototypeFlag === undefined) delete process.env.VITE_KAIWEN_PROTOTYPE;
  else process.env.VITE_KAIWEN_PROTOTYPE = prototypeFlag;
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production'; // vitest sets 'test', which would make import.meta.env.DEV true
  let result: Rollup.RollupOutput | Rollup.RollupOutput[];
  try {
    result = (await build({
      root,
      mode: 'production',
      logLevel: 'silent',
      build: { write: false, outDir: 'dist-test-unused', emptyOutDir: false },
    })) as Rollup.RollupOutput | Rollup.RollupOutput[];
  } finally {
    process.env.NODE_ENV = previousNodeEnv;
  }
  const outputs = Array.isArray(result) ? result : [result];
  return outputs
    .flatMap((o) => o.output)
    .filter((o): o is Rollup.OutputChunk => o.type === 'chunk')
    .map((c) => ({ file: c.fileName, code: c.code }));
}

afterEach(() => {
  delete process.env.VITE_KAIWEN_PREVIEW;
  delete process.env.VITE_KAIWEN_PROTOTYPE;
});

describe('production bundle', () => {
  it('contains no SDK runtime marker (default build and with the preview included)', async () => {
    for (const flag of [undefined, '1']) {
      const chunks = await bundle(flag);
      expect(chunks.length).toBeGreaterThan(0);
      for (const { file, code } of chunks) {
        for (const marker of SDK_RUNTIME_MARKERS) {
          expect(
            code.includes(marker),
            `${file} (preview=${flag ?? 'unset'}) contains "${marker}"`,
          ).toBe(false);
        }
      }
    }
  }, 180_000);

  it('excludes the preview page unless VITE_KAIWEN_PREVIEW=1', async () => {
    const without = await bundle(undefined);
    expect(without.some((c) => c.code.includes('data-section-heading'))).toBe(false);
    expect(without.some((c) => /PreviewPage/.test(c.file))).toBe(false);
    const withPreview = await bundle('1');
    expect(withPreview.some((c) => c.code.includes('data-section-heading'))).toBe(true);
    expect(withPreview.some((c) => /PreviewPage/.test(c.file))).toBe(true);
    // the preview build does not drag the prototype in
    expect(withPreview.some((c) => c.code.includes('kaiwen-prototype-sentinel'))).toBe(false);
  }, 180_000);

  it('excludes the product prototype (code, fixtures and EN/TR strings) unless VITE_KAIWEN_PROTOTYPE=1', async () => {
    for (const previewFlag of [undefined, '1']) {
      const without = await bundle(previewFlag);
      for (const marker of PROTOTYPE_MARKERS)
        expect(
          without.some((c) => c.code.includes(marker)),
          `${marker} (preview=${previewFlag ?? 'unset'})`,
        ).toBe(false);
      expect(without.some((c) => /PrototypeApp|DataRouterApp/.test(c.file))).toBe(false);
      // the data router (needed only by the prototype's navigation blocker) is not in the production bundle either
      expect(
        without.some(
          (c) => c.code.includes('createBrowserRouter') || c.code.includes('useBlocker'),
        ),
      ).toBe(false);
    }
    // the markers are real: a build with the flag does contain every one of them
    const withPrototype = await bundle(undefined, '1');
    for (const marker of PROTOTYPE_MARKERS)
      expect(
        withPrototype.some((c) => c.code.includes(marker)),
        marker,
      ).toBe(true);
    expect(withPrototype.some((c) => /PrototypeApp/.test(c.file))).toBe(true);
    // and the preview is still excluded from it
    expect(withPrototype.some((c) => c.code.includes('data-section-heading'))).toBe(false);
  }, 240_000);
});
