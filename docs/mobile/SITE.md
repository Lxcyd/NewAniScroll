# Tous les écrans du site

Généré par `tools/browser-check/site-map.mjs` : ne pas modifier à la main. Admin exclu.
« vu » = captures regardées sur téléphone, avec l'encoche. Les statuts sont dans `site-map.json`.

```mermaid
flowchart LR
  subgraph F0["Entrée"]
    accueil["Accueil"]
    racine["Racine"]
  end
  subgraph F1["Anime et manga"]
    fiche["Fiche anime"]
    manga["Manga (à venir)"]
    lecture["Lecture"]
  end
  subgraph F2["Catalogues"]
    populaires["Populaires"]
    tendances["Tendances"]
    recents["Épisodes récents"]
    vus["Vus récemment"]
    playlists["Toutes les playlists"]
    playlist["Playlist"]
    sorties["Programme, section Année"]
    recherche["Recherche"]
    programme["Programme, section Semaine"]
    decouvrir["Découvrir"]
  end
  subgraph F3["Personnel"]
    moi["Mon profil"]
    profil["Profil public"]
  end
  subgraph F4["Compte"]
    reglages["Réglages"]
    anilist["Retour de connexion AniList"]
    motdepasse["Nouveau mot de passe"]
  end
  subgraph F5["Pages cachées"]
    apropos["À propos"]
    contact["Contact"]
    dmca["DMCA"]
    sources["Sources"]
    retire["Contenu retiré"]
    introuvable["404"]
    erreur["Erreur"]
    horsligne["Hors ligne"]
  end
  accueil --> fiche
  accueil --> lecture
  accueil --> playlists
  accueil --> playlist
  accueil --> sorties
  accueil --> tendances
  accueil --> vus
  accueil --> recherche
  accueil --> decouvrir
  accueil --> programme
  accueil --> reglages
  accueil --> apropos
  accueil --> dmca
  accueil --> sources
  accueil --> contact
  racine --> accueil
  fiche --> lecture
  fiche --> recherche
  manga --> accueil
  lecture --> fiche
  populaires --> fiche
  tendances --> fiche
  recents --> fiche
  recents --> lecture
  vus --> lecture
  playlists --> playlist
  playlist --> fiche
  playlist --> lecture
  playlist --> playlists
  sorties --> fiche
  recherche --> fiche
  programme --> fiche
  decouvrir --> fiche
  moi --> profil
  moi --> fiche
  moi --> reglages
  profil --> fiche
  profil --> reglages
  reglages --> apropos
  reglages --> dmca
  reglages --> sources
  reglages --> contact
  anilist --> accueil
  motdepasse --> accueil
  apropos --> accueil
  contact --> accueil
  dmca --> accueil
  sources --> accueil
  retire --> accueil
  introuvable --> accueil
  erreur --> accueil
  horsligne --> accueil
```

## Entrée

| Écran | On y arrive par | Onglets | États | Mobile |
| --- | --- | --- | --- | --- |
| [Accueil](../../pages/en/index.tsx) | Icône, onglet Accueil | – | invité vide, invité avec reprise, connecté, chargement | vu |
| [Racine](../../pages/index.tsx) | Redirigée vers l'accueil | – | – | redirection, rien à voir |

## Anime et manga

| Écran | On y arrive par | Onglets | États | Mobile |
| --- | --- | --- | --- | --- |
| [Fiche anime](../../pages/en/anime/%5B...id%5D.tsx) | Toucher une carte (panneau) ou lien direct (page) | Aperçu, Épisodes, Notes, Personnages, Visuels | chargement, titre très long, film, à venir, 18+, manga | vu |
| [Manga (à venir)](../../pages/en/manga/%5B...id%5D.tsx) | Lien direct | – | – | vu |
| [Lecture](../../pages/en/anime/watch/%5B...info%5D.js) | Fiche, reprise de l'accueil, notifications | Épisodes, Regarder ensemble | chargement, lecteur en erreur, paysage | vu, sans vraie vidéo (banc local) |

## Catalogues

