/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base da API. Em dev o proxy do Vite resolve `/api/v1`. */
  readonly VITE_API_BASE?: string;
  /** Token opcional quando o servidor roda com APP_TOKEN. */
  readonly VITE_APP_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
