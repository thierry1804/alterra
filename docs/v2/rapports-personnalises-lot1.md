# Rapports personnalisés

Statut : les trois lots sont codés.

## Décisions prises

| Sujet | Décision |
|---|---|
| Qui crée | L'opération. |
| Partage | Un rapport peut être partagé avec d'autres rôles. |
| Coûts | L'opération les voit. |
| Envoi par e-mail | Non. |
| Export | Oui. |

## Lots

| Lot | Contenu |
|---|---|
| 1 | Pointages : créer, enregistrer, partager, exporter. Tableau et tableau croisé. |
| 2 | Graphiques et chiffres clés. |
| 3 | Autres sources (paiements, bordereaux, présence, travailleurs), données composites, plusieurs blocs par rapport. |

Le partage et l'export, d'abord prévus après le socle, entrent dans le lot 1 : sans eux, l'opération ne
peut rien livrer.

## Composition d'un rapport

Une entrée de menu « Mes rapports », sous Pilotage. La page « Rapports » (rapports fixes) ne change
pas. L'entrée n'apparaît qu'aux rôles qui conçoivent ou qui ont reçu un rapport.

Un rapport se compose de :

- **Période** : semaine, mois, année en cours, 30 derniers jours (relatives, recalculées à chaque
  ouverture) ou dates fixes.
- **Regroupements**, jusqu'à trois en lignes et un en colonnes : site, zone, parcelle, équipe,
  travailleur, famille d'activité, activité, unité, jour, semaine, mois, état du pointage.
- **Mesures** (voir ci-dessous).
- **Filtres** : site, équipe, famille d'activité, activité, état.
- Tri, totaux et sous-totaux.

L'aperçu se met à jour pendant la composition. Il est limité à 5 000 lignes ; au-delà, la page demande
de regrouper ou de filtrer davantage.

### Mesures

| Mesure | Définition | Droit exigé |
|---|---|---|
| Quantité | Somme des quantités des pointages non rejetés. Toujours séparée par unité. | |
| Pointages | Nombre de pointages. | |
| Personnes | Travailleurs distincts. | |
| Jours travaillés | Couples travailleur et date distincts. | |
| Taux de rejet | Pointages rejetés sur pointages saisis. | |
| Coût saisi | Montant des pointages non rejetés, validés ou non. Même calcul que la validation technique. | voir les montants |
| Coût payable | Montant des pointages dont la validation est terminée. | voir les montants |
| Coût moyen par unité | Coût saisi divisé par la quantité, séparé par unité. | voir les montants |

Deux coûts distincts évitent de comparer un montant encore en attente avec un bordereau. Les montants
réellement payés (ajustements, ISI) viennent des paiements.

Le site d'un pointage est le site actuel du travailleur, comme dans le reste de l'application : un
travailleur muté emporte ses pointages passés.

## Graphiques, autres sources et blocs

Un rapport contient de un à six blocs. Chaque bloc choisit son affichage : tableau, barres, courbe,
secteurs ou chiffres clés. Le tableau croisé n'existe qu'en tableau.

- Un graphique par échelle et par unité : jamais deux axes, jamais des unités additionnées.
- Les secteurs montrent les cinq plus grandes parts, le reste sous « Autres ».
- Chaque graphique garde ses chiffres consultables (« Voir les chiffres »).

| Source | Mesures | Droit exigé |
|---|---|---|
| Présence | Présences, personnes présentes | lecture de la présence |
| Paiements | Paiements, personnes payées, brut, ISI, net | lecture des paiements |
| Bordereaux | Bordereaux, montant net | lecture des bordereaux ; fermé aux comptes d'équipe |
| Travailleurs | Travailleurs, travailleurs actifs | lecture des travailleurs |

**Données composites** : un bloc peut réunir des mesures de plusieurs sources, rapprochées sur les
regroupements qu'elles ont en commun, et calculer entre elles (addition, soustraction, produit,
rapport ; quatre calculs au plus). Un regroupement ou un filtre qu'une des sources ne connaît pas est
refusé plutôt qu'ignoré.

### Modèles fournis

Faute de rapports existants à reproduire, quatre modèles à copier et ajuster :

1. Production par site et par activité, semaine en cours.
2. Coût par famille d'activité et par mois, année en cours.
3. Activité par équipe : personnes, jours travaillés, quantités.
4. Qualité de saisie : taux de rejet par site et par équipe.

## Droits et partage

- Nouveau droit « Concevoir et partager des rapports », donné au rôle Opération.
- Le droit « Voir les montants des pointages » est ajouté à l'Opération. Il ouvre aussi les montants
  sur les écrans de pointages, pas seulement dans les rapports.
- Un rapport est privé tant qu'il n'est pas partagé. Le partage désigne des rôles.
- Les destinataires ouvrent et exportent. Ils ne modifient pas ; seul un rôle qui conçoit peut en
  faire sa propre copie.
- **Chacun voit ses propres données** : le rapport est recalculé avec le périmètre (site, équipe) de
  celui qui l'ouvre. Un chef de site ne voit que son site, même si l'auteur voit tout.
- **Les coûts ne se transmettent pas** : un destinataire sans le droit voit le rapport sans les
  colonnes de coût, avec une mention.

## Export

Excel (une feuille par bloc, avec totaux), CSV et PDF. Les fichiers contiennent les chiffres, pas les
graphiques. Le fichier reprend la période, les filtres, l'auteur de
l'export et la date. Chaque export est inscrit au journal d'audit, comme aujourd'hui.

## Technique

- Tables `CustomReport` (nom, description, définition, auteur) et `CustomReportShare` (rôle).
- La définition ne contient que des clés d'un catalogue écrit dans le code. Aucun texte de
  l'utilisateur n'entre dans une requête.
- Les calculs sont des requêtes SQL d'agrégation. Elles ne passent pas par le filtrage automatique
  par périmètre de l'application : le filtre site et équipe est donc ajouté explicitement par le
  moteur, et refusé par défaut si le périmètre est inconnu.

## Vérifications avant de livrer

1. Pour chaque regroupement et chaque mesure, un compte de site et un compte d'équipe n'obtiennent
   que leurs données.
2. Sans le droit sur les montants, aucune valeur de coût dans la réponse ni dans les trois exports.
3. Sur la base de développement, les totaux concordent avec la validation technique et les rapports
   fixes pour la même période.
