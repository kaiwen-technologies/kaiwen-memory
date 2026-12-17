// Minimal typing of the Vite build-time environment used by this package (apps/web adds `vite/client`).
interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly VITE_KAIWEN_PREVIEW?: string;
  readonly VITE_KAIWEN_PROTOTYPE?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
