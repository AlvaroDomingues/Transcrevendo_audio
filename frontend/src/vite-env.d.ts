/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_PUBLIC_URL?: string;
  readonly VITE_SUPPORT_EMAIL?: string;
  readonly VITE_MAX_FILE_SIZE_MB?: string;
  readonly VITE_MAX_DURATION_MINUTES?: string;
  readonly VITE_RETENTION_HOURS?: string;
  readonly VITE_ADSENSE_CLIENT?: string;
  readonly VITE_ADSENSE_HOME_SLOT?: string;
  readonly VITE_ADSENSE_FOOTER_SLOT?: string;
  readonly VITE_TRANSCRIPTION_PROVIDER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
