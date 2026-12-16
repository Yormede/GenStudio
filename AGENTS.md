# Contexte permanent GenStudio (pour tout agent)
- GenStudio : file d'attente multi-utilisateurs de génération IA (image, vidéo MiniMax H3, 3D, upscale) sur un mini-PC
  Windows 11 + RTX 3090 24 Go externe (PCIe Gen4 x4), 44 Go de RAM. EN PRODUCTION : l'utilisateur s'en sert, ne jamais
  le laisser hors ligne, ne jamais le passer en "offline".
- Code : server/src (Node 24, Hono, node:sqlite), server/apps/*/app.json (+ workflow.api.json ComfyUI), web/ (PWA vanilla
  JS, h() → textContent, jamais innerHTML avec des données), tools/ (scripts, selftest). Lire README.md, RAPPORT_V2.md.
- Deux moteurs, jamais en même temps sur le GPU : ComfyUI (port 8190, comfy.mjs) et tela 0.5.22 (port 18765, tela.mjs).
- UN SEUL dépôt git à la racine C:\GenStudio, publié en PUBLIC sur GitHub (Yormede/GenStudio). Ne committe pas toi-même
  sauf consigne : la publication passe par tools\publish.ps1 -Message "..." (scan anti-secrets, commit, push).
  Rien de privé dans les fichiers suivis : pas d'e-mail, de jeton, d'adresse Tailscale, de données utilisateur.
- Redémarrage du serveur après modif serveur :
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ? { $_.CommandLine -match 'src\\index\.mjs' } | % { Stop-Process -Id $_.ProcessId -Force }; Start-Sleep 2; Start-ScheduledTask -TaskName GenStudio-Server
  puis vérifier http://127.0.0.1:8787/api/status (login requis) ou C:\GenStudio\tools\gs.cmd status. Le web/ est servi
  statiquement : pas de redémarrage pour web/ (penser au cache du service worker sw.js : incrémenter sa version).
- Tests : tools\mk_selftest.mjs crée l'admin gs_selftest ; tools\selftest.mjs run <app> @params.json [--clé fichier] ;
  tools\cleanup_selftest.mjs à la fin (obligatoire). Captures UI : Playwright dans tools\convert (channel 'chrome').
- Interdits : télécharger des modèles, toucher à ComfyUI/tela/modèles/Comfy Desktop/autres projets, lire secrets\,
  publier quoi que ce soit, git push. Aucune affirmation non vérifiée dans les rapports.
- Langue : français (interface, commits, rapports).
