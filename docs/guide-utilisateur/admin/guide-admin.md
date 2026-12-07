# ALTERRA : guide de la plateforme d'administration (ordinateur)

Ce guide s'adresse aux personnes qui utilisent ALTERRA sur un ordinateur : chefs de service, responsables techniques, finance, direction, trésorerie, opérations, géomaticiens et administrateurs. Aucune connaissance informatique particulière n'est nécessaire.

L'application mobile utilisée sur le terrain fait l'objet d'un guide séparé.

> Les captures d'écran ont été faites sur une copie d'essai : les noms, numéros de téléphone et montants sont fictifs. Les fonds de carte (images de terrain) n'y apparaissent pas, la carte y est donc grise. Le menu que vous voyez dépend de votre rôle : il peut être plus court que sur les images.

## Sommaire

1. [Comprendre la chaîne : de la saisie au paiement](#chaine)
2. [Selon mon rôle, où aller](#roles-ou-aller)
3. [Prise en main](#prise-en-main)
4. [Tableau de bord](#tableau-de-bord)
5. [Mes rapports](#mes-rapports)
6. [Demandes du terrain](#demandes)
7. [Pointages](#pointages)
8. [Validation technique](#validation-technique)
9. [Autres validations](#autres-validations)
10. [Badges NFC](#badges)
11. [Paiements : générer les bordereaux](#paiements)
12. [Bordereaux : validations finance et DG](#bordereaux)
13. [Export MVola et retour MVola](#export-mvola)
14. [Factures](#factures)
15. [Rapports](#rapports)
16. [Travailleurs](#travailleurs)
17. [Sites](#sites)
18. [Zones et parcelles](#zones)
19. [Carte](#carte)
20. [Activités et tarifs](#activites)
21. [Unités](#unites)
22. [Utilisateurs](#utilisateurs)
23. [Journal d'audit](#audit)
24. [Rôles et groupes](#roles-et-groupes)
25. [Processus de validation](#processus)
26. [Paramètres](#parametres)
27. [Questions fréquentes et dépannage](#faq)
28. [Glossaire](#glossaire)

<a id="chaine"></a>

## 1. Comprendre la chaîne : de la saisie au paiement

ALTERRA suit le travail journalier de la main-d'œuvre communautaire (les « MOC ») depuis le terrain jusqu'au paiement par MVola. Un travail saisi s'appelle un **pointage**. Il ne peut être payé qu'après avoir franchi toutes les étapes.

| N° | Étape | Qui la fait (réglage en service) | Où | Résultat |
| --- | --- | --- | --- | --- |
| 1 | Saisie des pointages | Chef d'équipe, Chef de service, Administrateur | Application mobile | Pointage « En attente » |
| 2 | Validation site | Chef de service (le « chef de site »), Administrateur | [Pointages](#pointages) (ou application mobile) | Pointage « Validé » ou « Rejeté » |
| 3 | Validation technique | Responsable technique forestier, Administrateur | [Validation technique](#validation-technique) | Pointage prêt pour le bordereau |
| 3 bis | Étapes ajoutées, s'il y en a | Les rôles désignés | [Autres validations](#autres-validations) | Étape franchie |
| 4 | Création du bordereau | Finance, Administrateur | [Bordereaux](#bordereaux) ou [Paiements](#paiements) | Bordereau « À valider (finance) » |
| 5 | Validation finance | Finance, Administrateur | [Bordereaux](#bordereaux) | « À valider (DG) » |
| 6 | Validation DG | DG, Administrateur | [Bordereaux](#bordereaux) | « Validé » : plus rien ne change |
| 7 | Export MVola | Trésorerie, Administrateur | [Export MVola](#export-mvola) | Fichier téléchargé, bordereau « Exporté » |
| 8 | Retour MVola | Personne ayant le droit d'importer le retour | [Export MVola](#export-mvola) ou [Paiements](#paiements) | Paiements « Payé » ou « Échec » |

**À propos de l'étape 4.** La Finance crée le bordereau depuis la page **Bordereaux** (voir [Comment créer un bordereau](#creer-bordereau)). Les personnes qui voient la page **Paiements** peuvent aussi le faire depuis cette page.

Règles à retenir :

- Un **bordereau** regroupe les paiements d'**un site** pour **une semaine**.
- La validation finance et la validation DG doivent être faites par **deux personnes différentes**.
- Un pointage rejeté retourne au chef d'équipe. Après correction, il recommence toutes les étapes.
- Les personnes autorisées à chaque étape se règlent sur la page [Processus de validation](#processus). Le tableau ci-dessus décrit le réglage en service au moment de la rédaction ; votre organisation peut le changer.

<a id="roles-ou-aller"></a>

## 2. Selon mon rôle, où aller

| Mon rôle | Pages visibles dans mon menu (réglages d'origine) | Mon travail courant |
| --- | --- | --- |
| Chef de service | Tableau de bord, Pointages, Badges NFC | Valider ou rejeter les pointages de mon site ; associer les badges |
| Responsable technique forestier | Validation technique (et Autres validations si une étape lui est confiée) | Valider les lots de la semaine |
| Finance | Tableau de bord, Bordereaux, Factures | Contrôler puis « Valider (finance) » |
| DG | Tableau de bord, Bordereaux, Factures | « Valider (DG) » |
| Trésorerie | Bordereaux, Export MVola, Factures | Exporter vers MVola, importer le retour |
| Opération | Tableau de bord, Mes rapports, Bordereaux, Paiements, Factures, Rapports, Carte | Suivre l'activité, composer des rapports |
| Géomaticien | Tableau de bord, Rapports, Zones, Carte | Tenir à jour zones et parcelles |
| Consultation | Tableau de bord, Bordereaux, Factures, Rapports | Consulter |
| Administrateur | Toutes les pages | Référentiels, comptes, réglages, demandes du terrain |
| Chef d'équipe | Aucune page utile sur ordinateur | Utiliser l'application mobile |

Un chef d'équipe qui se connecte sur ordinateur arrive sur une page « Autres validations » avec le message « Aucune étape ne vous est confiée » et un menu vide. Ce n'est pas une panne : son travail se fait dans l'application mobile.

![Écran d'un chef d'équipe sur ordinateur](images/acces-chef-equipe.png)

Chaque rôle a aussi une **portée** : « Tous les sites », « Son site » ou « Son équipe ». Un chef de service ne voit que les données de son site.

<a id="prise-en-main"></a>

## 3. Prise en main

### 3.1 Se connecter

![Écran de connexion](images/connexion.png)

1. Ouvrez l'adresse de l'application dans votre navigateur (elle vous est communiquée par l'administrateur).
2. Saisissez votre **Email** et votre **Mot de passe**. L'icône en forme d'œil permet de vérifier ce que vous tapez.
3. Cliquez sur **Se connecter**.

Vous arrivez sur la première page de votre menu. Voici par exemple l'accueil d'un chef de service : son menu est court et le compteur rouge indique les pointages à traiter.

![Accueil d'un chef de service](images/accueil-chef-site.png)

| Message affiché | Que faire |
| --- | --- |
| « Email ou mot de passe incorrect. » | Vérifiez l'adresse, les majuscules et le clavier. Après **10 essais ratés**, le compte est bloqué **15 minutes** : l'écran affiche le même message pendant ce temps, même si le mot de passe est alors correct. Attendez avant de réessayer. |
| « Saisissez le code MFA à 6 chiffres. » | Votre rôle exige la double authentification : voir ci-dessous. |
| « Code MFA invalide. » | Saisissez le code affiché en ce moment par l'application ; vérifiez que l'heure du téléphone est exacte. |

### 3.2 La double authentification

Certains rôles doivent saisir, en plus du mot de passe, un code à 6 chiffres donné par une application d'authentification installée sur leur téléphone. Avec les réglages d'origine, c'est le cas des rôles Administrateur, Finance, DG et Trésorerie ; l'administrateur peut modifier ce réglage.

**Première connexion : activer la double authentification**

![Activation de la double authentification](images/double-auth-activation.png)

1. Installez une application d'authentification sur votre téléphone.
2. Saisissez votre email et votre mot de passe puis **Se connecter**. L'écran « Activer la double authentification » apparaît.
3. « 1. Scannez ce code avec l'application » : dans l'application du téléphone, ajoutez un compte et visez le code carré.
4. « 2. Saisissez le code à 6 chiffres affiché » : tapez le code que montre le téléphone.
5. Cliquez sur **Activer et me connecter**.

**Connexions suivantes**

![Saisie du code à 6 chiffres](images/double-auth-code.png)

Saisissez email et mot de passe, puis le **Code MFA**, puis **Se connecter**.

| Message | Que faire |
| --- | --- |
| « Code invalide. Vérifiez l'heure de votre téléphone et réessayez. » | Réglez le téléphone sur l'heure automatique, attendez le code suivant. |
| « Session expirée : reconnectez-vous… » | L'activation a pris trop de temps. Cliquez sur **Retour à la connexion** et recommencez. |
| « Trop de tentatives… » | Attendez quelques minutes. |

### 3.3 Mot de passe oublié

![Mot de passe oublié](images/mot-de-passe-oublie.png)

1. Sur l'écran de connexion, cliquez sur **Mot de passe oublié ?**.
2. Saisissez votre email puis **Envoyer le lien de réinitialisation**.
3. Ouvrez le message reçu, suivez le lien et saisissez deux fois le nouveau mot de passe. Si les deux saisies diffèrent : « Les mots de passe ne correspondent pas. »

La réception du message dépend de la configuration de l'envoi d'emails ; elle n'a pas pu être vérifiée pour ce guide. Sans message reçu, demandez à l'administrateur de réinitialiser votre mot de passe (page [Utilisateurs](#utilisateurs)).

### 3.4 Le menu et la barre du haut

![Tableau de bord, menu à gauche et barre du haut](images/tableau-de-bord.png)

- **Menu de gauche** : les pages, rangées en Pilotage, Opérations, Référentiels et Administration. Un chiffre rouge signale des éléments qui attendent votre action. L'icône **Replier le menu**, à côté du nom de l'application, réduit le menu pour gagner de la place.
- **Fil de navigation** (en haut à gauche) : indique où vous êtes.
- **?** à côté de certains titres : explication des termes de la page.

![Aide contextuelle](images/aide-contextuelle.png)

### 3.5 Choisir un site

Si votre rôle couvre tous les sites, un sélecteur de site apparaît en haut.

![Sélecteur de site](images/selecteur-site.png)

Il agit sur le Tableau de bord, Pointages, Paiements, Travailleurs, Utilisateurs, Rapports, Zones, Carte et Badges NFC. Sur les autres pages il est grisé (« Sans effet sur cette page »). Pensez à le remettre sur **Tous les sites** si une liste vous paraît incomplète.

### 3.6 Rechercher une page ou une action (Ctrl+K)

![Recherche rapide](images/recherche-ctrl-k.png)

1. Appuyez sur **Ctrl** et **K** en même temps, ou cliquez sur « Rechercher une page, une action ».
2. Tapez quelques lettres.
3. Choisissez avec les flèches du clavier puis **Entrée**, ou cliquez. **Échap** ferme la fenêtre.

Selon vos droits, des actions sont proposées : « Générer le bordereau MVola », « Importer le retour MVola », « Importer des travailleurs (Excel) ». Elles vous mènent à la page concernée ; elles ne lancent rien toutes seules.

### 3.7 Les notifications

![Notifications](images/notifications.png)

La cloche indique le nombre d'éléments à traiter. Pour les personnes qui décident des demandes du terrain, elle ouvre la liste « élément(s) à traiter » ; pour les autres, elle mène directement à leur page de validation.

### 3.8 Se déconnecter

![Menu du profil](images/menu-profil.png)

Cliquez sur le rond portant vos initiales, en haut à droite, puis sur **Se déconnecter**. Faites-le toujours sur un ordinateur partagé : sinon la session peut rester ouverte plusieurs jours.

### 3.9 Bons réflexes

- Naviguez avec le menu. Recharger la page du navigateur peut vous renvoyer à l'écran de connexion.
- Si l'application annonce « Des modifications ne sont pas enregistrées. Quitter cette page… », restez et enregistrez avant de partir.
- Un petit message en bas à droite confirme chaque action. Un message rouge signale un refus : lisez-le, il explique pourquoi.

<a id="tableau-de-bord"></a>

## 4. Tableau de bord

**À quoi il sert :** voir d'un coup d'œil ce qui attend, les coûts et les effectifs. **Qui le voit :** les rôles autorisés à consulter le tableau de bord. Voir l'image de la section [3.4](#prise-en-main).

**Les cartes du haut**

| Carte | Signification |
| --- | --- |
| Pointages à valider | Nombre de pointages en attente. Cliquez pour ouvrir la liste. |
| Demandes en attente | Demandes du terrain sans réponse. « Ouvrir la file » mène à la page Demandes. |
| Prêt à exporter MVola | Montant validé qui n'a pas encore été exporté. |
| Travailleurs inscrits | Nombre de travailleurs du référentiel (dans votre portée). |
| Présence semaine | Part des travailleurs pointés sur la semaine. |

Les cartes affichées dépendent de vos droits.

**Coûts et effectifs.** Choisissez **De la semaine**, **À la semaine** et, au besoin, une **Activité**. Vous obtenez :

- **Coût payé (net)** : uniquement les paiements confirmés par l'import du retour MVola ;
- **Validé, à exporter** : validé par le DG mais pas encore envoyé ;
- **Exporté, retour attendu** : envoyé à MVola, pas encore confirmé ;
- **Travailleurs inscrits** et **Ayant travaillé** ;
- les graphiques « Comparaison des sites » et « Coût par activité ».

**Plus bas** : le tableau « Détail par site », la présence des 7 derniers jours, l'évolution des effectifs sur 8 semaines, la répartition femmes et hommes (globale, par site, par équipe) et les **Alertes** (par exemple des chefs de service sans connexion depuis 24 heures).

![Détail par site et graphiques](images/tableau-de-bord-bas.png)

L'icône **Rafraîchir**, en haut à droite, recharge les chiffres.

> Un « Coût payé » à 0 alors que des fichiers ont été envoyés est normal tant que le retour MVola n'a pas été importé.

<a id="mes-rapports"></a>

## 5. Mes rapports

**À quoi cela sert :** composer vos propres rapports (pointages, présence, paiements, bordereaux, travailleurs), les enregistrer, les partager et les exporter. **Qui la voit :** les personnes autorisées à concevoir des rapports, et celles à qui un rapport a été partagé.

![Liste des rapports et modèles](images/mes-rapports-liste.png)

La page présente vos rapports (bouton **Ouvrir** ; l'étiquette « Partagé » signale un rapport fait par quelqu'un d'autre), puis quatre **Modèles** : « Production par site et activité », « Coût par famille d'activité », « Activité par équipe » et « Qualité de saisie ».

### Comment créer un rapport à partir d'un modèle

1. Sous **Modèles**, cliquez sur **Utiliser**. (Pour partir de zéro : **Nouveau rapport**.)
2. Saisissez le **Nom du rapport** (au moins 2 caractères) et, si vous voulez, une **Description**.
3. Dans **Partager avec**, cochez les rôles qui pourront le consulter. Chacun n'y voit que ses propres données et, sans le droit nécessaire, aucun montant.
4. Réglez la **Période** : Semaine en cours, Semaine précédente, Mois en cours, Mois précédent, 30 derniers jours, Année en cours ou Dates fixes (champs **Du** et **Au**).
5. Filtrez au besoin : **Site**, **Équipe**, **Famille d'activité**, **Activité**, **État du pointage**.
6. L'aperçu à droite se met à jour à chaque changement.
7. Cliquez sur **Enregistrer**. Message : « Rapport enregistré ».

![Création d'un rapport : réglages à gauche, aperçu à droite](images/mes-rapports-editeur.png)

### Comment régler un bloc

Un rapport contient de 1 à 6 **blocs** (tableaux ou graphiques).

![Réglages d'un bloc](images/mes-rapports-bloc.png)

1. **Titre** : le nom du bloc.
2. **Affichage** : Tableau, Barres, Courbe, Secteurs ou Chiffres clés.
3. **Mesures (6 au plus)** : ce que l'on compte (quantité, personnes, coût, montant net, etc.).
4. **Regrouper par**, puis **Puis par** : jusqu'à trois niveaux (site, équipe, activité, semaine, mois, etc.).
5. **En colonnes (tableau croisé)** : pour un tableau, met un critère en colonnes.
6. **Ajouter un calcul** : combine deux mesures (÷, ×, +, −), par exemple des jours par personne.
7. **Ajouter un bloc** ou **Retirer le bloc**.

### Comment consulter, exporter, modifier

![Rapport ouvert](images/mes-rapports-ouvert.png)

1. Cliquez sur **Ouvrir**.
2. **Excel**, **CSV** ou **PDF** télécharge le résultat.
3. **Modifier** change le rapport (seul son auteur le peut), **Copier** en fait un nouveau à votre nom, **Supprimer** l'efface après confirmation (« Il disparaît aussi pour les rôles avec qui il est partagé. »).
4. **Retour à la liste** revient en arrière.

| Message | Que faire |
| --- | --- |
| « Seul l'auteur peut modifier ce rapport » | Utilisez **Copier** et modifiez votre copie. |
| « Plus de … lignes : regroupez ou filtrez davantage » | Réduisez la période ou retirez un niveau de regroupement. |
| « Plus de … colonnes : placez ce regroupement en lignes » | Retirez-le de « En colonnes » et mettez-le dans « Regrouper par ». |
| « Le filtre « … » ne s'applique pas à la source « … » » | Retirez le filtre, ou la mesure qui ne le permet pas. |
| « Export impossible » | Réessayez ; si cela persiste, prévenez l'administrateur. |

<a id="demandes"></a>

## 6. Demandes du terrain

**À quoi cela sert :** répondre aux demandes envoyées par les chefs de service (nouvelle activité, nouveau travailleur) et suivre les demandes de précision. **Qui la voit :** les personnes qui décident des demandes (par défaut l'Administrateur).

La page « Demandes terrain » a trois onglets, avec le nombre d'éléments : **Activités**, **Travailleurs** et **Précisions** (touches 1, 2 et 3 du clavier). La liste déroulante filtre par état : En attente, Acceptée, Refusée ; pour les précisions : Ouverte, Répondue, Clôturée. Les icônes en haut à droite servent à **Exporter** et **Actualiser**.

![Demandes d'activités](images/demandes-activites.png)

![Demandes de travailleurs](images/demandes-moc.png)

### Comment accepter, refuser ou demander un complément

1. Ouvrez l'onglet voulu et cliquez sur la ligne (ou sur l'icône en forme d'œil).

![Fiche d'une demande](images/demandes-fiche.png)

2. Lisez l'identité, le numéro MVola et la justification.
3. Choisissez :
   - **Accepter** : message « Demande acceptée » ;
   - **Refuser** : saisissez le **Motif de refus** (3 caractères au minimum) puis **Confirmer le refus** ;
   - **Complément** : écrivez ce qui manque puis **Envoyer le complément**.

![Refus d'une demande](images/demandes-refus.png)

Pour traiter plusieurs demandes d'un coup, cochez leurs cases : une barre de décision apparaît.

### Les demandes de précision

L'onglet **Précisions** liste les questions posées sur des pointages. La réponse est donnée par le chef d'équipe, depuis le terrain.

![Demandes de précision](images/demandes-precisions.png)

| Message | Explication |
| --- | --- |
| « Motif obligatoire pour un refus » | Remplissez le motif. |
| « Seul l'administrateur peut décider » | Votre compte n'a pas ce droit. |
| « Ce pointage est déjà dans un bordereau : aucune précision ne peut plus être demandée » | Le pointage est parti en paiement. |

<a id="pointages"></a>

## 7. Pointages

**À quoi cela sert :** la **validation site** : contrôler chaque travail saisi, puis le valider ou le rejeter. **Qui la voit :** les personnes qui valident au niveau du site (Chef de service, Administrateur) ou corrigent les pointages.

![Liste des pointages](images/pointages-liste.png)

**Filtres** : **Tous**, **En attente**, **Validé**, **Rejeté**, **Précision requise** ; dates **Du** et **Au** ; **Réinitialiser** efface les filtres. Sous le titre : le nombre de pointages affichés et leur montant total.

**Colonnes** : photo, **Date**, **MOC** (travailleur), **Activité** (avec zone et parcelle), **Qté**, **Montant**, **Bio** (contrôle biométrique), **Statut**. Cliquez sur un titre de colonne pour trier.

En haut à droite, l'icône **Exporter** produit un fichier Excel. En bas de liste, **Voir plus** charge la suite.

### Comment examiner un pointage et le valider

1. Filtrez sur **En attente**.
2. Cliquez sur la ligne : la fiche « Détail pointage » s'ouvre.

![Fiche d'un pointage](images/pointages-fiche.png)

3. Vérifiez la quantité, l'activité, la parcelle, le montant, le « Tarif snapshot » (tarif en vigueur au moment de la saisie), les dates de saisie et de réception, la géolocalisation, la biométrie de la semaine, la photo et l'historique.
4. Cliquez sur **Valider**. Message : « Pointage validé ».

Raccourcis clavier dans la fiche : **V** valide, **R** rejette, **C** corrige, les flèches passent au pointage voisin.

### Comment rejeter un pointage

1. Dans la fiche, cliquez sur **Rejeter**.
2. Écrivez le **Motif de rejet** (3 caractères au minimum) en phrase claire : le chef d'équipe le lira.
3. Confirmez avec **Rejeter**.

![Rejet d'un pointage](images/pointages-rejet.png)

### Comment valider ou rejeter plusieurs pointages

1. Cochez les cases (ou la case de l'en-tête pour tout cocher).
2. Dans la barre qui apparaît : **Valider**, ou saisissez le **Motif de rejet** puis **Rejeter**. **Désélectionner** annule.

![Validation groupée](images/pointages-validation-groupee.png)

Résultat : « Pointages mis à jour » ; ils quittent la liste « En attente ».

![Après la validation](images/pointages-valides-resultat.png)

### Les pointages « Précision requise »

Ce sont des pointages sur lesquels le chef de service a posé une question au chef d'équipe. La page Pointages de l'ordinateur n'a pas de bouton pour poser la question : elle se pose depuis l'application mobile. Les questions se suivent dans [Demandes](#demandes), onglet **Précisions**, et l'historique de la fiche indique « Précision demandée » puis « Précision apportée ».

### Comment corriger un pointage (Administrateur)

1. Ouvrez la fiche d'un pointage non validé (par exemple rejeté).

![Fiche d'un pointage rejeté](images/pointages-fiche-rejete.png)

2. Cliquez sur **Corriger**.
3. Dans « Correction admin », ajustez **Quantité**, **Date**, **Activité** ou **Zone et parcelle**.
4. Écrivez le **Motif (min. 10 caractères)**.
5. **Enregistrer la correction**. Message : « Pointage corrigé ».

![Formulaire de correction](images/pointages-correction.png)

Un pointage validé affiche : « Pointage validé (potentiellement payé) - verrouillé, aucune modification possible. »

La liste **Zone et parcelle** propose les parcelles et pépinières du site du travailleur. Elle est obligatoire pour corriger un pointage rejeté quand le site possède des parcelles.

### Erreurs fréquentes

| Message | Que faire |
| --- | --- |
| « Ce pointage est déjà traité (validé ou rejeté) — action impossible » | Rafraîchissez la liste. |
| « Ce pointage vient d'être traité par quelqu'un d'autre — rechargez avant de réessayer » | Revenez sur la page par le menu. |
| « La suite de ce pointage ne peut pas être déterminée : il reste en attente » | Prévenez l'administrateur : le processus est à vérifier. |
| « Ce travailleur a déjà un pointage pour cette activité ce jour-là » | Doublon : rejetez l'un des deux. |
| « Ce travailleur est déjà pointé sur l'activité « … » ce jour-là : une seule activité par jour » | Gardez une seule activité pour ce jour. |
| « Choisissez la zone et la parcelle (ou la pépinière) avant de valider l'activité » | La parcelle manque sur le pointage : choisissez-la avec **Corriger**, ou faites-la compléter depuis le terrain. |
| « Cette parcelle n'appartient pas au site du travailleur » | Vérifiez le site du travailleur et la parcelle. |
| « Biometric check OK required for validation in the pointage week » (message en anglais) | Un contrôle biométrique réussi est exigé pour la semaine du pointage. Faites-le faire sur le terrain. |

<a id="validation-technique"></a>

## 8. Validation technique

**À quoi cela sert :** deuxième contrôle, par **lots** : tous les pointages d'une même semaine, d'un même site et d'une même sous-activité. **Qui la voit :** Responsable technique forestier et Administrateur.

![Validation technique](images/validation-technique.png)

**Filtres** : **Du** et **Au** (semaines), **Site**, **Sous-activité**, **Activité** ; puis **À valider**, **En attente du site**, **Déjà validés**, **Tous**.

**Colonnes** : Semaine, Site, Sous-activité, Personnes, Travaux (quantité), Coût (Ar) si vous avez le droit de voir les montants, En attente site, À valider, Validés, Action.

### Comment valider un lot

1. Choisissez **À valider**.
2. Cliquez sur **Détail** pour contrôler les pointages du lot.

![Détail d'un lot](images/validation-technique-detail.png)

3. Fermez, puis cliquez sur **Valider (n)** : n est le nombre de pointages concernés.
4. Confirmez « Valider techniquement ces pointages ? ».

![Confirmation](images/validation-technique-confirmation.png)

Résultat : « Validation technique enregistrée ». Les pointages deviennent éligibles au bordereau (sauf si une autre étape suit).

> La colonne « En attente site » compte les pointages que le chef de service n'a pas encore traités. Ils ne sont pas inclus dans votre validation.

### Comment écarter un seul pointage

1. Dans **Détail**, cliquez sur **Rejeter** sur la ligne concernée (**Voir** affiche son historique).
2. Dans « Rejeter ce pointage ? », saisissez le motif (3 caractères au minimum).
3. Confirmez. « Il retourne au chef d'équipe et recommencera toutes les étapes après correction. »

| Message | Que faire |
| --- | --- |
| « Ces pointages viennent d'être traités par quelqu'un d'autre — rechargez avant de réessayer » | Revenez sur la page par le menu. |
| « Ce pointage est déjà dans un bordereau : rejet impossible » | Voyez avec la finance ([ajustement](#paiements)). |

<a id="autres-validations"></a>

## 9. Autres validations

**À quoi cela sert :** traiter les étapes **ajoutées** au processus par l'administrateur. **Qui la voit :** les rôles désignés pour une de ces étapes. Sans étape ajoutée, la page n'apparaît pas.

Dans les images, une étape d'exemple « Contrôle qualité » a été créée.

![Autres validations](images/autres-validations.png)

Les boutons en haut représentent vos étapes, avec le nombre de pointages en attente. Le tableau donne Semaine, Site, Sous-activité, Personnes, Travaux, (Coût), À valider et Action.

### Comment valider

1. Cliquez sur le nom de l'étape.
2. Cliquez sur **Détail**.
3. Selon le réglage de l'étape :
   - **pointage par pointage** : **Valider** ou **Rejeter** sur chaque ligne ;
   - **par lot** : le bouton **Valider (n)** apparaît ; confirmez « valider ce lot ? ».

![Validation pointage par pointage](images/autres-validations-detail.png)

Résultat : « Validation enregistrée ».

| Message | Que faire |
| --- | --- |
| « Aucune étape ne vous est confiée » | Normal si l'administrateur ne vous a désigné sur aucune étape. |
| « Rien à valider à cette étape » | Tout est traité. |
| « Cette étape n'est pas confiée à votre rôle » | Voyez avec l'administrateur. |
| « Ce pointage n'attend plus cette étape — rechargez avant de réessayer » | Quelqu'un l'a déjà traité. |
| « Le motif du rejet doit contenir au moins 3 caractères » | Complétez le motif. |

<a id="badges"></a>

## 10. Badges NFC

**À quoi cela sert :** associer à chaque travailleur la carte NFC qui sert à pointer sa présence. **Qui la voit :** les personnes autorisées à gérer les badges (Chef de service, Administrateur).

![Liste des badges](images/badges-liste.png)

Colonnes : Matricule, Nom, Équipe, Badge (identifiant ou « Aucun »), Actions. La recherche accepte un nom ou un matricule.

### Comment associer un badge

1. Trouvez le travailleur.
2. Cliquez sur le **+** (**Associer un badge**).
3. Saisissez l'**Identifiant NFC (UID)** de la carte, ou laissez le lecteur NFC le remplir s'il y en a un.
4. **Enregistrer**. Message : « Badge enregistré ».

![Associer un badge](images/badges-associer.png)

La lecture automatique par un lecteur NFC n'a pas pu être essayée pour ce guide.

### Comment modifier ou révoquer un badge

- Le crayon (**Modifier le badge**) remplace l'identifiant.
- L'icône d'arrêt (**Révoquer**) désactive la carte, après confirmation. À faire en cas de perte.

![Confirmation de révocation](images/badges-revoquer.png)

| Message | Que faire |
| --- | --- |
| « Ce MOC possède déjà un badge actif » | Modifiez ou révoquez l'ancien. |
| « Ce tag NFC est déjà enregistré » | La carte appartient à quelqu'un d'autre. |
| « Identifiant NFC invalide » | Vérifiez la saisie. |

<a id="paiements"></a>

## 11. Paiements : générer les bordereaux

**À quoi cela sert :** créer le bordereau d'une semaine à partir des pointages validés, et suivre chaque paiement. **Qui la voit :** les personnes autorisées à consulter les paiements (Administrateur, Opération). Certains boutons n'apparaissent qu'avec le droit correspondant.

![Page Paiements](images/paiements-page.png)

En haut, quatre repères montrent où vous en êtes : **Période**, **Bordereau**, **Export MVola**, **Retour MVola**.

| Élément | Rôle |
| --- | --- |
| Période (ISO semaine) | La semaine à traiter |
| Générer le bordereau du site / Générer pour tous les sites | Crée les bordereaux (selon le sélecteur de site) |
| Export MVola, case « Inclure l'en-tête » | Produit le fichier MVola (bordereau validé par le DG) |
| Régénérer le bordereau | Réémet le fichier MVola |
| Icône Exporter | Liste en Excel |
| Import retour MVola | Rapproche le relevé MVola |
| Supprimer bordereau | Seulement si rien n'est validé, exporté ou payé |

Les cartes indiquent **Lignes**, **Exportables (bio OK)**, **Bloquées bio** et **Masse nette à payer**. Le tableau détaille : MOC, MVola, Description, Brut, ISI, Net à payer, Bio, Statut (En attente, Exporté, Payé, Échec) et Rapprochement MVola. En bas : « Historique des exports MVola ».

### Comment générer un bordereau

1. Choisissez le site (en haut) ou « Tous les sites ».
2. Choisissez la **semaine**.

![Avant la génération](images/paiements-avant-generation.png)

3. Cliquez sur **Générer le bordereau du site** (ou **Générer pour tous les sites**).
4. Message « Bordereau généré ». La liste « Bordereaux de la période » montre le bordereau « À valider (finance) ».

![Bordereau généré](images/paiements-bordereau-genere.png)

Tant que le DG n'a pas validé, générer à nouveau crée une **nouvelle version** qui remplace la précédente. Si des paiements ont été ajustés à la main, la fenêtre « Des paiements ont été corrigés manuellement » vous demande confirmation (**Régénérer quand même**).

### Comment ajuster un montant (prime ou retenue)

Possible avec le droit de correction, **avant** la validation finance.

1. Cliquez sur le crayon (**Ajuster le montant**) de la ligne.
2. Saisissez le **Montant de l'ajustement** en Ariary (négatif pour une retenue).
3. Écrivez le **Motif (10 caractères minimum)**.
4. **Ajuster**. **Retirer cet ajustement** annule.

![Ajuster un paiement](images/paiements-ajustement.png)

La ligne porte ensuite la mention « dont 1 ajustement(s) ».

![Montant ajusté](images/paiements-w49.png)

### Comment signaler un paiement en échec

Après l'export, l'icône **Marquer en échec** d'une ligne demande un motif (10 caractères au minimum). Le paiement pourra être réémis depuis [Export MVola](#export-mvola).

![Marquer un paiement en échec](images/paiements-echec.png)

| Message | Que faire |
| --- | --- |
| « Conflit période » : « Un bordereau existe déjà pour ce site et cette période (validé, exporté ou payé) » | On ne régénère plus ce bordereau. |
| « Bordereau déjà exporté ou payé — suppression impossible » | Aucune suppression possible. |
| « Bordereau validé — renvoyez-le avant de le supprimer » | Utilisez **Renvoyer** sur la page Bordereaux. |
| « Ajustement impossible : le bordereau est déjà validé, exporté ou remplacé » | Faites renvoyer le bordereau avant. |
| « Le montant du paiement doit rester positif après l'ajustement » | Réduisez la retenue. |

<a id="bordereaux"></a>

## 12. Bordereaux : validations finance et DG

**À quoi cela sert :** contrôler et valider les bordereaux, deux fois, par deux personnes. **Qui la voit :** les rôles autorisés à consulter les bordereaux.

![Bordereaux à valider](images/bordereaux-a-valider.png)

**Filtres** : **Période** (Toutes les semaines ou Une semaine), **Site** ; onglets **À valider**, **Validés DG, à exporter**, **Exportés**, **Tous**.

<a id="creer-bordereau"></a>

### Comment créer un bordereau

Le cadre **Semaine à payer** apparaît aux personnes autorisées à créer des bordereaux (Finance, Administrateur).

1. Choisissez le site dans le filtre **Site**. Sans filtre, tous les sites sont traités.
2. Choisissez la **Semaine à payer**.
3. Cliquez sur **Générer le bordereau du site** (ou **Générer pour tous les sites**).
4. Le message « Bordereau généré » confirme la création ; le bordereau apparaît dans l'onglet **À valider**. Le message « Aucun bordereau créé » signifie qu'aucun pointage de cette semaine n'est prêt à être payé.

Avec le rôle Finance, la liste des sites peut rester vide : le bordereau est alors créé pour tous les sites.

**Colonnes** : Site, Période, N°, Version, Statut, Paiements, Montant brut (Ar), **Ouvrir**.

| Statut | Signification |
| --- | --- |
| À valider (finance) | En attente de la finance |
| À valider (DG) | La finance a validé |
| Validé | Les deux validations sont faites, tout est figé |
| Exporté | Le fichier MVola a été produit |
| Remplacé | Une version plus récente existe |

![Tous les bordereaux](images/bordereaux-tous.png)

### Le contenu d'un bordereau

Cliquez sur **Ouvrir**.

![Détail d'un bordereau](images/bordereaux-detail.png)

Vous voyez le **Montant brut**, la retenue **ISI**, le **Net à payer**, les lignes par travailleur, puis les **Versions** avec **Facture** (PDF), **Historique** et **Bordereau (Excel)**.

![Historique d'une facture](images/facture-historique.png)

### Comment valider (finance)

1. Ouvrez le bordereau « À valider (finance) ».
2. Contrôlez les lignes et les totaux.
3. Cliquez sur **Valider (finance)** puis **Valider**.

![Confirmation finance](images/bordereaux-confirmation-finance.png)

Les paiements ne sont plus modifiables ; le bordereau passe au DG.

### Comment valider (DG)

1. Ouvrez le bordereau « À valider (DG) ».

![Liste vue par le DG](images/bordereaux-dg-liste.png)

2. Contrôlez, puis **Valider (DG)** et **Valider**.

![Confirmation DG](images/bordereaux-confirmation-dg.png)

**Attention :** après cette deuxième validation, le bordereau et sa facture ne peuvent plus changer.

![Bordereau validé](images/bordereaux-valide-dg.png)

### Comment renvoyer un bordereau à corriger

1. Dans le bordereau, cliquez sur **Renvoyer**.
2. Écrivez le motif (10 caractères au minimum). Vérifiez que le champ ne contient pas un texte resté d'une saisie précédente.
3. Confirmez.

![Renvoi](images/bordereaux-renvoi.png)

Il revient à « À valider (finance) » avec la mention « Renvoyé par … ».

![Bordereau renvoyé](images/bordereaux-renvoye.png)

| Message | Que faire |
| --- | --- |
| « La deuxième validation doit être faite par une autre personne que la première » | Une autre personne doit valider pour le DG. |
| « Ce bordereau n'est pas dans l'état attendu pour cette action » | Quelqu'un a déjà agi : rouvrez la page. |
| « Ce bordereau vient d'être modifié — rafraîchissez » | Rouvrez-le. |
| « Ce bordereau ne contient aucun paiement » | Vérifiez la génération. |
| « Ce site est hors de votre périmètre » | Votre compte n'a pas accès à ce site. |

<a id="export-mvola"></a>

## 13. Export MVola et retour MVola

**À quoi cela sert :** produire le fichier à déposer chez MVola, puis enregistrer ce qui a réellement été payé. **Qui la voit :** Trésorerie et Administrateur.

![Bordereaux à exporter](images/export-mvola-liste.png)

**Filtres** : **Filtrer par période (semaine)**, **Effacer le filtre** ; **À exporter**, **Exportés**, **Tous**. **Colonnes** : Site, Période, N°, Statut, Paiements, Net à envoyer (Ar), Facture (Ar), Fichiers, bouton d'action.

Seuls les bordereaux validés par la finance **et** le DG sont exportables.

### Comment exporter

1. Dans **À exporter**, cliquez sur **Exporter** sur la ligne du bordereau.
2. Vérifiez le résumé (nombre de paiements, montant net) puis **Exporter**.

![Confirmation d'export](images/export-mvola-confirmation.png)

3. Le fichier Excel se télécharge (colonnes : Numéro téléphone, Description, Montant). Message « Export MVola terminé ».
4. Déposez ce fichier sur le service MVola de votre organisation (hors ALTERRA).

Si le bouton est grisé, la ligne indique le matricule bloquant et la raison : « Biométrie non validée », « Montant nul » ou « Numéro MVola invalide ». L'export porte sur le bordereau entier : corrigez toutes les lignes signalées.

![Bordereaux exportés](images/export-mvola-exportes.png)

Les liens **v1**, **v2**… de la colonne Fichiers permettent de retélécharger un fichier. La numérotation suit la semaine, tous sites confondus.

### Comment réémettre un fichier

1. Dans **Exportés**, cliquez sur **Réémettre**, puis confirmez.

![Réémission](images/export-mvola-reemettre.png)

Le nouveau fichier contient les paiements non encore confirmés (envoyés ou en échec). **Avant de le déposer, assurez-vous que l'ancien n'a pas déjà été exécuté, pour ne pas payer deux fois.**

### Comment importer le retour MVola

1. Récupérez le relevé fourni par MVola (.xls ou .xlsx).
2. Cliquez sur **Import retour MVola**.

![Import du retour MVola](images/import-retour-mvola.png)

3. Déposez le fichier dans la zone.
4. Indiquez les colonnes : cochez « Le fichier contient une ligne d'en-tête » le cas échéant, donnez la « Ligne d'en-tête » (7 par défaut) et remplissez les champs marqués d'une étoile.
5. **Prévisualiser le rapprochement**.
6. Contrôlez les résultats : **Confirmés**, **Écarts montant**, **Orphelins** (dans le relevé mais pas chez nous), **Non confirmés** (chez nous mais pas dans le relevé).
7. **Confirmer et enregistrer** (ou **Retour au mapping**, **Annuler**).

Message « Rapprochement enregistré ». Les étapes 4 à 7 ne sont pas illustrées : aucun fichier n'a été envoyé pour préparer ce guide.

| Message | Que faire |
| --- | --- |
| « Format invalide » | Utilisez un fichier .xls ou .xlsx. |
| « Lecture du fichier impossible » | Vérifiez que le fichier s'ouvre dans un tableur. |
| « Import échoué » | Vérifiez la ligne d'en-tête et les colonnes choisies. |

![Paiements après export](images/paiements-exportes.png)

<a id="factures"></a>

## 14. Factures

**À quoi cela sert :** consulter les factures. **Qui la voit :** les rôles autorisés à consulter les factures.

La page s'intitule « Factures — archives » : elle ne contient que les **anciennes** factures (une par activité et par période), en lecture seule. **Les factures actuelles s'ouvrent depuis chaque bordereau** (bouton **Facture**, section [Bordereaux](#bordereaux)).

![Archives des factures](images/factures.png)

- **Filtrer par période (ISO semaine)** : la page s'ouvre sur la semaine en cours. Cliquez sur **Effacer le filtre** pour tout voir.
- L'icône d'archive **Télécharger toutes les factures de cette période (ZIP)** regroupe les fichiers.
- Colonnes : N°, Activité, Site, Période, Travailleurs, PU (prix unitaire), Montant, Générée le, **Télécharger le PDF**.

<a id="rapports"></a>

## 15. Rapports

**À quoi cela sert :** trois rapports mensuels prêts à l'emploi. **Qui la voit :** les rôles autorisés à l'analyse.

![Rapports](images/rapports.png)

| Rapport | Contenu |
| --- | --- |
| Pointages mensuels | Une ligne par pointage : date, site, matricule, travailleur, activité, quantité, montant, statut |
| Paiements mensuels | Lignes de bordereau de la période, statuts et biométrie |
| Présence par site | Effectif actif, travailleurs présents, taux de présence, montants validé et payé |

### Comment télécharger un rapport

1. Cliquez sur la carte du rapport.
2. Choisissez le **Mois** et le **Site**.
3. Vérifiez l'aperçu.
4. Cliquez sur **CSV**, **Excel** ou **PDF**.

Les statuts apparaissent en anglais : VALIDATED (validé), REJECTED (rejeté), PENDING (en attente). Le rapport « Pointages mensuels » peut contenir des lignes rejetées : filtrez sur la colonne Statut avant d'additionner.

<a id="travailleurs"></a>

## 16. Travailleurs

**À quoi cela sert :** tenir la liste de la main-d'œuvre communautaire (MOC). **Qui la voit :** les personnes autorisées à la modifier.

![Liste des travailleurs](images/travailleurs-liste.png)

Recherche par nom, matricule ou numéro MVola ; filtres par site, équipe, statut et sexe ; icône **Exporter** ; boutons **Import Excel** et **Nouveau MOC**. Sur chaque ligne : la **Photo**, **Modifier** (crayon), **Supprimer** (corbeille).

### Comment ajouter un travailleur

1. **Nouveau MOC**.

![Nouveau travailleur](images/travailleurs-nouveau.png)

2. Le **Matricule** est proposé automatiquement (MOC-site-numéro).
3. Saisissez le numéro **MVola** (10 chiffres, commençant par 034, 036 ou 038), le **Prénom**, le **Nom**, le **N° CIN**.
4. Choisissez le **Site**, la date d'**Embauche**, le **Sexe**, le **Statut** (Actif, Inactif, Suspendu).
5. **Enregistrer**. Message « MOC créé ».

Vérifiez deux fois le numéro MVola : c'est là que l'argent sera envoyé.

### Comment consulter ou modifier une fiche

Cliquez sur la ligne pour voir la fiche et ses derniers pointages, puis **Modifier**.

![Fiche d'un travailleur](images/travailleurs-fiche.png)

![Modification](images/travailleurs-modifier.png)

Pour la photo, cliquez sur le rond de la ligne et choisissez une image (JPEG, PNG ou WebP).

### Comment importer une liste Excel

1. **Import Excel**.

![Import Excel](images/travailleurs-import.png)

2. Déposez un fichier .xlsx.
3. Associez les colonnes du fichier aux champs, puis **Continuer**.
4. Contrôlez l'aperçu : lignes « à créer », « à mettre à jour (MVola déjà en base) » et « erreur(s) ».
5. **Importer les … ligne(s) valide(s)**.

Les écrans qui suivent le choix du fichier ne sont pas illustrés.

### Comment agir sur plusieurs travailleurs

Cochez les cases : **Activer**, **Désactiver**, **Modifier le sexe…**, **Supprimer**. La désactivation groupée demande une confirmation.

![Sélection multiple](images/travailleurs-selection.png)

### Comment supprimer

La suppression est définitive. Pour une personne qui ne travaille plus, préférez le statut **Inactif**.

![Confirmation de suppression](images/travailleurs-supprimer.png)

| Message | Que faire |
| --- | --- |
| « Numéro MVola invalide : 10 chiffres, préfixe 034, 036 ou 038 » | Corrigez le numéro. |
| « Matricule déjà en base » / « Matricule déjà utilisé par un autre travailleur » | Changez le matricule. |
| « Le fichier n'est pas un classeur Excel (.xlsx) valide » | Enregistrez le fichier au format .xlsx. |
| « Colonne obligatoire non mappée: … » | Associez la colonne manquante. |
| « Aucune ligne valide à importer » | Corrigez les erreurs signalées dans le fichier. |

<a id="sites"></a>

## 17. Sites

**À quoi cela sert :** gérer les sites de travail. **Qui la voit :** les personnes autorisées à les modifier.

![Sites](images/sites-liste.png)

Filtres **Tous**, **Actifs**, **Inactifs** ; icône **Exporter** ; **Nouveau site** ; sur chaque ligne **Modifier** et **Désactiver**.

### Comment créer un site

1. **Nouveau site**.

![Nouveau site](images/sites-nouveau.png)

2. **Nom**, **Code** (2 ou 3 lettres majuscules, par exemple MNK) et **Localisation**.
3. Cliquez sur la carte pour placer le site.
4. **Enregistrer**. Message « Site créé ».

Le code ne peut plus être modifié ensuite.

### Comment désactiver ou réactiver

**Désactiver** demande une confirmation. Pour réactiver, cochez la case du site et choisissez **Activer** dans la barre qui apparaît.

| Message | Que faire |
| --- | --- |
| « Un site avec ce code existe déjà » | Choisissez un autre code. |
| « Localisation introuvable » | Placez le point à la main sur la carte. |
| « Géolocalisation indisponible » | Autorisez la localisation ou cliquez sur la carte. |

<a id="zones"></a>

## 18. Zones et parcelles

**À quoi cela sert :** décrire le découpage du terrain : Site, puis Zone, puis Parcelle (ou pépinière). **Qui la voit :** les personnes autorisées à modifier les zones.

![Zones d'un site](images/zones-manankazo.png)

Choisissez le **Site**. En haut à droite : **Importer**, **Export SIG** (télécharge un fichier KML des parcelles), **Exporter** (liste en tableur) et **Nouvelle zone**. Sur une zone : le triangle pour déplier, **+** (**Ajouter une parcelle**), **Modifier la zone**, **Supprimer la zone**.

![Parcelles d'une zone](images/zones-parcelles.png)

### Comment créer une zone

1. **Nouvelle zone**.

![Nouvelle zone](images/zones-nouvelle.png)

2. **Nom de la zone** et **Code (unique par site)**.
3. Dessinez le contour : choisissez l'outil polygone, cliquez sommet par sommet, terminez sur le premier point. Les poignées permettent de retoucher, l'outil d'effacement de recommencer.
4. **Enregistrer**.

### Comment importer des parcelles

1. **Importer**.

![Import de parcelles](images/zones-import.png)

2. Choisissez un fichier **CSV** (colonnes site, zone, code, nom, et « type » facultatif : parcelle ou pépinière), **KML** ou une **archive zip** contenant un shapefile.
3. **Vérifier le fichier** : l'écran annonce ce qui sera créé ou mis à jour et liste les erreurs.
4. **Importer**. Un code de parcelle déjà connu est mis à jour. Avec un CSV, toutes les erreurs doivent être corrigées ; avec un KML ou un zip, les lignes en erreur sont ignorées.

| Message | Que faire |
| --- | --- |
| « Une zone avec ce nom ou ce code existe déjà sur le site » | Changez le nom ou le code. |
| « Une parcelle avec ce nom ou ce code existe déjà dans la zone » | Idem. |
| « Supprimez d'abord les parcelles de la zone » | Videz la zone avant de la supprimer. |
| « Parcelle référencée par des pointages » | Elle a servi : on ne peut pas la supprimer. |
| « Colonnes attendues : site, zone, code, nom (et type facultatif : parcelle ou pépinière) » | Corrigez la première ligne du CSV. |
| « Archive zip attendue » | Compressez ensemble les fichiers .shp, .dbf et .shx. |
| « Site inconnu : … » | Utilisez le code d'un site existant. |

<a id="carte"></a>

## 19. Carte

**À quoi cela sert :** voir les sites, zones et parcelles sur une carte. **Qui la voit :** les rôles autorisés à consulter la carte.

![Carte d'un site](images/carte.png)

1. Cliquez sur un site : la fiche de droite donne l'effectif actif, la présence, les coordonnées, le nombre de zones et de parcelles, avec des raccourcis **Zones et parcelles**, **Travailleurs**, **Pointages**.
2. **Zones** et **Parcelles** affichent ou masquent les contours.
3. Filtrez les parcelles par **code, nom ou zone**, **Surface min / max**, **Type** (parcelles, pépinières).
4. Utilisez **+** et **−** pour zoomer ; l'icône en haut à droite actualise.

Dans votre application, un fond de carte doit apparaître derrière les contours (absent de l'image d'essai).

<a id="activites"></a>

## 20. Activités et tarifs

**À quoi cela sert :** définir les travaux payés et leur prix à l'unité. **Qui la voit :** les personnes autorisées à modifier les activités.

![Catégories d'activités](images/activites-liste.png)

Une **catégorie** (par exemple « Productions de plants ») contient des **sous-activités**. La flèche de gauche déplie la catégorie.

![Sous-activités](images/activites-developpee.png)

Colonnes : Libellé, Libellé court (repris dans le message MVola), Unité, Tarif, Site (« Global » = tous les sites), Depuis.

### Comment créer une catégorie

**Nouvelle catégorie**, saisissez **Code** et **Libellé**, puis **Enregistrer**.

![Nouvelle catégorie](images/activites-nouvelle-categorie.png)

### Comment créer une sous-activité

1. Sur la ligne de la catégorie, **+** (**Nouvelle sous-activité**).
2. **Libellé**, **Libellé court** (1 à 2 mots), **Unité**, **Tarif (Ar)**, **Site** (vide = global).
3. **Enregistrer**.

![Nouvelle sous-activité](images/activites-nouvelle-sous-activite.png)

### Comment changer un tarif

1. Cliquez sur le crayon (**Modifier**) de la sous-activité, changez le tarif, **Enregistrer**.

Le changement crée une **nouvelle version** du tarif : les pointages déjà saisis gardent l'ancien prix.

### Tarif particulier à un site, historique

- **Gérer les tarifs par site** : ajoutez un site, son tarif, puis **Ajouter**.

![Tarifs par site](images/activites-tarifs-site.png)

- **Historique des tarifs** : toutes les versions et leurs dates.

![Historique des tarifs](images/activites-historique.png)

**Attention :** **Désactiver** demande une confirmation, mais l'écran ne propose pas de bouton de réactivation.

| Message | Que faire |
| --- | --- |
| « Le code "…" est déjà utilisé » | Choisissez un autre code. |
| « Version historique — seule la version courante peut être désactivée » | Agissez sur la ligne en cours. |

<a id="unites"></a>

## 21. Unités

**À quoi cela sert :** les unités de mesure (hectare, jour, kilomètre, pièce, pied, trou…). **Qui la voit :** comme les activités.

![Unités](images/unites-liste.png)

Recherche par code ou libellé ; **Toutes**, **Actives**, **Inactives**.

### Comment créer une unité

**Nouvelle unité**, saisissez **Code** (ex. TROU) et **Libellé** (ex. Trou), puis **Enregistrer**.

![Nouvelle unité](images/unites-nouvelle.png)

**Attention :** **Désactiver** demande une confirmation, mais l'écran ne propose pas de réactivation. Un code déjà pris donne « Le code "…" est déjà utilisé ».

<a id="utilisateurs"></a>

## 22. Utilisateurs

**À quoi cela sert :** gérer les comptes de connexion. À ne pas confondre avec les travailleurs : un utilisateur se connecte à l'application. **Qui la voit :** les personnes autorisées à consulter les utilisateurs.

![Utilisateurs](images/utilisateurs-liste.png)

Recherche par nom ou email ; filtres par rôle et par statut (**Tous statuts**, **Actifs**, **Inactifs**) ; colonnes Nom, Email, Rôle, Site, Dernière connexion, Statut ; icône **Exporter**.

### Comment créer un compte

1. **Nouvel utilisateur**.

![Nouvel utilisateur](images/utilisateurs-nouveau.png)

2. **Prénom**, **Nom**, **Email**, **Rôle**, **Site** (indispensable pour un rôle limité à son site).
3. **Mot de passe** : tapez-en un (8 caractères au minimum), cliquez sur **Générer**, ou laissez vide pour qu'il soit créé automatiquement.
4. **Enregistrer**. S'il a été créé automatiquement, la fenêtre « Mot de passe temporaire » l'affiche : copiez-le et remettez-le à la personne, en privé.

![Mot de passe temporaire (masqué sur cette image)](images/utilisateurs-mot-de-passe.png)

### Comment modifier un compte

Cliquez sur la ligne, changez les informations, **Enregistrer**.

![Modifier un utilisateur](images/utilisateurs-modifier.png)

### Comment réinitialiser un mot de passe

1. Cliquez sur l'icône en forme de clé (**Réinitialiser le mot de passe**).
2. Confirmez. L'ancien mot de passe cesse aussitôt de fonctionner.
3. Transmettez le nouveau mot de passe à la personne.

### Comment désactiver un compte

Cliquez sur **Désactiver** (ou cochez plusieurs comptes puis **Désactiver**), puis confirmez. La personne est déconnectée immédiatement.

![Confirmation de désactivation](images/utilisateurs-desactiver.png)

### Comment réactiver un compte

Choisissez le filtre **Inactifs**, puis cliquez sur **Réactiver** sur la ligne du compte.

![Comptes inactifs](images/utilisateurs-inactifs.png)

| Message | Explication |
| --- | --- |
| « Vous ne pouvez pas modifier votre propre rôle » | Un autre administrateur doit le faire. |
| « Cet utilisateur a des droits supérieurs aux vôtres » | Vous ne pouvez pas le modifier. |
| « Ces droits dépassent les vôtres » / « Cette portée dépasse la vôtre » | Choisissez un rôle plus limité. |

<a id="audit"></a>

## 23. Journal d'audit

**À quoi cela sert :** savoir qui a fait quoi et quand. Lecture seule. **Qui la voit :** les personnes autorisées à consulter l'audit.

![Journal d'audit](images/audit-liste.png)

Raccourcis **Toutes**, **Connexions**, **Validations**, **Exports**, **Modifications**, **Tarifs** ; listes **Action** et **Entité** ; dates **Du** et **Au** ; **Réinitialiser** ; icône **Exporter**. Les actions et entités sont notées en anglais : CREATE (création), UPDATE (modification), DELETE (suppression), DEACTIVATE (désactivation), VALIDATE (validation), REJECT (rejet), CORRECT (correction), EXPORT, IMPORT, LOGIN (connexion).

### Comment retrouver une action

1. Choisissez un raccourci et une période.
2. Cliquez sur la ligne (ou l'œil) : vous voyez l'adresse réseau, le navigateur, les valeurs **Avant** et **Après**.

![Détail d'une entrée](images/audit-detail.png)

<a id="roles-et-groupes"></a>

## 24. Rôles et groupes

**À quoi cela sert :** décider qui peut voir et faire quoi. **Qui la voit :** les personnes autorisées à gérer les rôles.

Le principe : des **permissions** (droits élémentaires) sont réunies en **groupes**, les groupes forment des **rôles**, et chaque utilisateur a **un seul rôle**.

> La saisie, les validations, la création des bordereaux et l'export MVola ne se donnent pas par les groupes : ils se règlent sur la page [Processus de validation](#processus).

### Le haut de la page

![Schéma du processus et anomalies](images/roles-liste.png)

Un schéma rappelle qui fait chaque étape (**Masquer le schéma** / **Afficher le schéma**, **Modifier le processus**). Un encadré jaune liste les **anomalies**, par exemple un même rôle pouvant faire deux étapes successives. Ce sont des avertissements à examiner.

### La liste des rôles

![Liste des rôles](images/roles-table.png)

Onglets **Rôles** et **Groupes de permissions**. Affichage **Liste** ou **Matrice**. Colonnes : Rôle, Portée, MFA (double authentification), Accès, Utilisateurs. Le cadenas marque un rôle système, qui ne peut pas être supprimé. Le bouclier orange signale un rôle aux droits sensibles sans double authentification. Le menu « … » d'une ligne permet **Dupliquer**, **Comparer avec…** ou supprimer.

![Matrice des droits](images/roles-matrice.png)

### Comment créer un rôle

1. **Nouveau rôle**.

![Nouveau rôle](images/roles-nouveau.png)

2. **Nom** et **Description**.
3. **Portée des données** : Tous les sites, Son site ou Son équipe.
4. Activez la **Double authentification** si le rôle est sensible.
5. Cochez les **Groupes de permissions** ; la liste « Droits obtenus » résume le résultat.
6. **Créer le rôle**.

### Comment modifier des rôles existants

1. Changez la portée, la double authentification ou les cases de la matrice. Une barre indique le nombre de modifications **non enregistrées**.

![Modifications en attente](images/roles-barre-enregistrer.png)

2. **Enregistrer…** (ou **Annuler**).
3. Relisez le récapitulatif ; cochez la confirmation si un changement est sensible ; **Enregistrer**.

![Récapitulatif avant enregistrement](images/roles-verification.png)

Après l'enregistrement, le message « Modifications enregistrées » propose pendant quelques secondes **Annuler**.

### Les groupes de permissions

![Groupes](images/roles-groupes.png)

**Nouveau groupe** : nom (astuce : « Domaine — détail »), description, cases des permissions, puis **Créer le groupe**.

![Nouveau groupe](images/roles-nouveau-groupe.png)

| Message | Explication |
| --- | --- |
| « Ce nom est déjà utilisé » | Choisissez-en un autre. |
| « Un rôle système ne peut pas être supprimé » / « Un groupe système ne peut pas être supprimé » | Dupliquez-le et adaptez la copie. |
| « Ce rôle est attribué à des utilisateurs » | Changez d'abord le rôle de ces comptes. |
| « Ce rôle est désigné par une étape du processus de validation en service » | Retirez-le d'abord du processus. |
| « Ce groupe est utilisé par des rôles » | Retirez-le des rôles. |
| « Vous ne pouvez pas vous retirer vos propres droits d'administration » | Protection contre le blocage. |
| « Les droits du rôle Administrateur ne peuvent pas être modifiés » | Ce rôle est fixe. |
| « Le rôle « … » a été modifié entre-temps : rechargez la page » | Une autre personne a enregistré avant vous. |

<a id="processus"></a>

## 25. Processus de validation

**À quoi cela sert :** dessiner la chaîne, de la saisie à l'export MVola, et désigner qui fait chaque étape. **Qui la voit :** les personnes autorisées à gérer les rôles. **C'est une page sensible : une erreur peut bloquer les paiements ou donner un droit à la mauvaise personne.**

![Version en service](images/processus-publie.png)

La page montre la version **en service**, en lecture seule. À droite, la liste des **Étapes**.

- Les validations de pointage (leur ordre, leurs conditions) s'appliquent aux pointages saisis **après** la publication ; les anciens gardent leur circuit.
- Les acteurs des étapes fixes (saisie, bordereau, finance, DG, export) changent **dès** la publication.
- La « Validation site » est verrouillée : seuls ses acteurs se choisissent.

### Comment préparer une nouvelle version

1. **Préparer une nouvelle version** : un **brouillon** est créé ; la version en service ne change pas.

![Brouillon](images/processus-brouillon.png)

2. Cliquez sur une étape (dans le schéma ou la liste) pour la régler.
3. **Rôles désignés** : cochez qui peut la faire. La mention « ne voit pas les pointages » signale un rôle qui ne convient pas.

### Comment ajouter une étape de validation

1. **Ajouter une étape** (ou le **+** entre deux étapes du schéma).
2. **Nom de l'étape** : remplacez entièrement le texte proposé.
3. **Validation** : « Pointage par pointage » ou « Par lot (semaine, site, sous-activité) ».
4. Cochez les rôles.

![Réglage d'une étape](images/processus-etape-panneau.png)

**Monter**, **Descendre** et **Retirer** changent sa place. La validation technique retirée peut être remise (**Remettre la validation technique**).

### Comment ajouter une condition

Une condition envoie certains pointages ailleurs, selon le site ou l'activité.

1. Sous « Après cette étape », **Ajouter une condition**.
2. Choisissez « Si le site est », « et l'activité est », « alors aller à » (une étape plus loin, ou « Terminé (éligible au bordereau) »).
3. Réglez aussi « Dans tous les autres cas, aller à ».

![Condition](images/processus-condition.png)

Les conditions sont lues de haut en bas : la première remplie l'emporte.

### Comment publier

1. **Enregistrer** : message « Brouillon enregistré ».

![Brouillon enregistré](images/processus-pret-a-publier.png)

2. Corrigez ce qui figure sous « Publication impossible en l'état », s'il y a lieu.
3. **Publier**, puis confirmez.

![Confirmation de publication](images/processus-publier.png)

Pour renoncer : **Abandonner le brouillon**.

![Abandon du brouillon](images/processus-abandonner.png)

| Message | Que faire |
| --- | --- |
| « Aucun compte actif ne peut faire l'étape « … » » | Désignez un rôle qui a au moins un compte actif. |
| « Le rôle « … » (étape « … ») n'a pas le droit de voir les pointages. » | Décochez-le, ou donnez-lui ce droit. |
| « Le rôle « … » (…) n'a pas le droit de voir les bordereaux. » | Idem pour les bordereaux. |
| « Vous ne pouvez pas désigner un acteur pour une action que vous n'avez pas le droit de faire » | Demandez à un administrateur. |
| « Le brouillon a changé entre-temps : rechargez la page » | Quelqu'un d'autre modifie le brouillon. |
| « La validation site ne peut pas être retirée » | Cette étape est obligatoire. |

<a id="parametres"></a>

## 26. Paramètres

**À quoi cela sert :** réglages généraux de l'application. **Qui la voit :** les personnes autorisées à les modifier. Quatre onglets : **Général**, **Écran de connexion**, **Carte**, **Base de données**.

### Général

![Paramètres généraux](images/parametres-general.png)

- **Nom de l'application** (60 caractères au plus) puis **Enregistrer**.
- **Changer l'icône** : PNG, JPG, SVG ou WebP, 2 Mo au plus.
- **Contrôle biométrique à la validation** : si l'interrupteur est activé, un pointage ne peut être validé sans contrôle biométrique réussi.
- **Retenue ISI et décimales** : **Taux (%)** et **Décimales des montants**, puis **Enregistrer**. Le réglage s'applique aux bordereaux générés ensuite ; un bordereau existant garde le sien, sauf s'il est régénéré avant la validation du DG. Faites valider la règle par la finance avant tout paiement réel.

### Écran de connexion

![Écran de connexion](images/parametres-connexion.png)

**Changer** remplace le fond et les deux décors (PNG, JPG ou WebP, 5 Mo au plus).

### Carte

![Réglages de la carte](images/parametres-carte.png)

- **Nouvelle clé MapTiler** : service de fond de carte. La clé n'est plus jamais réaffichée. Sans clé, le fond OpenStreetMap est utilisé.
- **Flux de tuiles du client** ou **Image de référence** (avec les bords Sud, Ouest, Nord, Est), puis **Enregistrer le fond**.

### Base de données

![Sauvegarde et restauration](images/parametres-base.png)

**Télécharger une sauvegarde** : copie complète des données. Conservez ce fichier en lieu sûr, il contient des informations personnelles et financières.

**Restauration — action dangereuse.** Restaurer **remplace toutes les données actuelles** par celles du fichier : tout ce qui a été saisi depuis la sauvegarde est perdu.

1. Téléchargez d'abord une sauvegarde de l'état actuel.
2. Prévenez les utilisateurs.
3. **Choisir un fichier .dump**.
4. Tapez **RESTAURER** en majuscules, puis **Restaurer maintenant**.
5. Après « Base restaurée », rechargez la page.

Les étapes 3 à 5 ne sont pas illustrées.

| Message | Que faire |
| --- | --- |
| « Icône trop volumineuse (2 Mo maximum) » / « Fichier trop volumineux (5 Mo maximum) » | Réduisez l'image. |
| « Fichier invalide : sauvegarde .dump ALTERRA attendue » | Choisissez le bon fichier. |
| « La restauration a échoué — la base n'a pas été modifiée (transaction annulée) » | Rien n'a changé ; prévenez le responsable technique. |

<a id="faq"></a>

## 27. Questions fréquentes et dépannage

**Je ne vois pas une page décrite dans ce guide.**
Elle dépend de votre rôle. Demandez à l'administrateur.

**La liste est vide ou incomplète.**
Vérifiez le sélecteur de site en haut, les filtres (statut, semaine, dates) et cliquez sur **Réinitialiser** ou **Effacer le filtre**. Sur « Factures », la semaine en cours est filtrée par défaut.

**Je suis renvoyé à l'écran de connexion.**
La session a expiré ou la page a été rechargée. Reconnectez-vous.

**Mon mot de passe est juste mais refusé.**
Après 10 essais ratés, le compte est bloqué 15 minutes.

**Un pointage n'apparaît pas dans le bordereau.**
Vérifiez dans l'ordre : validé au niveau du site ; validé techniquement ; étapes ajoutées franchies ; bonne semaine et bon site. Si le bordereau existait déjà et n'est pas encore validé par le DG, régénérez-le.

**Je ne trouve pas le bouton pour créer un bordereau.**
Il est sur la page **Bordereaux**, dans le cadre **Semaine à payer** (voir [Comment créer un bordereau](#creer-bordereau)), et sur la page **Paiements**. S'il n'apparaît pas, votre rôle n'est pas autorisé à créer des bordereaux : voyez avec l'administrateur.

**Le bouton Exporter (MVola) est grisé.**
Le bordereau n'est pas validé par le DG, ou une ligne est bloquée (biométrie, montant nul, numéro MVola). La raison est écrite sur la ligne.

**Un travailleur a un mauvais numéro MVola.**
Corrigez sa fiche. Tant que le DG n'a pas validé le bordereau, faites-le renvoyer s'il a passé la finance, puis régénérer. Après la validation DG, prévenez la finance et l'administrateur avant tout envoi.

**J'ai validé par erreur.**
Un pointage validé au niveau du site ne peut plus être corrigé. Le responsable technique peut encore le rejeter tant qu'il n'est pas dans un bordereau. Un bordereau validé par la finance peut être renvoyé par le bouton **Renvoyer** ; après la validation DG, il est figé.

**Un message s'affiche en anglais.**
Quelques messages ne sont pas traduits. Notez-le exactement et transmettez-le à l'administrateur.

**Que dire à l'assistance ?**
La page, ce que vous faisiez, le message exact, l'heure, et une capture d'écran. Ne communiquez jamais votre mot de passe ni votre code à 6 chiffres.

<a id="glossaire"></a>

## 28. Glossaire

| Terme | Définition |
| --- | --- |
| Activité / sous-activité | Une catégorie de travaux et les tâches précises qu'elle contient, avec leur tarif |
| Ajustement | Montant ajouté ou retiré à un paiement, avec un motif |
| Ar | Ariary |
| Audit | Journal des actions effectuées |
| Badge NFC | Carte sans contact remise au travailleur pour pointer sa présence |
| Biométrie (« Bio ») | Contrôle de l'identité du travailleur par une caractéristique physique |
| Bordereau | Liste des paiements d'un site pour une semaine, soumise à validation |
| Brouillon | Version d'un processus en préparation, sans effet tant qu'elle n'est pas publiée |
| CDS | Chef de service (appelé aussi chef de site) |
| CIN | Carte d'identité nationale |
| Double authentification (MFA) | Code à 6 chiffres demandé en plus du mot de passe |
| ISI | Retenue (taxe) appliquée aux travailleurs informels et déduite du montant payé ; son taux se règle dans les Paramètres |
| KML, shapefile, SIG | Formats et outils de cartographie |
| Lot | Pointages d'une même semaine, d'un même site et d'une même sous-activité |
| MOC | Main-d'œuvre communautaire : les travailleurs |
| Montant brut / net | Avant / après retenue ISI |
| MVola | Service de paiement par téléphone mobile |
| Parcelle / pépinière | Subdivision d'une zone / lieu de production des plants |
| Pointage | Enregistrement d'un travail : qui, quoi, combien, quand, où |
| Portée | Étendue des données visibles : tous les sites, son site, son équipe |
| Rapprochement | Comparaison entre les paiements envoyés et le relevé MVola |
| Rôle | Ensemble des droits d'un utilisateur |
| Semaine ISO (S49, etc.) | Numéro de la semaine dans l'année, du lundi au dimanche |
| Tarif snapshot | Tarif mémorisé au moment de la saisie |
| Unité | Mesure du travail : hectare, pièce, trou, jour… |
