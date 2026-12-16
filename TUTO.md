# Guide GenStudio pour débuter

Ce guide suit l’écran Aide intégré à GenStudio. Il explique uniquement les actions disponibles dans l’application, avec des mots simples.

## Accès et première connexion

GenStudio ne crée pas de compte tout seul. L'administrateur crée ton compte et te transmet un identifiant et un mot de passe temporaire.

### Par Internet

1. Ouvre https://genstudio.yormede.fr dans ton navigateur.
2. Cloudflare Access demande ton adresse e-mail. Saisis celle qui a été autorisée par l'administrateur, puis le code reçu par e-mail.
3. Sur la page GenStudio, saisis l'identifiant et le mot de passe fournis par l'administrateur.
4. Lors de la première connexion, remplace le mot de passe temporaire par un mot de passe d'au moins 10 caractères.

> **À retenir :** Si Cloudflare refuse ton adresse e-mail, demande à l'administrateur de l'autoriser. Le code Cloudflare protège l'accès au site ; il ne remplace pas le mot de passe GenStudio.

### Par Tailscale

Si ton appareil est invité sur le même réseau Tailscale, ouvre l’adresse Tailscale donnée par l’administrateur. Tu arrives directement à la connexion GenStudio, sans code e-mail Cloudflare.

### Gérer son compte

L'onglet Moi permet de changer le mot de passe, de voir les profils enregistrés et de se déconnecter. En cas d'oubli, l'administrateur peut réinitialiser le mot de passe.

## Installer l’app sur l’écran d’accueil

GenStudio est une application web installable : elle s'ajoute à l'écran d'accueil du téléphone et s'ouvre ensuite comme une application.

1. Sur iPhone, ouvre le site dans Safari, touche Partager, puis « Sur l'écran d'accueil ».
2. Sur Android, ouvre le site dans Chrome, ouvre le menu du navigateur, puis choisis « Installer l'application » ou « Ajouter à l'écran d'accueil ».
3. Sur ordinateur, ouvre le site dans Chrome ou Edge, puis utilise le menu du navigateur et choisis « Installer ».

> **À retenir :** Tu dois d'abord ouvrir le site depuis une adresse autorisée (Cloudflare ou Tailscale). L'icône ajoutée ouvre la même application et le même compte.

## Se repérer dans l’application

Après la connexion, le bandeau d'état reste en haut et la navigation reste accessible en bas sur téléphone ou à gauche sur ordinateur.

- Image : choisir une tâche, puis un modèle et son moteur, régler les options et lancer la génération.
- Vidéo : créer depuis un texte, une image ou des références, ou prolonger, modifier, doubler et agrandir une vidéo.
- Texte : choisir un profil du serveur LLM local, puis discuter dans le bac à sable quand il est prêt.
- File : voir les rendus en attente ou en cours, leur position et leur progression.
- Galerie : retrouver tes rendus, les filtrer, les télécharger ou les réutiliser.
- Admin : visible seulement pour les administrateurs ; il contient le serveur, les comptes, les jokers et le journal.
- Aide : ouvrir ce guide. Moi : gérer le mot de passe, les profils et la déconnexion.

Sur téléphone, touche une rubrique, une tâche puis un modèle. La vue simple garde les choix essentiels ; « Réglages avancés » ouvre tous les autres paramètres. Une icône (i) ouvre une bulle d'explication.

## Créer une image

1. Ouvre Image, tâche « Créer depuis un texte », puis choisis « Image rapide » pour un essai ou « Image qualité » pour un rendu plus détaillé.
2. Écris dans Prompt ce que tu veux voir : sujet, décor, style, lumière et ambiance. Par exemple : « un renard roux dans une forêt enneigée au lever du soleil, photo réaliste ».
3. Choisis le Format (16:9, 9:16, 1:1, etc.) et la Définition : 1 MP est plus léger, 2 MP apporte plus de détail.
4. Le préréglage Qualité choisit un niveau prédéfini quand le modèle en propose. Les étapes, le fond transparent, le prompt négatif et la seed restent accessibles dans Réglages avancés.
5. Regarde l'estimation, puis touche Générer. Le rendu apparaît dans File puis dans Galerie quand il est terminé.

« Améliorer le prompt (IA) » réécrit automatiquement ta demande avec un modèle supplémentaire : cela peut aider un débutant, mais ajoute du temps de rendu.

> **À retenir :** Une image réussie n'est pas perdue : ouvre-la dans Galerie pour la télécharger, la mettre en favori, la réutiliser, créer une variante, l'animer ou la transformer en objet 3D.

