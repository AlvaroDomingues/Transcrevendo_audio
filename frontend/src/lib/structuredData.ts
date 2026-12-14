import { publicConfig } from "./publicConfig";

/** JSON-LD da aplicação, inserido inline no <head> pela pré-renderização. */
export function structuredData(): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "Transcreve",
    url: `${publicConfig.publicUrl}/`,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Web",
    inLanguage: "pt-BR",
    offers: { "@type": "Offer", price: "0", priceCurrency: "BRL" },
  }).replaceAll("<", "\\u003c");
}