| Écran | On y arrive par | Onglets | États | Mobile |
| --- | --- | --- | --- | --- |
| [Populaires](../../pages/en/anime/popular.js) | Accueil, titre de rangée | – | – | vu |
| [Tendances](../../pages/en/anime/trending.js) | Accueil, titre de rangée | – | – | vu (même page que Populaires) |
| [Épisodes récents](../../pages/en/anime/recent.js) | Accueil, titre de rangée | – | – | vu |
| [Toutes les playlists](../../pages/en/playlists.tsx) | Accueil | – | – | à revoir |
| [Playlist](../../pages/en/playlist/%5Bslug%5D.tsx) | Tuile de l'accueil | – | tri | à revoir |
| [Programme, section Année](../../pages/en/schedule/index.tsx) | Programme, bandeau de l'accueil | – | un mois, tous, mois inconnu, par note | vu |
| [Recherche](../../pages/en/search/%5B...param%5D.tsx) | Menu, genres et tags de la fiche | – | résultats, aucun résultat, filtres actifs, chargement | vu |
| [Programme, section Semaine](../../pages/en/schedule/index.tsx) | Menu du profil | – | jour vide, chargement | vu |
| [Découvrir](../../pages/en/discover.tsx) | Onglet Découvrir | – | chargement, paysage | vu |

## Personnel

| Écran | On y arrive par | Onglets | États | Mobile |
| --- | --- | --- | --- | --- |
| [Historique de visionnage](../../pages/en/history.tsx) | Menu du profil | – | vide, rempli, trié, aucun résultat, retirer | vu |
| [Mon profil](../../pages/en/profile/me.tsx) | Onglet Ma liste ou menu du profil ; avec un compte, mène au profil public | Aperçu, Liste, Stats, Badges | liste vide, liste remplie | vu |
| [Profil public](../../pages/en/profile/%5Buser%5D.tsx) | Mon profil, amis, lien partagé | Aperçu, Liste, Stats, Badges, Amis | le mien, celui d'un autre, privé, introuvable, édition des blocs, studio | à revoir |

## Compte

| Écran | On y arrive par | Onglets | États | Mobile |
| --- | --- | --- | --- | --- |
| [Réglages](../../pages/en/settings.tsx) | Menu, profil | une puce par section | invité, connecté | vu, en invité |
| [Retour de connexion AniList](../../pages/en/auth/anilist.tsx) | AniList | – | en cours, échec | vu |
| [Nouveau mot de passe](../../pages/reset-password.tsx) | Courriel | – | lien valable, lien sans jeton | vu |

## Pages cachées

| Écran | On y arrive par | Onglets | États | Mobile |
| --- | --- | --- | --- | --- |
| [À propos](../../pages/en/about.tsx) | Pied de page | – | – | vu |
| [Contact](../../pages/en/contact.tsx) | Pied de page | – | – | vu |
| [DMCA](../../pages/en/dmca.tsx) | Pied de page | – | – | vu |
| [Sources](../../pages/en/sources.tsx) | Pied de page | – | – | vu |
| [Contenu retiré](../../pages/en/removed.tsx) | Titre retiré du site | – | – | vu |
| [404](../../pages/404.tsx) | Adresse inconnue | – | – | vu |
| [Erreur](../../pages/_error.tsx) | Panne du serveur | – | – | à revoir |
| [Hors ligne](../../pages/_offline.tsx) | Pas de réseau | – | – | vu |

## Panneaux, fenêtres et menus

