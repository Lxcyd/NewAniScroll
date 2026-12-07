import Document, { Html, Head, Main, NextScript, type DocumentContext, type DocumentInitialProps } from "next/document";
import { EARLY_SOURCE_SCRIPT } from "@/lib/watch/earlySource";
import { createServerI18n, inlineJson, SSR_GLOBAL, type I18nSnapshot } from "@/lib/i18n/ssr";

type Props = DocumentInitialProps & { i18nSnapshot: I18nSnapshot | null };

/**
 * UNE URL /fr EST RENDUE EN FRANÇAIS (07/12/2026, lib/i18n/ssr.ts).
 *
 * next.config.js réécrit `/fr/...` vers la page `/en/...` avec `__lang=fr` ;
 * c'est la seule trace de la langue côté serveur (les pages n'ont pas d'arbre
 * /fr). Une page statique (sans getServerSideProps) n'a pas de requête au
 * rendu : elle reste en anglais et bascule au client, comme avant.
 */
export default class AppDocument extends Document<Props> {
  static async getInitialProps(ctx: DocumentContext): Promise<Props> {
    if (ctx.query?.__lang !== "fr") {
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
    return (
    <Html lang={snap?.lang ?? "en"}>
      <Head>
        {/* Avant tout script de l'application : lib/i18n/config.ts le lit en
            s'évaluant, pour hydrater dans la langue de ce HTML. */}
        {snap && (
          <script dangerouslySetInnerHTML={{ __html: `window.${SSR_GLOBAL}=${inlineJson(snap)}` }} />
        )}
        {/* Premier de tout, et volontairement : il demande la video pendant que
            le bundle se telecharge, au lieu d'attendre derriere lui. Pose ici
            plutot que dans le <Head> de la page de lecture — c'est le seul
            endroit ou la place dans le document est garantie — et il sort de
            lui-meme sur toutes les autres pages, dont l'URL ne lui parle pas.
            Voir lib/watch/earlySource.ts pour ce qu'il tire et ce qu'il laisse
            au code. */}
        <script dangerouslySetInnerHTML={{ __html: EARLY_SOURCE_SCRIPT }} />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/logo.png" />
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
        <Main />
        <NextScript />
      </body>
    </Html>
    );
  }
}