## Éditer une image

1. Ouvre Image, tâche « Modifier une image », puis choisis « Éditer (rapide) » ou « Éditer une image ».
2. Dans « Image à éditer », touche la zone d'envoi et choisis une image PNG, JPEG ou WebP.
3. Dans Instruction, décris précisément la modification et ce qui doit rester identique. Par exemple : « remplace le ciel par un coucher de soleil orange, garde le bâtiment et les personnes ».
4. Le mode « Éditer une image » accepte aussi une seconde image de référence optionnelle pour mieux guider le résultat.
5. Choisis éventuellement « Fond transparent », vérifie l'estimation, puis touche Générer.

> **À retenir :** L'édition par instruction ne demande pas de masque. Pour masquer précisément une zone d'une vidéo, utilise le mode « Modifier une vidéo (tela) » décrit plus bas.

## Créer une vidéo depuis du texte ou une image

Ouvre Vidéo puis choisis d'abord la tâche. Les modes MiniMax H3 produisent une vidéo avec du son ; décris aussi les sons, l'ambiance ou la musique quand ils comptent. Les prompts en anglais sont conseillés par les modes tela.

### Depuis du texte

1. Choisis « Vidéo rapide (tela) » pour le mode texte recommandé pour commencer, ou « Vidéo depuis texte » pour le mode ComfyUI.
2. Décris le plan, le sujet, l'action, le mouvement de caméra et les sons. Par exemple : « une barque avance lentement sur un lac calme, caméra fixe, oiseaux et clapotis ».
3. Choisis le format, la durée avec le curseur, puis le préréglage Qualité. Les modes H3 vont jusqu'à 15 s, soit 362 images après alignement ; le LoRA, la version du modèle, la seed et Spark restent dans Réglages avancés.
4. Vérifie l'estimation puis touche Générer.

« Vidéo 1080p UltraFrame » est un autre mode texte : il propose du 1080p horizontal ou vertical, une ambiance sonore, une musique optionnelle et trois niveaux de qualité (Brouillon 2 étapes, Rapide 3 étapes, Cinéma 4 étapes).

### Depuis une image

1. Choisis « Vidéo image → vidéo (tela) » pour utiliser une image de départ et, si tu veux, une dernière image qui guide la fin du plan.
2. Tu peux aussi choisir « Vidéo depuis image » pour le mode ComfyUI, avec une seule image de départ.
3. Envoie l'image, décris l'action et le mouvement, choisis le format et la durée, puis lance la génération.
4. Depuis Galerie, le bouton Animer d'une image ouvre aussi « Vidéo depuis image » avec cette image déjà placée.

> **À retenir :** Le format et la durée changent fortement le temps de calcul et la mémoire nécessaire. Commence par une durée courte pour vérifier le mouvement, puis rallonge ou augmente la définition.

## Créer une vidéo depuis des références

Le mode « Vidéo références → vidéo (tela) » sert à faire jouer ensemble des personnages, des objets ou des lieux fournis en images, avec éventuellement des vidéos de mouvement et une voix de référence.

1. Ouvre Vidéo, tâche « Créer depuis des références », puis « Vidéo références → vidéo (tela) ».
2. Dans « Images de référence », ajoute de 1 à 9 images. Elles sont numérotées dans l'ordre : la première est <Picture 1>, la deuxième <Picture 2>, et ainsi de suite. Utilise le bouton Ajouter, puis retire une image avec la croix si l'ordre n'est pas bon.
3. Facultatif : ajoute de 0 à 2 vidéos guide dans « Vidéos de référence ». Elles servent à guider le mouvement ou la caméra et peuvent être citées <Video 1> et <Video 2>.
4. Facultatif : ajoute un seul fichier audio de référence (WAV, MP3, FLAC ou OGG) pour guider la voix.
5. Dans le prompt, désigne clairement les images avec les balises exactes. Exemple : « <Picture 1> entre dans la pièce tandis que <Picture 2> attend près de la fenêtre ; <Video 1> donne le mouvement de caméra ».
6. Choisis le format, la durée, le LoRA et la version, vérifie l'estimation, puis touche Générer.

> **À retenir :** Le mode ComfyUI « Vidéo depuis références » accepte seulement 1 à 2 images (<Picture 1> et <Picture 2>). Pour aller jusqu'à 9 images, 2 vidéos guide et 1 audio, utilise le mode tela. Plus tu ajoutes de références, plus le rendu peut prendre de temps et de VRAM.

