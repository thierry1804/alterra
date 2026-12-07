# Processus de validation paramétrable : conception du lot 1

Statut : lot 1 codé le 7 décembre 2026. Les décisions antérieures à sa mise en service ne sont pas
reconstituées dans `PointageStepDecision` ; l'historique affiché vient toujours du journal d'audit.

## Décisions prises

| Sujet | Décision |
|---|---|
| Périmètre | Validation des pointages. Les bordereaux (finance, DG) viendront ensuite. |
| Conditions | Par site et par type d'activité. |
| Validations en parallèle | Non. Un pointage est à une seule étape à la fois. |
| Pointages en cours | Ils gardent la version du processus sous laquelle ils ont été saisis. |
| PWA | Seule la première étape se valide sur téléphone. |
| Publication | Réservée à l'administrateur. |

## But du lot 1

Faire passer la chaîne actuelle (validation site, puis validation technique) par un moteur de
processus décrit en base, **sans aucun changement visible ni changement de comportement**.

Hors lot 1 : l'éditeur graphique (lot 2), les conditions et embranchements (lot 3), le schéma dans
la grille de permissions (lot 4).

## Modèle de données

Nouvelles tables :

| Table | Contenu |
|---|---|
| `ValidationProcess` | Une version du processus : numéro, état (brouillon, publié, archivé), auteur et date de publication. Une seule version publiée à la fois. |
| `ProcessStep` | Une étape : clé, libellé, droit exigé, mode (pointage par pointage ou par lot), contrôle biométrique exigé, possible sur la PWA. |
| `ProcessTransition` | Un lien entre deux étapes. La condition (site, type d'activité) reste vide au lot 1. |
| `PointageStepDecision` | Qui a décidé quoi, à quelle étape, quand, avec quel motif. |

Colonnes ajoutées à `Pointage` : `processId` (version suivie), `currentStepId` (étape attendue,
vide quand le processus est terminé), `processCompletedAt`.

La version 1 est créée par la migration :

```
Saisie -> Validation site (pointage:valider_site, biométrie, PWA)
       -> Validation technique (pointage:valider_technique, par lot)
       -> Terminé : éligible au bordereau
```

## Ce qui ne change pas au lot 1

- `status`, `validatedAt` et `technicalValidatedAt` restent écrits comme aujourd'hui. Les écrans,
  rapports, tableaux de bord et la PWA continuent de les lire.
- La règle d'éligibilité au bordereau (`services/pointages/eligibility.ts`) **n'est pas modifiée**.
  Elle ne passera sur `processCompletedAt` qu'au lot 2, après comparaison des deux résultats.
- Les droits, les routes et les réponses de l'API restent identiques.

## Moteur

Un seul module, `services/process/`, reçoit les décisions. Les services existants l'appellent dans
la même transaction que leur écriture actuelle :

| Événement | Service appelant | Effet sur le processus |
|---|---|---|
| Saisie synchronisée | `pointages/sync.service.ts` | Rattache la version publiée, place sur la première étape. |
| Validation site | `pointages/validation.service.ts` | Enregistre la décision, passe à l'étape suivante. |
| Validation technique | `pointages/technical-validation.service.ts` | Enregistre la décision, termine le processus. |
| Rejet | `pointages/validation.service.ts` | Enregistre la décision, plus d'étape attendue. |
| Correction, renvoi | `pointages/correction.service.ts` | Revient à la première étape. Les décisions passées sont conservées. |
| Précision demandée ou close | `workflows/clarification-request.service.ts` | L'étape attendue ne change pas. |

## Reprise des pointages existants

| État actuel | Étape attendue | Terminé le |
|---|---|---|
| En attente ou précision demandée | Validation site | |
| Validé, sans validation technique | Validation technique | |
| Validé, avec validation technique | | date de la validation technique |
| Rejeté | | |

## Vérifications avant de livrer

1. Les tests existants passent sans être modifiés, hormis les simulations de base à compléter.
2. Un test par ligne des deux tableaux ci-dessus.
3. Sur la base de développement : la liste des pointages éligibles au bordereau selon la règle
   actuelle est identique à celle selon `processCompletedAt`. Tout écart bloque la livraison.
4. La migration est essayée sur une copie de la base avant d'être appliquée.

## À décider avant le lot 2

- **Plusieurs versions.** La validation technique applique la version publiée à tout un lot. Avant
  de publier une deuxième version, elle devra traiter les pointages version par version.
- **Rejet aux étapes suivantes.** Aujourd'hui, la validation technique ne peut pas rejeter. Dans un
  processus dessiné, une étape ultérieure doit-elle pouvoir le faire ? Proposition : oui, le
  pointage revient au chef d'équipe et recommence au début, tant qu'il n'est pas dans un bordereau.
- **Qui fait une étape ajoutée.** Les deux étapes actuelles reposent sur un droit existant.
  Proposition : une étape ajoutée désigne directement un ou plusieurs rôles.
- **Un cas réel** que la chaîne actuelle ne permet pas, pour vérifier que l'éditeur y répond.

## Règles de publication prévues au lot 2

Une version ne pourra être publiée que si elle a un seul point de départ, si tous les chemins
mènent à la fin, sans boucle, avec au moins une validation avant paiement et au moins un compte
capable de réaliser chaque étape.
