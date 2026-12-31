/**
 * UNE PAGE OUVERTE NE FAIT PLUS RELIRE LA SESSION AUX AUTRES ONGLETS (31/12/2026).
 *
 * next-auth previent tous les onglets a chaque lecture de session, donc a chaque page ouverte, et
 * chacun relance `/api/auth/session` : cinq onglets, cinq fonctions Vercel, pour relire la meme chose.
 * Ici, ce signal-la ne passe que si la session a vraiment change. La deconnexion a son propre signal,
 * jamais touche ; une connexion ou un compte modifie change l'empreinte, que tous les onglets voient.
 */
const SIGNAL = "nextauth.message";
const CLE = "aniscroll:ici:session";
const ECART_MS = 5000;

/** Celle de CET onglet. `null` : pas encore lue. */
let mienne: string | null = null;
let dernier = 0;

function empreinte(session: any): string {
  const s = JSON.stringify(session?.user ?? null);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ s.charCodeAt(i), 1597334677);
  }
  return `${s.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}
const commune = () => {
  try {
    return localStorage.getItem(CLE);
  } catch {
    return null;
  }
};

/** La session que cet onglet vient de lire (SessionBridge, pages/_app.tsx). */
export function noteSession(session: any): void {
  mienne = empreinte(session);
  try {
    if (localStorage.getItem(CLE) !== mienne) localStorage.setItem(CLE, mienne);
  } catch {
    /* stockage refuse : pas de signal entre onglets non plus */
  }
}

function surSignal(e: StorageEvent): void {
  if (e.key === CLE) {
    if (mienne === null || !e.newValue || e.newValue === mienne || Date.now() - dernier < ECART_MS) return;
    dernier = Date.now();
    // Le signal de next-auth, sous un autre nom : il relit et met l'interface a jour.
    window.dispatchEvent(new StorageEvent("storage", { key: SIGNAL, newValue: JSON.stringify({ event: "session", data: { trigger: "change" } }) }));
    return;
  }
  if (e.key !== SIGNAL) return;
  let trigger: unknown;
  try {
    trigger = JSON.parse(e.newValue ?? "{}")?.data?.trigger;
  } catch {
    return;
  }
  if (trigger !== "getSession") return;
  // Onglet en cours de lecture, ou deja d'accord avec les autres : rien a relire.
  if (mienne === null || commune() === mienne) e.stopImmediatePropagation();
}

/* A l'import, donc avant l'ecoute que next-auth pose au montage : c'est ce qui permet de l'arreter. */
if (typeof window !== "undefined") window.addEventListener("storage", surSignal);
