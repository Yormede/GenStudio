@echo off
cd /d C:\GenStudio
codex exec --skip-git-repo-check --approve-for-me --add-dir C:\Users\Ahmi\.cache\tela -C C:\GenStudio "Lis le fichier C:\GenStudio\TACHE_TELA_NUIT.md et execute entierement la mission qu'il decrit, en respectant toutes ses regles. Termine par le rapport demande." > C:\GenStudio\logs\codex_nuit.log 2>&1