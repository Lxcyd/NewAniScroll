import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";

import { createUser, deleteUser, getUser, updateUser } from "@/prisma/user";
import { forgetProfilePrivate } from "@/lib/auth/users";
import { isSessionRevoked } from "@/lib/auth/sessionVersion";
import { ownLegacyKey, readLegacySetting } from "@/lib/auth/legacyProfile";

export default async function handler(req, res) {
  const session = await getServerSession(req, res, authOptions);
  if (session) {
    // Signed in.
    //
    // The identity comes from the SESSION, never from the request: every
    // branch below used to take `name` from the body or the query, so any
    // signed-in visitor could read, edit or wipe someone else's profile.
    // These routes are legacy (Prisma/Postgres, superseded by
    // /api/v2/account/*) — pinning them to the session is the cheap fix.
    /* V2-A-3 (28/11/2026) : plus `session.user.name` (le pseudo libre quand le
       compte n'est pas lié, non unique) mais le nom AniList vérifié, ou
       `u:<id>` — avec reprise de l'ancienne ligne (lib/auth/legacyProfile.ts). */
    // 29/11/2026 : mot de passe changé depuis cette connexion → refus.
    const name = (await isSessionRevoked(session.user)) ? null : await ownLegacyKey(session.user);
    if (!name) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    try {
      switch (req.method) {
        case "POST": {
          const new_user = await createUser(name).finally(() => forgetProfilePrivate(name));
          if (!new_user) {
            return res.status(200).json({ message: "User is already created" });
          } else {
            return res.status(201).json(new_user);
          }
        }
        case "PUT": {
          const { settings } = req.body;
          /* La copie du réglage « privé » sur la ligne `users` (lue par la page
             de profil à la place de Postgres) est oubliée AVANT l'écriture, et
             APRÈS : un profil affiché entre les deux aurait pu recopier
             l'ancienne valeur. Une copie oubliée de trop ne coûte qu'une
             lecture Postgres ; une copie fausse rendrait public un profil
             privé. */
          await forgetProfilePrivate(name);
          /* `updateMany` sur une ligne absente ne range rien : la nouvelle
             clé `u:<id>` peut ne pas exister encore. */
          await createUser(name).catch(() => null);
          const user = await updateUser(name, settings).finally(() => forgetProfilePrivate(name));
          if (!user) {
            return res.status(200).json({ message: "Can't update settings" });
          } else {
            return res.status(200).json(user);
          }
        }
        case "GET": {
          let user = await getUser(name, false);
          /* Ancienne ligne ambiguë, non reprise : le profil reste privé
             (readLegacySetting) — l'interrupteur des réglages doit le dire. */
          if (!user && !session.user?.anilistName && session.user?.uid) {
            const seen = await readLegacySetting({ id: session.user.uid, username: session.user.username });
            if (seen?.setting?.private === true) user = { name, setting: { private: true }, WatchListEpisode: [] };
          }
          if (!user) {
            return res.status(404).json({ message: "User not found" });
          } else {
            return res.status(200).json(user);
          }
        }
        case "DELETE": {
          const user = await deleteUser(name).finally(() => forgetProfilePrivate(name));
          if (!user) {
            return res.status(404).json({ message: "User not found" });
          } else {
            return res.status(200).json(user);
          }
        }
        default: {
          return res.status(405).json({ message: "Method not allowed" });
        }
      }
    } catch (error) {
      console.error("[user/profile]", error?.message || error);
      return res.status(500).json({ message: "Internal server error" });
    }
  } else {
    // Not Signed in
    res.status(401);
  }
  res.end();
}
