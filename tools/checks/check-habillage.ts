// Usage : npx tsx tools/checks/check-habillage.ts        (base temporaire sur le disque, aucun reseau)
// Enregistrer son profil (pages/api/v2/account/profile-banner.ts, lib/profile/dressing.ts) : un
// compte neuf, sans liste donc sans fond, garde son cadre et son avatar ; un fond refuse reste refuse.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.TURSO_USERS_URL = `file:${join(mkdtempSync(join(tmpdir(), "habillage-")), "u.db")}`;
process.env.NEXTAUTH_SECRET = "essai";
process.env.NEXTAUTH_URL = "http://localhost:3000";

const AVATAR = "https://s4.anilist.co/file/anilistcdn/character/large/b1-abc.png";
const IMAGE = "https://s4.anilist.co/file/anilistcdn/media/anime/banner/1-abc.jpg";

async function main() {
  const { emptyDressing, normalizeDressing, poseSurAuto, aDesReglages } = await import("../../lib/profile/dressing");
  const FRAME = "a_0123456789abcdef0123456789abcdef";
  const vide = emptyDressing();

  /* La forme. */
  assert.equal(normalizeDressing({}), null);
  assert.equal(normalizeDressing(vide), null, "rien de regle : rien a garder");
  assert.equal(aDesReglages(vide), false);
  assert.equal(normalizeDressing({ ...vide, frame: FRAME })?.frame, FRAME, "cadre seul");
  const seul = normalizeDressing({ ...vide, avatar: AVATAR })!;
  assert.equal(seul.avatar, AVATAR, "avatar seul");
  const auto = { url: IMAGE, animeId: 1, title: "A", source: "anilist" as const };
  assert.equal(poseSurAuto(seul, auto).url, IMAGE, "la liste arrivee, son fond revient dessous");
  assert.equal(poseSurAuto(seul, auto).avatar, AVATAR);
  assert.equal(poseSurAuto(seul, null).url, null);
  const couleur = normalizeDressing({ ...vide, kind: "color", color: "#112233" })!;
  assert.equal(poseSurAuto(couleur, auto).url, null, "un fond choisi n'est pas recouvert");

  /* La vraie route, avec une vraie session d'un compte qui vient de naitre. */
  const { createAccount, findById } = await import("../../lib/auth/users");
  const { encode } = await import("next-auth/jwt");
  const route = (await import("../../pages/api/v2/account/profile-banner")).default as any;
  const u = (await createAccount({ username: "neuf", email: "neuf@example.com", passwordHash: "x" }))!;
  const jeton = await encode({ token: { uid: u.id, sv: u.sessionVersion, name: "neuf" }, secret: "essai" });
  const appel = async (method: string, body?: unknown, connecte = true) => {
    const out: any = { status: 200 };
    const res: any = {
      status: (s: number) => ((out.status = s), res),
      json: (j: unknown) => ((out.json = j), res),
      setHeader: () => res, getHeader: () => undefined, end: () => res,
    };
    const cookies = connecte ? { "next-auth.session-token": jeton } : {};
    await route({ method, body, cookies, headers: {}, query: {} }, res);
    return out;
  };
  const range = async () => normalizeDressing((await findById(u.id))!.profileBanner);

  assert.equal((await appel("PUT", { ...vide, frame: FRAME }, false)).status, 401);
  assert.equal(await range(), null);
  const cas: [string, object][] = [
    ["cadre", { frame: FRAME }],
    ["avatar", { avatar: AVATAR }],
    ["cadre et avatar", { frame: FRAME, avatar: AVATAR }],
    ["agencement", { layout: "column" }],
    ["flou", { blur: 0 }],
    ["taille du nom", { nameScale: 120 }],
    ["image", { url: IMAGE, source: "anilist" }],
    ["couleur", { kind: "color", color: "#112233" }],
    ["mur", { kind: "wall" }],
    ["bande-annonce", { kind: "video", trailerId: "dQw4w9WgXcQ" }],
  ];
  for (const [nom, choix] of cas) {
    assert.equal((await appel("DELETE")).status, 200);
    const r = await appel("PUT", { ...vide, ...choix });
    assert.equal(r.status, 200, `${nom} : ${JSON.stringify(r.json)}`);
    const lu: any = await range();
    for (const [k, v] of Object.entries(choix)) assert.deepEqual(lu?.[k], v, `${nom} : ${k} relu`);
  }

  /* Un fond refuse ne passe pas « sans fond », et n'ecrase rien. */
  const avant = await range();
  for (const [nom, faux] of [
    ["hote inconnu", { url: "https://exemple.com/a.jpg" }],
    ["adresse trop longue", { url: `https://s4.anilist.co/${"a".repeat(600)}` }],
    ["couleur illisible", { kind: "color", color: "rouge" }],
    ["rien", {}],
  ] as [string, object][]) {
    const r = await appel("PUT", nom === "rien" ? vide : { ...vide, frame: FRAME, ...faux });
    assert.equal(r.status, 400, nom);
    assert.deepEqual(await range(), avant, nom);
  }
  assert.equal((await appel("DELETE")).status, 200);
  assert.equal(await range(), null);
  console.log(`habillage : ${cas.length} reglages enregistres sur un compte neuf, tout est bon`);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
