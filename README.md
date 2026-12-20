![Site en maintenance](./assets/maintenance.svg)

![Readme non à jour](./assets/readme-non-a-jour.svg)


# Brain Not Found

Site web de la communauté **Brain Not Found** : un accueil à modules, dont le premier est le **règlement de la communauté**, consultable, commentable et administrable en ligne.

**Site en ligne :** https://real-astrg.github.io/reglement-communaute/

> **Version actuelle : 2.0** · Les prochaines évolutions sont décrites dans la [feuille de route](#feuille-de-route).

---

## Présentation

Le site est volontairement simple : des pages statiques, un thème bleu marine et blanc, et aucun outil de compilation. Il fonctionne **entièrement avec des offres gratuites** (GitHub Pages et Supabase).

Le règlement est publié sous forme d'articles numérotés (de 0 à 15). Tout le monde peut le lire. Les membres peuvent le commenter et voter aux sondages. Les administrateurs gèrent le contenu et la communauté depuis un panel dédié.

## Fonctionnalités de la version 2.0

**Accueil**
- Page d'accueil avec des cartes qui ouvrent chaque module. Le module « Règlement » est disponible.
- En-tête commun à toutes les pages, avec la connexion et le logo animé : le nom s'écrit lettre par lettre, puis le curseur clignote.

**Pour tous les visiteurs**
- Lecture du règlement, article par article, avec un sommaire cliquable.
- Lecture des commentaires et des résultats des sondages.

**Pour les membres**
- **Première connexion** : pseudonyme, code commun de la communauté, puis création d'un **mot de passe personnel**.
- **Connexions suivantes** : pseudonyme et mot de passe, sans le code, depuis n'importe quel appareil.
- **Pseudonymes uniques**, sans distinction de majuscules.
- Publication de commentaires et de réponses.
- Participation aux sondages (un vote par sondage).

**Pour les administrateurs**
- Connexion par e-mail et mot de passe, via un lien discret en bas de page.
- Modification du titre et du texte des articles.
- Suppression de commentaires.
- Création, clôture et réouverture de sondages.
- **Panel d'administration**, avec trois onglets :
  - **Statistiques** : profils inscrits, profils vérifiés, administrateurs, commentaires (dont ceux des 7 derniers jours), sondages ouverts et clos, votes, et nombre de commentaires par article.
  - **Membres** : recherche par pseudonyme, renommage, badge « vérifié », passage de membre à administrateur (et inversement), suppression d'un membre avec confirmation, et nettoyage des sessions anonymes vides. Chaque membre dispose d'un **journal de mutes** : une trace datée avec un motif court.
  - **Notes** : un bloc-notes **partagé** entre administrateurs ou **personnel**, avec liens cliquables et bouton « Copier ».
- Plusieurs administrateurs sont possibles. Le dernier administrateur ne peut être ni supprimé ni rétrogradé.

## Les trois profils

| | Visiteur | Membre | Administrateur |
|---|:---:|:---:|:---:|
| Lire le règlement, les commentaires et les sondages | oui | oui | oui |
| Commenter et répondre | non | oui | oui |
| Voter | non | oui | oui |
| Modifier les articles | non | non | oui |
| Supprimer des commentaires | non | non | oui |
| Créer, clôturer et rouvrir des sondages | non | non | oui |
| Voir les statistiques et la liste des profils | non | non | oui |
| Gérer les membres (renommer, badge, rôle, suppression) | non | non | oui |
| Utiliser le bloc-notes et le journal de mutes | non | non | oui |

Ces droits sont **imposés par le serveur** (règles de sécurité Supabase), et pas seulement par l'affichage du site.

## Technologies

- **Interface** : HTML, CSS et JavaScript sans framework.
- **Hébergement** : GitHub Pages (branche `main`, racine du dépôt).
- **Base de données et authentification** : [Supabase](https://supabase.com) (offre gratuite).
- **Fonction serveur** : une fonction Edge Supabase, `join-community`, qui vérifie le code commun, enregistre les profils et gère les mots de passe des membres.
- **Fonctions SQL** : des fonctions réservées aux administrateurs, pour supprimer un membre et nettoyer les sessions vides.

## Structure du dépôt

```
index.html        Page d'accueil à modules
reglement.html    Module Règlement : articles, commentaires, sondages
admin.html        Panel d'administration
common.js         Code partagé : en-tête, connexion, session
reglement.js      Code propre au règlement
admin.js          Code propre au panel d'administration
gate.js           Bascule du mode maintenance
maintenance.html  Page affichée pendant une maintenance
404.html          Page affichée pour une adresse inexistante
style.css         Mise en forme (thème bleu marine et blanc)
supabase/         Éléments liés au serveur
assets/           Images du dépôt, comme le bandeau du README
README.md         Cette page
LICENSE           Licence MIT
```

## Sécurité

- Le navigateur n'utilise que la **clé publique** (« publishable ») de Supabase, conçue pour être visible.
- La **clé de service** et le **code commun** ne se trouvent que dans les secrets de la fonction Edge. Ils ne sont **jamais** dans ce dépôt.
- Le **rôle** (membre ou administrateur) est décidé côté serveur. Un nouvel arrivant est toujours membre. Seul un administrateur peut changer le rôle d'un compte.
- Les actions sensibles du panel (suppression d'un membre, nettoyage des sessions) passent par des fonctions SQL qui vérifient côté serveur que la personne est administrateur.
- Les **mots de passe** sont gérés et chiffrés par Supabase. Le site ne les stocke nulle part. Chaque membre est rattaché à une adresse technique interne, qui n'est pas une vraie adresse e-mail et ne reçoit aucun courrier.
- La sécurité au niveau des lignes (RLS) est activée sur les tables du projet : `profiles`, `articles`, `comments`, `polls`, `poll_responses`, `admin_notes` et `member_mutes`. Les deux dernières sont réservées aux administrateurs.
- Les textes affichés sont systématiquement protégés contre l'injection de code.

> Ne publiez jamais de clé secrète, de mot de passe ou de code commun dans ce dépôt.

## Passer un compte en administrateur

Depuis la version 2.0, un administrateur peut promouvoir un membre depuis l'onglet « Membres » du panel. Le tout premier compte administrateur, lui, se crée dans Supabase :

1. Créez l'utilisateur dans **Authentication > Users** (e-mail et mot de passe, avec « Auto Confirm User »).
2. Dans **SQL Editor**, exécutez, en remplaçant l'adresse e-mail :

```sql
insert into public.profiles (id, nickname, role)
select id, 'Admin', 'admin'
from auth.users
where email = 'VOTRE_EMAIL_ICI'
on conflict (id) do update set role = 'admin';
```

## Limites connues de la version 2.0

Ces points sont identifiés, et plusieurs sont prévus dans la feuille de route :

- Un mot de passe oublié ne se récupère pas automatiquement : un administrateur doit intervenir.
- Le journal de mutes est une simple trace : il n'empêche pas un membre d'écrire.
- Le nom affiché sur un commentaire n'est pas vérifié par le serveur.
- Les résultats des sondages sont lisibles par tous côté serveur, même si l'interface les masque avant le vote.
- Le projet gratuit Supabase peut être mis en pause après une période d'inactivité.
- Après une mise à jour, un navigateur peut garder quelques minutes une ancienne copie du site : rechargez avec **Ctrl+F5**.

## Feuille de route

### Version 2.0 : actuelle
- Logo animé et identité Brain Not Found.
- Panel d'administration : statistiques, gestion des membres, plusieurs administrateurs.
- Bloc-notes partagé et personnel, journal de mutes.

### Prochaines versions : en préparation
1. **Pages de profil publiques**, avec la mention « vérifié ».
2. **Liens d'invitation personnels** : un lien à usage unique, envoyé en privé à chaque membre, pour créer son compte et réinitialiser son mot de passe.
3. **Prévisualisation du règlement complet** et **export PDF** : couverture, sommaire, articles et date.
4. **Refonte des sondages**.

### Idées à étudier
- Bouton vers le groupe WhatsApp de la communauté.
- Profil membre avec adresse e-mail facultative.

L'ordre et le contenu peuvent évoluer.

## Contraintes du projet

- 100 % gratuit : aucun service payant ni abonnement.
- Compatible avec l'hébergement GitHub Pages.
- Simplicité d'abord : pas de complexité inutile.

## Versions

Les versions publiées sont listées dans l'onglet **Releases** du dépôt.

| Version | Date | Contenu |
|---|---|---|
| 2.0.0 | décembre 2026 | Logo animé, panel d'administration (statistiques, gestion des membres, plusieurs administrateurs), bloc-notes, journal de mutes |
| 1.2.0 | novembre 2026 | Accueil à modules, mot de passe personnel, pseudonymes uniques, liste des profils |
| 1.1.0 | novembre 2026 | Mot de passe personnel pour les membres, liste des membres pour l'admin |
| 1.0.0 | novembre 2026 | Première version publiée |

## Licence

Ce projet est publié sous licence [MIT](LICENSE).
