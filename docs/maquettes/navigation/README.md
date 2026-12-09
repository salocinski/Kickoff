# Maquettes de navigation (KIC-29)

Trois propositions pour repenser la navigation. Ouvrir les `.html` dans un navigateur, ou voir les `.png`. Ce sont des maquettes : aucun code de l'application n'est modifié.

## Constat actuel
- 5 pages à plat dans la barre latérale : Session, Historique, Cumul, Saisons, Équipes.
- Les filtres (période, mode, joueur) sont propres à chaque page et se réinitialisent.
- L'état de la session n'est visible que sur la page Session.
- Pas de raccourcis clavier.

## Bonnes pratiques retenues
Filtres globaux persistants · état de la session toujours visible · divulgation progressive (peu d'entrées, détail au clic) · raccourcis et palette de commandes · 3 à 5 entrées principales · retour et position toujours clairs.

## Propositions
| | Idée | Atouts | Limites |
|---|---|---|---|
| **N1** Rail + palette | Rail d'icônes de 64 px, filtres globaux dans l'en-tête, palette Ctrl K (aller à, actions, changer de profil) | Maximum de place, rapide au clavier, évolutif | Icônes à apprendre, la palette se découvre peu |
| **N2** Barre du haut | 4 entrées (Aujourd'hui, Progression, Équipes, Saisons), sous-onglets, pastille de session fixe, fil d'Ariane, filtres communs | Structure la plus lisible, regroupe Historique, Cumul et Records | Moins de place en hauteur, profils dans un menu |
| **N3** Accueil en cartes | Accueil avec une carte par sujet (session, rang, semaine, équipes, saison), bouton Retour, barre d'état de session | Très simple pour un usage occasionnel, vue d'ensemble immédiate | Un clic de plus pour le détail, peu adapté à un usage intensif |

## Recommandation
**N2**, avec la palette Ctrl K de N1 en complément : elle regroupe 5 pages en 4 entrées, rend la session et les filtres persistants, et reste simple à construire. N3 peut devenir la page « Aujourd'hui ».
