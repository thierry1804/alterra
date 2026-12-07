# Processus de validation paramétrable : lots 2 à 4

Suite de `processus-validation-lot1.md`. Décrit ce que fait le code des lots 2, 3 et 4.

## Décisions

- Une étape après la première peut rejeter : le pointage revient au chef d'équipe et recommence au
  début. Impossible dès qu'il est dans un bordereau (409 `IN_BORDEREAU`).
- Une étape ajoutée est confiée à un ou plusieurs rôles, qui doivent avoir `pointage:lecture`.
- La première étape reste la « Validation site » (droit `pointage:valider_site`, biométrie, PWA).
  Elle est verrouillée dans l'éditeur : la PWA, le statut et les rapports en dépendent.
- Pas de validations en parallèle. Conditions : site et type d'activité.
- Un pointage garde la version du processus sous laquelle il a été saisi.
- Créer et publier un processus : droit `role:gerer` (administrateur).

## Sens des champs

| Champ | Sens |
|---|---|
| `status` = `PENDING` | La première étape n'est pas faite. |
| `status` = `VALIDATED` | La première étape est faite. |
| `currentStepId` | L'étape attendue. |
| `processCompletedAt` | Toutes les étapes du chemin sont faites. |
| `technicalValidatedAt` | Écrit quand l'étape `TECHNICAL` est approuvée. |

Un pointage est payable si `status = VALIDATED`, `processCompletedAt` est renseigné et
`currentStepId` est vide. La migration du lot 2 réaligne d'abord les pointages de la version 1 sur
les champs qui faisaient foi jusque-là.

## Lot 2 : éditeur, publication, exécution

- Page « Processus de validation » (Administration) : version publiée, un seul brouillon à la fois,
  ajout, ordre et suppression d'étapes, rôles et mode de chaque étape, publication. La validation
  technique peut être retirée, puis remise.
- Publication refusée si le processus n'a pas un seul départ sur la validation site, si un chemin
  n'atteint pas la fin, en cas de boucle ou d'étape isolée, si une étape n'a aucun compte actif
  capable de la faire, ou si un rôle désigné n'a pas `pointage:lecture`.
- Un rôle désigné par une étape encore en service ne peut pas être supprimé.
- Une étape « par lot » ne s'approuve que par lot (semaine, site, sous-activité) ; les autres,
  pointage par pointage. La validation par lot traite les pointages version par version.
- Refaire la validation site recommence le processus : les validations suivantes d'un passage
  précédent sont à refaire. Il en va de même à la clôture d'une demande de précision.
- Aucune précision ne peut plus être demandée sur un pointage déjà dans un bordereau
  (409 `IN_BORDEREAU`).

## Lot 3 : embranchements

- Une étape peut avoir plusieurs suites, avec une condition de site et/ou de type d'activité. La
  première condition qui correspond est suivie.
- Chaque étape a exactement un lien « dans tous les autres cas », placé en dernier.
- Les conditions sont évaluées au moment où le pointage quitte l'étape, avec le site actuel du
  travailleur et la catégorie de la sous-activité.
- Si la suite ne peut pas être déterminée, le pointage reste sur son étape : 409 `PROCESS_BLOCKED`
  à l'unité ; en validation par lot, il n'est ni modifié ni compté.
- Publication refusée aussi si une condition est masquée par une précédente, ou si, avec des
  conditions de site, une étape de branche n'a personne pour un site qui peut y arriver.

## Lot 4 : schéma dans « Rôles et groupes »

Au-dessus de la grille : le processus publié, embranchements compris, avec sous chaque étape les
rôles autorisés (« aucun compte » signalé). Le schéma peut être masqué. Il suit les droits
enregistrés, pas les modifications en cours dans la grille.

Anomalies, calculées à chaque affichage et sans rien bloquer :

- pointages en attente d'une étape, toutes versions confondues, qu'aucun compte actif ne peut plus
  traiter vu son rôle et sa portée (site ou équipe) ;
- étape sans compte actif, y compris pour un site d'une branche, ou rôle désigné qui ne voit plus
  les pointages ;
- même rôle autorisé sur deux étapes successives ;
- validation site confiée à un rôle de portée « tous les sites ».

## Acteurs de la chaîne

Chaîne affichée : saisie, validation site, validation technique (et étapes ajoutées), création du
bordereau, validation finance, validation DG, export MVola. La saisie, la création du bordereau et
l'export s'exécutent ; les autres étapes valident ou refusent.

- Les rôles de chaque étape se choisissent dans l'éditeur, y compris pour les étapes fixes.
- Dès qu'une version publiée désigne des acteurs, les droits `pointage:saisie`,
  `pointage:valider_site`, `pointage:valider_technique`, `bordereau:generation`,
  `bordereau:valider_finance`, `bordereau:valider_dg` et `paiement:export` viennent d'elle
  (table `ProcessActor`) et plus des groupes de permissions. Avant cela, rien ne change.
- Ces droits changent à la publication, pour tous les pointages et bordereaux, y compris ceux des
  versions précédentes. Les rôles des étapes ajoutées restent attachés à leur version.
- Publication refusée si une action n'a aucun compte actif, ou si un rôle désigné ne voit pas ce
  sur quoi il agit. Hors Administrateur, on ne désigne un acteur que pour un droit qu'on détient.
- La double validation des bordereaux par deux personnes différentes est inchangée.
