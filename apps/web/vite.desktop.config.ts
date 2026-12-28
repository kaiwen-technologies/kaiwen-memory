import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config';

/**
 * The same interface, built for the desktop shell (WP-06K step K3): the synthetic prototype and the privacy boundary
 * are switched on and the output goes where the shell embeds it. The default web build is not affected.
 */
process.env.VITE_KAIWEN_PROTOTYPE = '1';
process.env.VITE_KAIWEN_PRIVACY_BOUNDARY = '1';
delete process.env.VITE_KAIWEN_PREVIEW;

export default mergeConfig(
  base,
  defineConfig({ build: { outDir: '../desktop/dist', emptyOutDir: true } }),
);
