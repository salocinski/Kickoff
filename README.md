# Kickoff

Suivi local des statistiques de sessions Rocket League (Electron + React + TypeScript).

## Utilisation
1. Activer l'API Stats du jeu : dans le dossier d'installation, `TAGame/Config/DefaultStatsAPI.ini`, mettre `PacketSendRate=30` (l'application se connecte au `WebPort`, 49124 par défaut), puis relancer le jeu.
2. `npm install && npm run dev`
3. Saisir votre pseudo en jeu, « Démarrer la session », jouer, puis « Clôturer la session ».

Scripts : `npm run typecheck`, `npm test`, `npm run build`, `npm run dist`.

## Installeur Windows
`npm run dist` construit `dist/Kickoff-Setup-<version>.exe` (NSIS, Windows x64, installation par utilisateur, dossier au choix, aucune mise à jour automatique). Les données restent dans `%APPDATA%\kickoff\` : désinstaller ne les supprime pas.

Limites connues : installeur non signé (SmartScreen peut avertir), icône Electron par défaut, pas de mise à jour automatique.

**Ne pas diffuser l'installeur publiquement** : il embarque les icônes de rang © Psyonix (sources Liquipedia, usage fair use). Garder le dépôt et l'installeur privés sans accord de Psyonix.

Projet non affilié à Psyonix / Epic Games.
