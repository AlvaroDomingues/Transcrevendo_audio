function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export const publicConfig = {
  publicUrl: (import.meta.env.VITE_PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, ""),
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || "",
  maxFileSizeMb: positiveInteger(import.meta.env.VITE_MAX_FILE_SIZE_MB, 500),
  maxDurationMinutes: positiveInteger(import.meta.env.VITE_MAX_DURATION_MINUTES, 120),
  retentionHours: positiveInteger(import.meta.env.VITE_RETENTION_HOURS, 24),
  adsenseClient: import.meta.env.VITE_ADSENSE_CLIENT || "",
  adsenseHomeSlot: import.meta.env.VITE_ADSENSE_HOME_SLOT || "",
  adsenseFooterSlot: import.meta.env.VITE_ADSENSE_FOOTER_SLOT || "",
  transcriptionProvider: import.meta.env.VITE_TRANSCRIPTION_PROVIDER || "local",
};
