import { useEffect } from "react";

declare global {
  interface Window {
    adsbygoogle?: Record<string, never>[];
  }
}

interface AdSlotProps {
  client: string;
  slot: string;
}

export function AdSlot({ client, slot }: AdSlotProps) {
  const enabled = /^ca-pub-\d+$/.test(client) && /^\d+$/.test(slot);

  useEffect(() => {
    if (!enabled) return;
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // Bloqueadores e preferências de consentimento podem impedir o carregamento.
    }
  }, [enabled]);

  if (!enabled) return null;

  return (
    <aside aria-label="Publicidade" className="shell my-12 min-h-[120px]">
      <p className="mb-2 text-center text-xs text-slate-400">Publicidade</p>
      <ins
        className="adsbygoogle"
        style={{ display: "block" }}
        data-ad-client={client}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
