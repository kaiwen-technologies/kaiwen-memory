// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NATIVE_WINDOW_EVENT } from '../../../packages/app/src/state/window-lifecycle';
import desktopConfig from '../vite.desktop.config';

/** Set by the import above. */
const desktopEnv = {
  prototype: process.env.VITE_KAIWEN_PROTOTYPE,
  boundary: process.env.VITE_KAIWEN_PRIVACY_BOUNDARY,
};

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
    expect(main.additionalBrowserArgs).toBe(
      '--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --host-resolver-rules="MAP * ~NOTFOUND" --webrtc-ip-handling-policy=disable_non_proxied_udp',
    );
    expect(main.url).toBe('app');
    expect(main.devtools).toBe(false);
  });

  it('embeds the interface, makes no installer and opens no development server', () => {
    // Tauri also merges `tauri.<system>.conf.json`, and Cargo reads `.cargo/config.toml`
    expect(
      readdirSync(shell)
        .filter((name) => !['target', 'gen'].includes(name))
        .sort(),
    ).toEqual([
      'Cargo.lock',
      'Cargo.toml',
      'build.rs',
      'capabilities',
      'icons',
      'permissions',
      'src',
      'tauri.conf.json',
    ]);
    expect(config.build).toEqual({ frontendDist: '../dist' });
    expect(config.bundle.active).toBe(false);
    expect(config).not.toHaveProperty('plugins');
    expect(desktopConfig.build?.outDir).toBe('../desktop/dist');
  });

  it('has the two approved direct dependencies and no others', () => {
    const manifest = text('Cargo.toml');
    expect(manifest).not.toMatch(/^\[(features|patch|replace)/m);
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

  it('refuses page changes, new windows, downloads and device permissions', () => {
    const main = text('src/main.rs').replace(/\s+/g, ' ');
    expect(main).toContain(
      [
        'WebviewWindowBuilder::from_config(app, &config)?',
        '.on_navigation(boundary::is_bundled_page)',
        '.on_new_window(|_, _| NewWindowResponse::Deny)',
        '.on_download(|_, _| false)',
        '.on_permission_request(|_, _| PermissionResponse::Deny)',
        '.on_page_load(|_, _| lifecycle::page_loaded())',
        '.build()?;',
      ].join(' '),
    );
    expect(main.match(/WebviewWindowBuilder::|WindowBuilder::|WebviewBuilder::/g)).toHaveLength(1);
  });

  it('would refuse a command that is added later, and allows none', () => {
    expect(readdirSync(join(shell, 'permissions'))).toEqual(['none.toml']);
    const permission = text('permissions/none.toml').replace(/^#.*\n/gm, '');
    expect(permission).toBe(
      '[[permission]]\nidentifier = "no-command"\ndescription = "Allows no command."\n',
    );
  });

  it('runs four constant scripts in the page, which hide it, ask for a check or read one word', () => {
    const files = sources(join(shell, 'src'), /\.rs$/);
    const calls = files.flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/\beval\w*\(\s*(\w+)/g)].map(([, script]) => script),
    );
    expect(calls).toEqual(['script', 'script']);
    const [lifecycle] = text('src/lifecycle.rs').split('#[cfg(test)]') as [string];
    expect([...lifecycle.matchAll(/page\.(run|ask)\((\w+)/g)].map((m) => m[2])).toEqual([
      'COVER',
      'SHOWN',
      'DRAWN',
    ]);
    const event = (detail: string) =>
      `window.dispatchEvent(new CustomEvent('${NATIVE_WINDOW_EVENT}', { detail: '${detail}' }))`;
    const scripts = [...lifecycle.matchAll(/&str =\s*"([^"]*)";/g)].map(([, script]) => script);
    expect(scripts).toHaveLength(4);
    expect(scripts[3]).toBe("document.documentElement.classList.contains('dark')");
    expect(scripts[0]).toContain(`root.dataset.window = 'hidden'; ${event('hidden')}`);
    expect(scripts[1]).toBe("document.documentElement.dataset.window === 'covered'");
    expect(scripts[2]).toContain(`dataset.window = 'shown'; ${event('shown')}`);
    expect(lifecycle).not.toContain('format!');
    expect(desktopEnv).toEqual({ prototype: '1', boundary: '1' });
  });

  it('fills the empty window with the background of the theme', () => {
    const tokens = readFileSync(join(repo, 'packages/ui/src/styles/tokens.css'), 'utf8');
    // 0.145 is #0a0a0a
    expect([...tokens.matchAll(/--background: ([^;]+);/g)].map(([, color]) => color)).toEqual([
      'oklch(1 0 0)',
      'oklch(0.145 0 0)',
    ]);
    const lifecycle = text('src/lifecycle.rs');
    expect(lifecycle).toContain('LIGHT_BACKGROUND: Color = Color(255, 255, 255, 255)');
    expect(lifecycle).toContain('DARK_BACKGROUND: Color = Color(10, 10, 10, 255)');
  });

  it('calls few system functions, in one file, to hide the page and to hear about sleep and the lock', () => {
    const curtain = text('src/curtain.rs');
    expect([...curtain.matchAll(/\bfn (\w+)\([^)]*\)[^{;]*;/g)].map(([, name]) => name)).toEqual([
      'FindWindowExW',
      'ShowWindow',
      'RedrawWindow',
      'RegisterSuspendResumeNotification',
      'SetWindowSubclass',
      'RemoveWindowSubclass',
      'DefSubclassProc',
      'WTSRegisterSessionNotification',
      'WTSUnRegisterSessionNotification',
      'DwmFlush',
    ]);
  });

  it('registers no command and touches no daemon, token, file, process or network', () => {
    const files = [...sources(join(shell, 'src'), /\.rs$/), join(shell, 'build.rs')];
    expect(files.length).toBeGreaterThanOrEqual(3);
    const forbidden =
      /tauri::command|#\[command|invoke_handler|generate_handler|\.plugin\(|register_\w*uri_scheme|std::(net|fs|env|process::Command)|std::\{|TcpStream|KAIWEN_|\.token|Bearer|Authorization|open_devtools|initialization_script/;
    for (const file of files) {
      // the unit tests at the end of a file name the refused addresses
      const [code, tests, ...more] = readFileSync(file, 'utf8').split('#[cfg(test)]') as [
        string,
        ...string[],
      ];
      expect(more).toEqual([]);
      expect(tests ?? '\nmod tests {').toMatch(/^\r?\n *mod tests \{/);
      if (!file.endsWith('curtain.rs')) expect(code).not.toMatch(/\bunsafe\b/);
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
