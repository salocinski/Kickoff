# Kickoff

Suivi local des statistiques de sessions Rocket League (Electron + React + TypeScript).

## Utilisation
1. Activer l'API Stats du jeu : dans le dossier d'installation, `TAGame/Config/DefaultStatsAPI.ini`, mettre `PacketSendRate=30` (l'application se connecte au `WebPort`, 49124 par défaut), puis relancer le jeu.
2. `npm install && npm run dev`
3. Saisir votre pseudo en jeu, « Démarrer la session », jouer, puis « Clôturer la session ».

Scripts : `npm run typecheck`, `npm test`, `npm run build`.

Projet non affilié à Psyonix / Epic Games.