## Prolonger, modifier ou doubler une vidéo

### Prolonger une vidéo

1. Ouvre Vidéo, tâche « Prolonger une vidéo », puis « Prolonger une vidéo (tela) ».
2. Envoie une vidéo MP4 ou WebM. Sa fin sert de point d'ancrage pour la suite.
3. Décris la suite sans contredire le mouvement déjà présent, puis choisis la « Durée totale » souhaitée (3, 5 ou 8 s dans ce mode).
4. Lance la génération. Le mouvement et l'audio de référence sont conservés selon la description du mode ; vérifie le résultat dans Galerie.

### Modifier une vidéo avec un masque

1. Choisis « Modifier une vidéo (tela) », puis envoie la vidéo dans « Vidéo à modifier ».
2. Facultatif : prépare un fichier PNG noir et blanc et envoie-le dans « Masque optionnel ». Le blanc indique la zone modifiée ; le noir indique la zone conservée. L'application ne dessine pas le masque : il faut fournir une image PNG déjà prête.
3. Sans masque, toute la vidéo peut changer. Avec un masque, décris la modification et ce qui doit rester fixe.
4. Règle « Force de modification » (denoise) : 0,1 est une retouche légère et fidèle ; 1,0 permet une transformation complète.
5. Choisis une durée compatible avec la vidéo source, vérifie l'estimation, puis touche Générer.

### Doubler une vidéo

1. Choisis « Doubler une vidéo (tela) » et envoie la vidéo à doubler.
2. Dans le prompt, décris uniquement le son voulu : dialogues, ambiance, bruitages ou musique. Ne demande pas de modifier l'image.
3. Choisis un format de référence et une durée proches de la vidéo source, puis lance la génération.
4. Le flux d'image est recopié sans être réencodé ; seul l'audio est généré. Le résultat final est disponible dans Galerie.

## Utiliser le serveur Texte local

La rubrique Texte pilote le serveur LLM local RustingStrata déjà installé. Elle propose six profils Qwen4 et Bonsai avec leur vitesse mesurée, leur contexte et la mémoire graphique connue.

### Démarrer ou arrêter un profil

1. Un administrateur ouvre Texte, choisit un profil prêt et touche Démarrer. Un fichier manquant désactive le profil avec la raison affichée.
2. Les réglages Contexte, KV, MTP, Threads, Parallèle et Port se modifient avant le lancement dans Réglages avancés, dans les limites affichées.
3. L'état passe de Arrêté à Chargement puis Prêt quand /v1/models répond. Arrêter libère le processus lancé par GenStudio.

### Partage du GPU

- Avec « Générations d’abord », un rendu qui arrive arrête le LLM GPU, s'exécute, puis le même profil est relancé automatiquement quand la file est vide.
- Avec « LLM d’abord », les générations attendent en file pendant que le LLM GPU tourne ; le message « GPU occupé par le LLM » reste visible.
- Le profil Bonsai CPU peut tourner pendant les générations, sans utiliser le GPU. Un avertissement apparaît si la RAM libre risque de manquer pour tela.

### Tester le chat

Quand un profil est prêt, tout utilisateur connecté peut écrire dans le bac à sable. La réponse arrive en streaming par GenStudio. La température règle la variété et « Réflexion » active enable_thinking, plus lent mais utile pour les réponses difficiles.

> **À retenir :** Le port par défaut est 8080 et l'alias qwen4 reste compatible avec le routeur existant. L'instance de test ou une configuration locale peuvent utiliser un autre port sans changer le comportement par défaut.

## Upscaler une image ou une vidéo, et créer un objet 3D

### Upscale d’image

Dans Image → « Agrandir une image » → « Upscale image », envoie une image et choisis ×2 ou ×4. Le facteur ×4 produit 16 fois plus de pixels et demande beaucoup plus de temps et de VRAM.

### Upscale de vidéo

- « Upscale vidéo rapide ×2 » utilise RelayVSR ×2 ; « Upscale vidéo ×4 (4K) » utilise RelayVSR ×4. La durée traitée se règle de 1 à 60 secondes.
- « Upscale vidéo (SeedVR2) » propose ×2 ou ×3 ; il vise une image très nette mais demande plus de temps et de mémoire.
- Dans Galerie, le bouton Upscale d'une vidéo ouvre le mode rapide ×2 avec la vidéo déjà placée. Pour ×4 ou SeedVR2, choisis le modèle dans Vidéo.

### Objet 3D

