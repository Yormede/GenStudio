@echo off
cd /d C:\GenStudio
codex exec --skip-git-repo-check --approve-for-me --add-dir C:\Users\Ahmi\.cache\tela -C C:\GenStudio "Lis le fichier C:\GenStudio\TACHE_GENSTUDIO_V2.md et execute entierement la mission qu'il decrit, en respectant toutes ses regles. Termine par le rapport demande." > C:\GenStudio\logs\codex_v2.log 2>&1