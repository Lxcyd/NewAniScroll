/**
 * Qui peut ouvrir un profil. Rangé dans `UserProfile.setting` (Postgres) comme
 * « privé, avec une exception pour les amis » : `friends` s'écrit
 * `{ private: true, friendsOnly: true }`. Un code qui ne lit que `private`
 * (ancien déploiement sur la même base, retour arrière) masque donc le profil
 * au lieu de le montrer à tout le monde.
 */
export type Visibility = "public" | "friends" | "private";

export function visibilityOf(setting: { private?: unknown; friendsOnly?: unknown } | null | undefined): Visibility {
  if (setting?.private !== true) return "public";
  return setting.friendsOnly === true ? "friends" : "private";
}

export function visibilitySetting(v: Visibility) {
  return { private: v !== "public", friendsOnly: v === "friends" };
}

/** Au-delà, la copie du réglage « privé » est relue dans Postgres même sans
 *  écriture connue : c'est ce qui borne une écriture faite par un code qui ne
 *  l'oublie pas (la prod d'avant ce changement, une retouche à la main). */
const PRIVE_TTL_MS = 15 * 60_000;

/** Le réglage si la copie est sûre, `undefined` = relire Postgres. Une copie
 *  sans `f` (d'avant « amis uniquement ») se lit « privé » : jamais plus ouvert. */
export function lirePrive(
  raw: string | null | undefined,
  key: string | null,
): { private: boolean; friendsOnly: boolean } | undefined {
  if (!raw || !key) return undefined;
  try {
    const c = JSON.parse(raw);
    if (c?.k !== key || typeof c?.p !== "boolean" || typeof c?.at !== "number") return undefined;
    if (Date.now() - c.at >= PRIVE_TTL_MS || c.at > Date.now() + 60_000) return undefined;
    return { private: c.p, friendsOnly: c.f === true };
  } catch {
    return undefined;
  }
}
