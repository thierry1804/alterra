/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** Horodatage du build, injecté par vite.config.ts. */
declare const __BUILD_DATE__: string;

interface ImportMetaEnv {
  readonly VITE_ADMIN_ORIGIN?: string;
  readonly VITE_BIO_BRIDGE_PACKAGE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
