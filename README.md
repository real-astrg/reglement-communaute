# Brain Not Found

Site web de la communauté **Brain Not Found** : un accueil à modules, dont le premier est le **règlement de la communauté**, consultable, commentable et administrable en ligne.

**Site en ligne :** https://real-astrg.github.io/reglement-communaute/

> **Version actuelle : 2.3** · Les prochaines évolutions sont décrites dans la [feuille de route](#feuille-de-route).

---

## Présentation

Le site est volontairement simple : des pages statiques, un thème bleu marine et blanc, et aucun outil de compilation. Il fonctionne **entièrement avec des offres gratuites** (GitHub Pages et Supabase).

Le règlement est publié sous forme d'articles numérotés (de 0 à 15). Tout le monde peut le lire. Les membres peuvent le commenter et voter aux sondages. Les administrateurs gèrent le contenu et la communauté depuis un panel dédié.

## Fonctionnalités

**Accueil**
- Page d'accueil avec des cartes qui ouvrent chaque module. Le module « Règlement » est disponible.
- En-tête commun à toutes les pages, avec la connexion et le logo animé : le nom s'écrit lettre par lettre, puis le curseur clignote.

**Pour tous les visiteurs**
- Lecture du règlement, article par article, avec un sommaire cliquable.
- Lecture des commentaires.
- Consultation des sondages publiés (les résultats s'affichent selon le réglage de chaque sondage).
- **Aperçu du règlement complet**, à imprimer ou à enregistrer en PDF.
- **Pages de profil** : pseudonyme, date d'arrivée et mention « vérifié », en cliquant sur le nom d'un auteur de commentaire.

**Pour les membres**
- **Invitation personnelle** : un lien à usage unique pour créer son compte, avec le pseudonyme choisi par un administrateur et la mention « vérifié ».
- **Demande de compte** : pseudonyme, mot de passe personnel et un mot pour se présenter. Le compte fonctionne après acceptation par un administrateur.
- **Connexions suivantes** : pseudonyme et mot de passe, depuis n'importe quel appareil.
- **Pseudonymes uniques**, sans distinction de majuscules.
- Publication de commentaires et de réponses.
- Participation aux sondages (un vote par sondage, sans possibilité de le changer).

**Pour les administrateurs**
- Connexion par e-mail et mot de passe, via un lien discret en bas de page.
- Modification du titre et du texte des articles.
- Suppression de commentaires.
- Clôture et réouverture de sondages.
- **Panel d'administration**, avec six onglets :
  - **Statistiques** : profils inscrits, profils vérifiés, administrateurs, commentaires (dont ceux des 7 derniers jours), sondages ouverts et clos, votes, et nombre de commentaires par article.
  - **Membres** : recherche par pseudonyme, renommage, badge « vérifié », passage de membre à administrateur (et inversement), suppression d'un membre avec confirmation, et nettoyage des sessions anonymes vides. Chaque membre dispose d'un **journal de mutes** : une trace datée avec un motif court.
  - **Notes** : un bloc-notes **partagé** entre administrateurs ou **personnel**, avec liens cliquables et bouton « Copier ».
  - **Demandes** : accepter ou refuser les demandes de compte.
  - **Invitations** : création, suivi et annulation de liens personnels (valables 7 jours). Depuis l'onglet « Membres », un **lien de réinitialisation** permet de redonner un mot de passe sans perdre le compte.
  - **Sondages** : description, brouillon, date de fin, choix du moment où les résultats s'affichent, modification, duplication et suppression. Les votes restent anonymes dans l'interface.
- Plusieurs administrateurs sont possibles. Le dernier administrateur ne peut être ni supprimé ni rétrogradé.

## Les trois profils

| | Visiteur | Membre | Administrateur |
|---|:---:|:---:|:---:|
| Lire le règlement, les commentaires et les sondages publiés | oui | oui | oui |
| Voir un profil et enregistrer le règlement en PDF | oui | oui | oui |
| Commenter et répondre | non | oui | oui |
| Voter | non | oui | oui |
| Modifier les articles | non | non | oui |
| Supprimer des commentaires | non | non | oui |
| Gérer les sondages (brouillons compris) | non | non | oui |
| Créer des invitations et des liens de réinitialisation | non | non | oui |
| Voir les statistiques et la liste des profils | non | non | oui |
| Gérer les membres (renommer, badge, rôle, suppression) | non | non | oui |
| Utiliser le bloc-notes et le journal de mutes | non | non | oui |

Ces droits sont **imposés par le serveur** (règles de sécurité Supabase), et pas seulement par l'affichage du site.

## Technologies

- **Interface** : HTML, CSS et JavaScript sans framework.
- **Hébergement** : GitHub Pages (branche `main`, racine du dépôt).
- **Base de données et authentification** : [Supabase](https://supabase.com) (offre gratuite).
- **Fonction serveur** : une fonction Edge Supabase, `join-community`, qui reçoit les demandes de compte, vérifie les liens d'invitation, enregistre les profils et gère les mots de passe des membres.
- **Fonctions SQL** : pour voter, afficher les résultats et les profils, gérer les invitations et les actions réservées aux administrateurs.

## Structure du dépôt

```
index.html        Page d'accueil à modules
reglement.html    Module Règlement : articles, commentaires, sondages
apercu.html       Règlement complet, à imprimer ou enregistrer en PDF
profil.html       Page de profil
invitation.html   Création de compte ou nouveau mot de passe par lien
admin.html        Panel d'administration
common.js         Code partagé : en-tête, connexion, session
reglement.js      Code propre au règlement
admin.js          Code propre au panel d'administration
apercu.js         Code propre à l'aperçu
profil.js         Code propre au profil
invitation.js     Code propre à l'invitation
gate.js           Bascule du mode maintenance
maintenance.html  Page affichée pendant une maintenance
404.html          Page affichée pour une adresse inexistante
style.css         Mise en forme (thème bleu marine et blanc)
supabase/         Structure de la base (schema.sql) et fonction serveur
assets/           Images du dépôt, comme le bandeau du README
README.md         Cette page
LICENSE           Licence MIT
```

## Sécurité

- Le navigateur n'utilise que la **clé publique** (« publishable ») de Supabase, conçue pour être visible.
- La **clé de service** ne se trouve que dans les secrets de la fonction Edge. Elle n'est **jamais** dans ce dépôt.
- Le **rôle** (membre ou administrateur) est décidé côté serveur. Un nouvel arrivant est toujours membre. Seul un administrateur peut changer le rôle d'un compte.
- Les actions sensibles du panel (suppression d'un membre, nettoyage des sessions, invitations) passent par des fonctions SQL qui vérifient côté serveur que la personne est administrateur.
- Les **mots de passe** sont gérés et chiffrés par Supabase. Le site ne les stocke nulle part. Chaque membre est rattaché à une adresse technique interne, qui n'est pas une vraie adresse e-mail et ne reçoit aucun courrier.
- La sécurité au niveau des lignes (RLS) est activée sur les tables du projet : `profiles`, `articles`, `comments`, `polls`, `poll_responses`, `admin_notes`, `member_mutes`, `invitations` et `account_requests`. Les notes et le journal de mutes sont réservés aux administrateurs.
- Les votes individuels et les invitations ne sont pas lisibles directement depuis le navigateur.
- D'un lien d'invitation, la base ne conserve qu'une empreinte, jamais le lien lui-même.
- Les textes affichés sont systématiquement protégés contre l'injection de code.

> Ne publiez jamais de clé secrète, ou de mot de passe dans ce dépôt.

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

## Limites connues

Ces points sont identifiés, et plusieurs sont prévus dans la feuille de route :

- Un mot de passe oublié ne se récupère pas automatiquement : un administrateur doit envoyer un lien de réinitialisation.
- Le journal de mutes est une simple trace : il n'empêche pas un membre d'écrire.
- Le nom affiché sur un commentaire n'est pas vérifié par le serveur.
- Le projet gratuit Supabase peut être mis en pause après une période d'inactivité.
- Après une mise à jour, un navigateur peut garder quelques minutes une ancienne copie du site : rechargez avec **Ctrl+F5**.

## Feuille de route

### Version 2.3 : actuelle
- Demandes de compte, acceptées par un administrateur.
- Fin du code commun.

### Version 2.2
- Aperçu du règlement et export PDF réparés.
- Structure de la base et fonction serveur à jour dans `supabase/`.

### Version 2.1
- Pages de profil.
- Liens d'invitation personnels.
- Aperçu du règlement complet et export PDF.
- Refonte des sondages.

### Ensuite
- À définir.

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
| 2.3.0 | décembre 2026 | Demandes de compte, fin du code commun |
| 2.2.0 | décembre 2026 | Aperçu et PDF réparés, dossier `supabase/` et README à jour |
| 2.1.0 | décembre 2026 | Profils, invitations, aperçu et PDF, nouveaux sondages |
| 2.0.0 | décembre 2026 | Logo animé, panel d'administration (statistiques, gestion des membres, plusieurs administrateurs), bloc-notes, journal de mutes |
| 1.2.0 | novembre 2026 | Accueil à modules, mot de passe personnel, pseudonymes uniques, liste des profils |
| 1.1.0 | novembre 2026 | Mot de passe personnel pour les membres, liste des membres pour l'admin |
| 1.0.0 | novembre 2026 | Première version publiée |

## Licence

Ce projet est publié sous licence [MIT](LICENSE).
