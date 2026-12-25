import Document, { Html, Head, Main, NextScript, type DocumentContext, type DocumentInitialProps } from "next/document";
import { PREMIERE_IMAGE } from "@/components/notifications/Attente";
import { APPUI_SCRIPT } from "@/lib/notifications/adresseAppui";
import { EARLY_SOURCE_SCRIPT } from "@/lib/watch/earlySource";
import { createServerI18n, inlineJson, SSR_GLOBAL, type I18nSnapshot } from "@/lib/i18n/ssr";

type Props = DocumentInitialProps & { i18nSnapshot: I18nSnapshot | null };

/**
 * UNE URL /fr EST RENDUE EN FRANÇAIS (07/12/2026, lib/i18n/ssr.ts).
 *
 * next.config.js réécrit `/fr/...` vers la page `/en/...` (il n'y a pas
 * d'arbre /fr) : la langue se lit sur le chemin D'ORIGINE, `ctx.asPath`. Un
 * paramètre posé par la réécriture (`?__lang=fr`, essayé le 07/12) n'arrive
 * pas à la page sur Vercel. `req.url` en second : c'est l'URL d'origine en
 * production. Une page statique (sans getServerSideProps) n'a pas de requête
 * au rendu : elle reste en anglais et bascule au client, comme avant.
 */
function isFrench(ctx: DocumentContext): boolean {
  const path = ctx.asPath || ctx.req?.url || "";
  return path === "/fr" || path.startsWith("/fr/") || path.startsWith("/fr?");
}
export default class AppDocument extends Document<Props> {
  static async getInitialProps(ctx: DocumentContext): Promise<Props> {
    if (!isFrench(ctx)) {
      return { ...(await Document.getInitialProps(ctx)), i18nSnapshot: null };
    }
    const s = createServerI18n("fr");
    const renderPage = ctx.renderPage;
    ctx.renderPage = () =>
      renderPage({
        enhanceApp: (App: any) =>
          function AppFr(props: any) {
            return <App {...props} serverI18n={s.instance} />;
          },
      });
    const initial = await Document.getInitialProps(ctx);
    return { ...initial, i18nSnapshot: s.snapshot() };
  }

  render() {
    const snap = this.props.i18nSnapshot;
    const dispo = (this.props as any).__NEXT_DATA__?.props?.pageProps?.dispo || null;
    return (
    <Html lang={snap?.lang ?? "en"}>
      <Head>
        {/* Avant tout script de l'application : lib/i18n/config.ts le lit en
            s'évaluant, pour hydrater dans la langue de ce HTML. */}
        {snap && (
          <script dangerouslySetInnerHTML={{ __html: `window.${SSR_GLOBAL}=${inlineJson(snap)}` }} />
        )}
        {/* L'adresse d'une alerte : avant le choix de la source, elle peut demander la VF. */}
        <script dangerouslySetInnerHTML={{ __html: APPUI_SCRIPT }} />
        {/* Premier de tout, et volontairement : il demande la video pendant que
            le bundle se telecharge, au lieu d'attendre derriere lui. Pose ici
            plutot que dans le <Head> de la page de lecture — c'est le seul
            endroit ou la place dans le document est garantie — et il sort de
            lui-meme sur toutes les autres pages, dont l'URL ne lui parle pas.
            Voir lib/watch/earlySource.ts pour ce qu'il tire et ce qu'il laisse
            au code. */}
        {/* L'instantane de disponibilite de l'episode, lu par le rendu serveur
            de la page de lecture (lib/watch/dispo.ts) : le script suivant s'en
            sert pour ne pas tirer la source d'un lecteur connu absent. */}
        {dispo && <script dangerouslySetInnerHTML={{ __html: `window.__asDispo=${inlineJson(dispo)}` }} />}
        <script dangerouslySetInnerHTML={{ __html: EARLY_SOURCE_SCRIPT }} />
        {/* Le fond du site des le premier octet : avant sa feuille de style, une page
            qui se recharge restait blanche (24/12/2026, Luc). */}
        <style dangerouslySetInnerHTML={{ __html: ":where(html){background-color:#0c0d10}" }} />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/apple-icon.png" />
        <meta name="theme-color" content="#0c0d10" />
        {/* Les covers et bannieres viennent d'AniList sur toutes les pages :
            ouvrir la connexion pendant que le HTML se lit, pas a la premiere
            <img>. (Font Awesome 5 etait charge ici en CSS bloquante depuis
            cdnjs ; aucune classe `fa` n'existe dans le depot — retire.) */}
        <link rel="preconnect" href="https://s4.anilist.co" />
        <link rel="dns-prefetch" href="https://fanart-proxy.aniscroll.com" />
        <link rel="icon" type="image/png" href="/icon-64.png" />
        {/* Chrome deprecated the apple- prefixed meta in favour of the
            standard one; ship both (Safari still reads the apple- one). */}
        <meta name="mobile-web-app-capable" content="yes"></meta>
        <meta name="apple-mobile-web-app-capable" content="yes"></meta>
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        ></meta>
      </Head>
      <body>
        {/* L'app s'ouvre par une alerte de groupe : le menu gris des la premiere image. */}
        <script dangerouslySetInnerHTML={{ __html: PREMIERE_IMAGE }} />
        <Main />
        <NextScript />
      </body>
    </Html>
    );
  }
}
