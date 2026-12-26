import { useEffect } from "react";

/* L'image dans l'image. Chrome (Android, PC) suit la norme ; Safari sur iPhone a
   en plus sa propre methode, `webkitSetPresentationMode`. Une app ouverte depuis
   l'ecran d'accueil de l'iPhone peut la refuser (WebKit 303885) : `enterPip` dit
   donc si elle a VRAIMENT demarre, pour que le bouton ne reste jamais muet. */
type SafariVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (m: string) => boolean;
  webkitSetPresentationMode?: (m: string) => void;
  webkitPresentationMode?: string;
};
const PIP = "picture-in-picture";

const safari = (v: SafariVideo) => {
  try {
    return !!v.webkitSupportsPresentationMode?.(PIP) && !!v.webkitSetPresentationMode;
  } catch {
    return false;
  }
};

export const inPip = (v: HTMLVideoElement | null) =>
  !!v && (document.pictureInPictureElement === v || (v as SafariVideo).webkitPresentationMode === PIP);

export async function exitPip(v: HTMLVideoElement | null) {
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else if (v && inPip(v)) (v as SafariVideo).webkitSetPresentationMode?.("inline");
  } catch {
    /* deja sortie */
  }
}

/** Rend `false` si le navigateur refuse. */
export async function enterPip(v: HTMLVideoElement | null): Promise<boolean> {
  if (!v) return false;
  /* La methode de Safari d'abord : elle est synchrone, donc encore dans le geste. */
  if (safari(v)) {
    try {
      (v as SafariVideo).webkitSetPresentationMode!(PIP);
      for (let i = 0; i < 12; i++) {
        if (inPip(v)) return true;
        await new Promise((r) => setTimeout(r, 100));
      }
    } catch {
      /* on tente la norme */
    }
  }
  try {
    if (!document.pictureInPictureEnabled || !v.requestPictureInPicture) return false;
    await v.requestPictureInPicture();
    return true;
  } catch {
    return false;
  }
}

/** Quitter l'application pendant la lecture : la video passe en vignette, et
 *  revient dans la page au retour. Sans effet la ou le systeme refuse. */
export function useAutoPip(el: HTMLElement | null, enabled: boolean) {
  useEffect(() => {
    if (!el || !enabled) return;
    const video = () => el.querySelector<HTMLVideoElement>("video");
    let auto = false;
    const change = () => {
      const v = video();
      if (!v) return;
      if (document.visibilityState === "hidden") {
        if (v.paused || v.ended || inPip(v)) return;
        auto = true;
        void enterPip(v);
      } else if (auto) {
        auto = false;
        void exitPip(v);
      }
    };
    /* Chrome : passage automatique annonce par la session media. */
    const session = navigator.mediaSession;
    try {
      session?.setActionHandler("enterpictureinpicture" as MediaSessionAction, () => {
        auto = true;
        void enterPip(video());
      });
    } catch {
      /* action inconnue de ce navigateur */
    }
    /* Vidstack remplace l'element <video> a chaque source. */
    const mark = () => {
      const v = video() as (HTMLVideoElement & { autoPictureInPicture?: boolean }) | null;
      if (v) v.autoPictureInPicture = true;
    };
    mark();
    el.addEventListener("loadedmetadata", mark, true);
    document.addEventListener("visibilitychange", change);
    return () => {
      el.removeEventListener("loadedmetadata", mark, true);
      const v = video() as (HTMLVideoElement & { autoPictureInPicture?: boolean }) | null;
      if (v) v.autoPictureInPicture = false;
      document.removeEventListener("visibilitychange", change);
      try {
        session?.setActionHandler("enterpictureinpicture" as MediaSessionAction, null);
      } catch {
        /* idem */
      }
    };
  }, [el, enabled]);
}