| Panneau | Ouvert depuis | Mobile |
| --- | --- | --- |
| [Fiche en panneau](../../components/fiche/FicheSheet.tsx) | toute carte | vu |
| [Aperçu à l'appui long](../../components/shared/HoverPreview/PreviewSheet.tsx) | appui long sur une carte | vu |
| [Bande-annonce en plein écran](../../components/anime/v2/TrailerTile.tsx) | fiche | vu |
| [Recherche rapide](../../components/shared/searchPalette.tsx) | onglet Recherche | vu |
| [Menu du profil](../../components/shared/mobile/AccountSheet.tsx) | onglet Profil | vu |
| [Connexion et inscription](../../components/auth/AuthModal.tsx) | menu du profil, réglages | vu |
| [Confirmer son mot de passe](../../components/auth/Confirme.tsx) | réglages, avant une action sensible | vu |
| [Lecteurs préférés et interdits](../../components/settings/FenetreLecteurs.tsx) | réglages, Lecture | à revoir |
| [Remettre les réglages en commun](../../components/auth/ReglagesCommuns.tsx) | réglages, compte connecté | à revoir |
| [Notifications](../../components/notifications/Cloche.tsx) | menu du profil | à revoir |
| [Notifications, panneau du PC](../../components/notifications/PanneauPC.tsx) | cloche de la barre du haut | vu |
| [Notifications, en attendant leur code](../../components/notifications/Attente.tsx) | cloche, page encore en chargement | vu |
| [Activer les notifications](../../components/notifications/PropositionPush.tsx) | première connexion, ou la cloche | à revoir |
| [Guide des notifications](../../components/notifications/GuideNotifs.tsx) | réglages, ou la proposition | à revoir |
| [Nouveautés](../../components/shared/ChangelogModal.tsx) | menu, badge de version | vu |
| [Nouveautés à l'ouverture](../../components/shared/changelogs.tsx) | nouvelle version | à revoir |
| [Signaler un problème](../../components/shared/ReportModal.tsx) | menu, lecteur | vu |
| [Notice empilée](../../components/shared/NoticeStack.tsx) | automatique | à revoir |
| [Badge débloqué](../../components/shared/AchievementToast.tsx) | automatique | vu |
| [Confettis du nouvel an](../../components/shared/NouvelAn.tsx) | première visite, du 1er au 7 janvier | vu |
| [Noter](../../components/shared/RateModal.tsx) | fin d'un anime | à revoir |
| [Éditeur de liste](../../components/shared/listEditor.tsx) | fiche, cartes, profil | vu |
| [Confirmation dangereuse](../../components/shared/DangerConfirmModal.tsx) | réglages | à revoir |
| [Sens de synchronisation](../../components/shared/SyncDirectionModal.tsx) | réglages, connexion | à revoir |
| [Volume au survol](../../components/shared/HoverVolume.tsx) | PC seulement | sans objet : PC seulement |
| [Aperçu au survol](../../components/shared/HoverPreview/HoverPreviewProvider.tsx) | PC ; appui long au doigt | à revoir |
| [Carte d'aperçu](../../components/shared/HoverPreview/PreviewCard.tsx) | PC ; appui long au doigt | à revoir |
| [Affiche en grand (PC)](../../components/anime/v2/AfficheEnGrandPC.tsx) | fiche, PC seulement | à revoir |
| [Roulette des mois](../../components/sorties/Roulette.tsx) | sorties de l'année | vu |
| [Retirer de l'historique](../../components/home/historyOptions.js) | accueil, vus récemment | vu |
| [Filtres de recherche](../../components/search/TouchFilters.tsx) | recherche | vu |
| [Pour toi](../../components/discover/ForYouPanel.tsx) | découvrir | vu, vide (sans compte) |
| [Réglages du défilement](../../components/discover/ScrollerSettingsPanel.tsx) | découvrir | vu |
| [Choix de la saison](../../components/anime/v2/Episodes.tsx) | fiche, épisodes | vu |
| [Openings et endings](../../components/anime/v2/OpEdPanel.tsx) | fiche, épisodes | vu |
| [Graphe des relations](../../components/anime/v2/RelationsGraph.tsx) | fiche, aperçu | vu |
| [Bande-annonce](../../components/anime/v2/TrailerVidstack.tsx) | fiche, aperçu | vu |
| [Notes par épisode](../../components/anime/v2/ScoresTab.tsx) | fiche, notes | vu |
| [Les amis qui regardent](../../components/anime/v2/AmisFiche.tsx) | fiche | à revoir |
| [Personnage et sa voix](../../components/anime/v2/FenetrePerso.tsx) | fiche, onglet Personnages | à revoir |
| [Image en plein écran](../../components/anime/v2/Artworks.tsx) | fiche, visuels | vu |
| [Trier et filtrer](../../components/profile/ListSortFilter.tsx) | profil, liste | vu |
| [Gérer les listes](../../components/profile/ListManager.tsx) | profil, liste | vu |
| [Choix d'une liste](../../components/profile/ProfileList.tsx) | profil, liste | vu |
| [Tirage au sort](../../components/profile/RandomReveal.tsx) | profil, liste | à revoir |
| [Badge en détail](../../components/profile/ProfileBadges.tsx) | profil, badges | vu |
| [Ajouter un ami](../../components/profile/ProfileFriends.tsx) | profil, amis | à revoir |
| [Bibliothèque de blocs](../../components/profile/BlockLibrary.tsx) | profil, édition | vu |
| [Réinitialiser les blocs](../../components/profile/ResetWidgetsButton.tsx) | profil, édition | à revoir |
| [Réglages d'un bloc](../../components/profile/WidgetGrid.tsx) | profil, édition | vu |
| [Choix d'un réglage de bloc](../../components/profile/WidgetSettings.tsx) | profil, édition | à revoir |
| [Jour du calendrier](../../components/profile/widgets/CalendarBlock.tsx) | profil, bloc calendrier | à revoir |
| [Détail d'activité](../../components/profile/widgets/HeatmapBlock.tsx) | profil, bloc activité | à revoir |
| [Aperçu d'un titre de bloc](../../components/profile/widgets/ListBlocks.tsx) | profil, blocs de liste | à revoir |
| [Animes en commun](../../components/profile/widgets/ExtraBlocks.tsx) | profil d'un autre | à revoir |
| [Bannière et musique](../../components/profile/ProfileHero.tsx) | profil | à revoir |
| [Astuce son](../../components/profile/SoundTip.tsx) | profil avec musique | à revoir |
| [Studio du profil](../../components/profile/BannerStudio.tsx) | profil, modifier | vu |
| [Visite du studio](../../components/profile/StudioTour.tsx) | première ouverture du studio | vu |
| [Ordre des langues](../../components/watch/primary/LangPreferenceModal.tsx) | première lecture, réglages | vu |
| [Raccourcis](../../components/watch/primary/ShortcutEditor.tsx) | réglages, lecteur | vu |
| [Style des sous-titres](../../components/watch/primary/SubtitleSettings.tsx) | lecteur, réglages | à revoir |
| [Menus du lecteur](../../components/watch/primary/UniversalPlayer.tsx) | lecteur | vu |
| [Menu des sous-titres](../../components/watch/primary/MenuSousTitres.tsx) | lecteur, sur PC | à revoir |
| [Aperçu de la barre de lecture](../../components/watch/primary/HoverPreview.tsx) | lecteur | à revoir |
| [Choix de la télé](../../components/tele/ChoixTele.tsx) | lecteur, bouton Diffuser | à revoir |
| [Télécommande de la télé](../../components/tele/Telecommande.tsx) | toutes les pages pendant une diffusion | à revoir |
| [Lecteur de la télé](../../components/tele/LecteurTele.tsx) | télécommande de la télé | à revoir |
| [Passer l'opening](../../components/watch/primary/SkipOverlay.tsx) | lecteur | vu |
| [Liste d'épisodes](../../components/watch/secondary/episodeLists.tsx) | lecture | vu |
| [Regarder ensemble](../../components/watch/party/WatchPartyPanel.tsx) | lecture | vu |
| [Discussion plein écran](../../components/watch/party/FullscreenChat.tsx) | lecture à plusieurs | à revoir |
| [Émojis](../../components/watch/party/EmojiButton.tsx) | lecture à plusieurs | vu |
| [Serveur, langue, couleur](../../components/settings/Reglages.tsx) | réglages | vu |
| [Vidéo de l'aperçu](../../components/shared/HoverPreview/ApercuVideo.tsx) | aperçu à l'appui long | à revoir |
| [Aide d'un réglage](../../components/settings/AideFenetre.tsx) | réglages, petit « i » | à revoir |
| [Fenêtres des réglages](../../components/settings/Fenetres.tsx) | réglages | à revoir |
| [Couleur libre](../../components/settings/Apparence.tsx) | réglages, apparence | à revoir |
| [Choix d'une ligne de réglage](../../components/settings/Lignes.tsx) | réglages | à revoir |

## Redirections

| Adresse | Arrivée |
| --- | --- |
| `/` | accueil |
| `/:l(en\|fr)/releases` | programme, section Année |
| `/donate` | Ko-fi |
| `/changelogs` | GitHub |
| `/github` | GitHub |
| `/discord` | Discord |
