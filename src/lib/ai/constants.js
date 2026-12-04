// Costanti condivise tra client e server: non importare nulla di server-only qui dentro.

// Un PDF scansionato viene trascritto con la vision di OpenAI in una sola chiamata:
// oltre questo numero di pagine l'output non ci sta e il documento viene rifiutato.
export const MAX_OCR_PAGES = 20;

// Modello vision per l'OCR di scansioni e immagini (solo server).
export const VISION_MODEL = process.env.ASSISTANT_VISION_MODEL || "gpt-4o-mini";

// Modello ed effort di Claude Code, scelti dalla chat. Il workflow n8n ha la stessa lista e
// rifiuta valori diversi (finiscono in un comando SSH): aggiungendo un modello va aggiornato anche lì.
// Fable non c'è: sul server non è incluso nell'abbonamento e richiede crediti a parte.
export const MODELS = [
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5", hint: "Equilibrato: buono per quasi tutto" },
  { id: "claude-opus-5-5", label: "Opus 5.5", hint: "Il più capace, più lento" },
  { id: "claude-haiku-5-5", label: "Haiku 5.5", hint: "Il più veloce, per domande semplici" },
];
export const EFFORTS = [
  { id: "low", label: "Effort basso" },
  { id: "medium", label: "Effort medio" },
  { id: "high", label: "Effort alto" },
  { id: "xhigh", label: "Effort molto alto" },
  { id: "max", label: "Effort massimo" },
];
export const DEFAULT_MODEL = "claude-sonnet-5-5";
export const DEFAULT_EFFORT = "medium";

export function getExtension(fileName) {
  const match = /\.([A-Za-z0-9]+)$/.exec(String(fileName ?? ""));
  return match ? match[1].toLowerCase() : "";
}
