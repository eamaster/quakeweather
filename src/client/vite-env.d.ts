/// <reference types="vite/client" />

declare const __PUBLIC_REPOSITORY__: string | null | undefined;

interface ImportMetaEnv {
  readonly VITE_MAPBOX_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