1. Ouvre Image → « Créer un objet 3D » → « Objet 3D ». Envoie une image contenant l'objet à reconstruire.
2. Choisis le Moteur : TRELLIS.2 est le moteur de référence ; Pixal3D est une alternative dont le temps et la VRAM n'ont pas été mesurés sur cette machine.
3. Choisis le Maillage (50k, 200k ou 700k faces) et la Résolution voxel (1024³ ou 1536³). Plus de détail coûte plus de temps et de VRAM.
4. Lance la génération. Le résultat est un fichier GLB texturé, affiché dans Galerie et téléchargeable.
5. Depuis Galerie, le bouton En 3D d'une image ouvre ce mode avec l'image déjà placée.

## Lire l’estimation avant de générer

Le bloc « Estimation du rendu » se met à jour quand tu changes un réglage ou ajoutes un fichier. Il affiche trois nombres : la durée estimée, la VRAM estimée et la RAM estimée. La durée est le temps de calcul prévu, pas la durée de la vidéo produite.

- Cadre vert : le rendu devrait tenir dans la VRAM.
- Cadre orange : une partie du calcul doit passer par la RAM ou une alerte mémoire existe ; le rendu sera probablement plus lent.
- Cadre rouge : débordement important ou RAM libre insuffisante ; réduis la durée, la définition, le nombre de références, ou essaie une version de modèle plus légère.

Pour tela, l'estimation peut afficher « 12/50 blocs » et un pourcentage de ralentissement : ce sont les blocs du modèle qui ne tiennent pas en VRAM et sont diffusés depuis la RAM. Plus ce nombre est élevé, plus le rendu ralentit.

> **À retenir :** L'estimation est calculée à partir de rendus réels et de coefficients de référence, mais ce n'est pas une garantie. Une autre charge sur la carte graphique, une température élevée ou un redémarrage de moteur peuvent modifier le temps réel.

## Choisir un LoRA et une version du modèle

Sur plusieurs modes vidéo, « LoRA / vitesse » change le compromis entre rapidité et fidélité. Les noms et les étapes varient selon le mode : touche l'icône (i) de chaque choix pour lire exactement ce qu'il fait.

- Pika Flex 6 étapes est présenté comme un bon compromis qualité/vitesse avec des mouvements nets.
- Les variantes Turbo sont plus rapides, avec un risque de flou de mouvement ou de perte de détails.
- DMAD 6 étapes est un style alternatif à Pika Flex.
- Sans LoRA utilise davantage d'étapes : c'est plus lent, mais généralement plus fidèle au prompt et aux détails.

« Version du modèle » choisit la quantification des poids. INT8 est la référence, avec environ 20 Go de VRAM. W6A8 économise environ 5 Go de VRAM et limite le débordement vers la RAM, avec un léger compromis de qualité et un temps proche.

Sur tela, changer de LoRA ou de version du modèle redémarre le moteur, ce qui ajoute environ 30 secondes. « Attention creuse (Spark) » activée accélère et réduit un peu la VRAM quand la taille convient ; désactivée, l'attention est dense et plus lente, avec un léger gain de fidélité possible.

## File d’attente et jokers

GenStudio n'exécute qu'un rendu à la fois sur la carte graphique. Quand tu touches Générer, le rendu est ajouté à la File et l'application ouvre cet écran.

- Tout le monde voit la file, le compte, le mode, la position et l'attente estimée. Les prompts des autres comptes ne sont pas affichés ; l'administrateur peut les voir.
- Sur tes rendus en attente, tu peux utiliser un joker avec l'étoile, modifier le prompt avec le crayon ou annuler avec la croix. Un rendu en cours peut aussi être annulé.
- L'administrateur peut monter ou descendre les priorités, modifier un prompt en attente et annuler n'importe quel rendu.

Le nombre de jokers restants apparaît près de l'étoile dans Image, Vidéo et File. Tu peux cocher « Utiliser un joker » avant de générer, ou utiliser l'étoile sur une génération déjà en attente. Un joker augmente la priorité pour passer devant la file ordinaire.

> **À retenir :** Si tu annules une génération encore en attente qui avait utilisé un joker, le joker est remboursé. Une annulation après le début du rendu ne rembourse pas le joker. Le quota mensuel, le solde maximum et le report éventuel sont réglés par l'administrateur.

Le nombre maximal de générations que tu peux avoir en même temps dans la file est indiqué dans Moi. Si la file est en pause ou coupée, les demandes restent conservées et repartent quand le serveur revient en ligne.

## Galerie et filtres

