// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import desktopConfig from '../vite.desktop.config';

/**
 * The boundary of the desktop shell (WP-06K step K3), checked on its sources. This runs in the required `frontend`
 * check, so the shell cannot gain a command, a permission, a dependency or an address without changing this file.
 */
const repo = fileURLToPath(new URL('../../..', import.meta.url));
const shell = join(repo, 'apps/desktop/src-tauri');
const text = (path: string) => readFileSync(join(shell, path), 'utf8').replaceAll('\r\n', '\n');

function sources(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((f) => f.isFile() && pattern.test(f.name) && !f.parentPath.includes('node_modules'))
    .map((f) => join(f.parentPath, f.name));
}

describe('desktop shell boundary', () => {
  const config = JSON.parse(text('tauri.conf.json'));

  it('has exactly one capability, and it grants nothing', () => {
    expect(readdirSync(join(shell, 'capabilities'))).toEqual(['main.json']);
    const capability = JSON.parse(text('capabilities/main.json'));
    expect(capability.permissions).toEqual([]);
    expect(capability.windows).toEqual(['main']);
    expect(capability.local).toBe(true);
    expect(capability).not.toHaveProperty('remote');
    expect(config.app.security.capabilities).toEqual(['main']);
  });

  it('uses the strict policy, without an exception', () => {
    expect(config.app.security.csp).toEqual({
      'default-src': "'none'",
      'script-src': "'self'",
      'style-src': "'self'",
      'img-src': "'self' data:",
      'font-src': "'self'",
      'connect-src': 'ipc: http://ipc.localhost',
      'base-uri': "'none'",
      'form-action': "'none'",
      'frame-ancestors': "'none'",
      'object-src': "'none'",
    });
    expect(config.app.security).not.toHaveProperty('devCsp');
    expect(config.app.security).not.toHaveProperty('dangerousDisableAssetCspModification');
  });

  it('gives the webview no network on Windows, where a cancelled page change still sends its request', () => {
    const [main, ...others] = config.app.windows;
    expect(others).toEqual([]);
    expect(main.additionalBrowserArgs).toContain('--host-resolver-rules="MAP * ~NOTFOUND"');
    expect(main.additionalBrowserArgs).toContain(
      '--webrtc-ip-handling-policy=disable_non_proxied_udp',
    );
    expect(main.additionalBrowserArgs).not.toMatch(/remote-debugging|disable-web-security|EXCLUDE/);
    expect(main.devtools).toBe(false);
  });

  it('embeds the interface, makes no installer and opens no development server', () => {
    expect(config.build).toEqual({ frontendDist: '../dist' });
    expect(config.bundle.active).toBe(false);
    expect(config).not.toHaveProperty('plugins');
    expect(desktopConfig.build?.outDir).toBe('../desktop/dist');
  });

  it('has the two approved direct dependencies and no others', () => {
    const manifest = text('Cargo.toml');
    const direct = [...manifest.matchAll(/^([\w-]+) = \{ version = "([^"]+)"(.*)\}$/gm)].map(
      ([, name, version, rest]) => `${name} ${version}${rest}`,
    );
    expect(direct).toEqual([
      'tauri-build =2.8.1, default-features = false ',
      'tauri =2.13.1, default-features = false, features = ["wry", "custom-protocol"] ',
      'tauri =2.13.1, default-features = false, features = ["common-controls-v6"] ',
      'tauri =2.13.1, default-features = false, features = ["x11"] ',
    ]);
    const sections = [...manifest.matchAll(/^\[(.*dependencies.*)\]$/gm)].map(([, name]) => name);
    expect(sections).toEqual([
      'build-dependencies',
      'dependencies',
      "target.'cfg(windows)'.dependencies",
      'target.\'cfg(target_os = "linux")\'.dependencies',
    ]);
    // `name = "1"` and `name.version = ...` would escape the pattern above
    const inDependencies = manifest
      .split(/^(?=\[)/m)
      .filter((section) => /^\[.*dependencies/.test(section))
      .flatMap((section) => section.split('\n').slice(1))
      .filter((line) => line.trim() && !line.startsWith('#'));
    expect(inDependencies).toHaveLength(direct.length);
    expect(text('Cargo.lock')).not.toMatch(/name = "(tauri-plugin|rusqlite)/);
  });

  it('registers no command and touches no daemon, token, file, process or network', () => {
    const files = [...sources(join(shell, 'src'), /\.rs$/), join(shell, 'build.rs')];
    expect(files.length).toBeGreaterThanOrEqual(3);
    const forbidden =
      /tauri::command|#\[command|invoke_handler|generate_handler|\.plugin\(|register_\w*uri_scheme|std::(net|fs|env|process::Command)|TcpStream|unsafe |KAIWEN_|\.token|Bearer|Authorization|open_devtools|initialization_script|\beval\(/;
    for (const file of files) {
      // the unit tests at the end of a file name the refused addresses
      const code = readFileSync(file, 'utf8').split('#[cfg(test)]')[0]!;
      expect(code.match(forbidden)?.[0], relative(repo, file)).toBeUndefined();
      expect(code, relative(repo, file)).not.toMatch(/127\.0\.0\.1|\b7077\b/);
    }
    expect(text('build.rs')).toContain('.commands(&[])');
  });

  it('no interface source writes a <style> element, which the policy would block', () => {
    const files = ['packages/app/src', 'packages/ui/src', 'apps/web/src'].flatMap((dir) =>
      sources(join(repo, dir), /\.tsx?$/),
    );
    expect(files.length).toBeGreaterThan(100);
    const offenders = files.filter((file) => {
      const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
      return /<style[\s>]|createElement\(['"]style['"]/.test(code);
    });
    expect(offenders.map((file) => relative(repo, file))).toEqual([]);
  });
});