La Galerie montre tes rendus terminés ou échoués. L'administrateur peut activer « Tous les comptes » pour voir aussi ceux des autres utilisateurs.

1. Touche une vignette pour ouvrir le détail : lecture, téléchargement de chaque fichier, Favori, Réutiliser, Variante, Animer, En 3D, Upscale ou Supprimer selon le type de rendu.
2. Utilise la recherche pour retrouver un mot présent dans le prompt.
3. Ouvre « Filtres avancés » pour filtrer par Mode, Moteur, LoRA, Format, Durée du rendu, date Depuis/Jusqu'au et tri Plus récents/Plus anciens.
4. Le compteur indique le nombre de filtres actifs ; Réinitialiser remet tout à zéro. « Charger la suite » affiche les résultats suivants.

> **À retenir :** Le filtre « Durée du rendu » concerne le temps de calcul réel (moins d'une minute, de 1 à 3 minutes, plus de 3 minutes), pas la durée de la vidéo produite.

- Variante relance le même mode avec un nouveau tirage aléatoire (nouveau seed).
- Réutiliser ouvre le même mode avec les réglages du rendu.
- Supprimer demande confirmation et efface définitivement le rendu et ses fichiers.

## Enregistrer et réutiliser des profils de réglages

1. Dans Image ou Vidéo, choisis une tâche, un modèle et règle ses options.
2. Dans la carte Profils, touche « Enregistrer ces réglages », donne un nom, puis valide.
3. Pour réutiliser le profil, choisis-le dans « Charger un profil » : l'application ouvre le mode associé et remet ses réglages.
4. Pour supprimer un profil, ouvre Moi → Profils enregistrés et touche la corbeille.

> **À retenir :** Un profil enregistre les réglages texte, nombres et options, mais pas les images, vidéos ou audios envoyés. Il faut ajouter les médias à nouveau après avoir chargé un profil.

## Comprendre le bandeau d’état

Le bandeau situé en haut de chaque écran après connexion indique l'état du serveur de génération.

- Moteur : Tela, ComfyUI, LLM ou Aucun moteur. Aucun moteur signifie simplement qu'aucun moteur n'est chargé pour le moment.
- Modèle et LoRA : ils sont affichés quand l'application connaît la configuration chargée.
- État : le libellé Pause ou Hors ligne apparaît quand la file n'est plus en fonctionnement normal.
- Métriques : VRAM utilisée/totale et température de la carte graphique quand la télémétrie est disponible.
- Rendu : numéro, mode, étape et progression du rendu actif ; sinon nombre de demandes en attente, « GPU occupé par le LLM » ou « Aucun rendu en cours ».

> **À retenir :** L'onglet Admin → Serveur donne aussi l'utilisation GPU, la consommation, le ventilateur et le lien PCIe.

## Administration : comptes, jokers et mode jeu

L'onglet Admin n'est visible que pour un compte administrateur. Il contient quatre sections : Serveur, Utilisateurs, Jokers et Journal.

### Serveur et mode jeu

- En ligne : la file démarre les générations normalement.
- Pause : le moteur reste chargé, mais aucune nouvelle génération n'est lancée ; les demandes restent en file.
- Coupé (jeu) : le moteur actif et le LLM lancé par GenStudio sont arrêtés et la VRAM est libérée pour jouer. Un rendu en cours est remis en file et les demandes sont conservées.
- Recharger recharge le catalogue des modes après l'ajout d'un dossier dans server/apps.
- Dans Texte, l'administrateur démarre ou arrête les profils LLM et choisit la priorité entre générations et LLM.

### Comptes

- Créer un utilisateur avec un identifiant ; un mot de passe temporaire est affiché une seule fois et devra être changé à la première connexion.
- Pour chaque compte : ajouter ou retirer un joker, régler le quota mensuel ou laisser le champ vide pour utiliser le réglage global, régler le maximum de générations en file, réinitialiser le mot de passe, changer le rôle, désactiver/réactiver ou supprimer.
- Supprimer un compte supprime aussi ses générations et ses fichiers ; l'application demande confirmation.

### Jokers

La section Jokers règle le nombre attribué par mois par défaut, le solde maximum et le report des jokers non utilisés. L'historique indique la date, le compte, le changement, le motif et l'auteur. Les ajustements individuels se font dans Utilisateurs.

### Journal

La section Journal affiche les dernières actions enregistrées : date, compte, action, cible, détail et adresse IP.

> **À retenir :** Le mode jeu est réservé à l'administrateur. Il ne supprime pas la file : il libère la carte graphique et permet de remettre le service En ligne ensuite.
