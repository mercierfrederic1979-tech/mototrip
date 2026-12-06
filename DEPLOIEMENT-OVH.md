# 🚀 Déploiement sur un hébergement OVH mutualisé

Guide pas-à-pas (~20 minutes). Prérequis : une offre **Perso/Pro** OVH avec PHP ≥ 8.0
(l'application utilise `curl`, `PDO MySQL`, `password_hash` — disponibles par défaut) et un domaine.

---

## 1. Créer la base de données MySQL

1. Espace client OVH → **Hébergements** → ton hébergement → onglet **Bases de données** → *Créer une base*.
2. Choisis MySQL (la plus petite taille suffit largement), note le **mot de passe** choisi.
3. Attends la création (~10 min). Le nom ressemble à `tonprojet` et l'hôte à `tonprojet.mysql.db`.

## 2. Importer le schéma

Via phpMyAdmin (accessible depuis l'espace client, bouton à droite de la BDD) :

1. Connecte-toi avec l'utilisateur/mot de passe de la base.
2. Onglet **Importer** → sélectionne `sql/schema.sql` → *Exécuter*.

Les tables `trips` et `annotations` sont créées.

## 3. Préparer la configuration

```bash
cp api/config.sample.php api/config.php
```

Puis édite `api/config.php` :

- **`APP_PASSWORD_HASH`** : remplace par le hash de TON mot de passe.
  Si tu as PHP en local : `php -r "echo password_hash('TonMotDePasse', PASSWORD_DEFAULT);"`
  Sinon, utilise https://bcrypt.online (bcrypt $2y$) et colle le résultat.
- **`APP_SESSION_SECRET`** : une chaîne aléatoire quelconque.
- **`DB_HOST` / `DB_NAME` / `DB_USER` / `DB_PASS`** : les identifiants de l'étape 1.
- **`ORS_API_KEY`** *(fortement recommandé)* : crée un compte gratuit sur
  https://openrouteservice.org/dev/#/signup puis génère une clé « standard ».
  Sans clé : itinéraires via OSRM public, mais le mode « sans péage » est approximatif.
- **`APP_DEBUG`** : laisse `false` en production.

## 4. Envoyer les fichiers sur OVH

Via **FileZilla** (ou le FTP d'OVH) :

1. Récupère tes identifiants FTP : Espace client → Hébergement → **FTP-SSH**.
2. Connecte-toi à `ftp.tondomaine.fr`.
3. Envoie **tout le contenu du projet** dans le dossier `www/` (ou supprime le `index.html` de test OVH).

L'arborescence finale :

```
www/
├── index.html
├── .htaccess
├── manifest.webmanifest
├── service-worker.js
├── api/… (avec ton config.php)
├── assets/…
└── sql/schema.sql   (présent mais bloqué par le .htaccess)
```

## 5. Activer le HTTPS (obligatoire pour la PWA)

Espace client → Hébergement → **Certificats SSL** → active le **certificat gratuit Let's Encrypt**
pour ton domaine (quelques minutes). Le `.htaccess` fourni redirige automatiquement vers HTTPS.

## 6. Tester

1. Ouvre `https://tondomaine.fr/` → l'écran « Garage » demande le mot de passe.
2. Pose un départ et une arrivée sur la carte → **Calculer l'itinéraire**.
3. Vérifie : distance, durée, virages/km, coût carburant, stations ⛽, clubs 🏍️, météo.
4. Enregistre le trajet → retrouve-le dans l'onglet **Trajets** avec les annotations.

## 7. Installer sur le téléphone

Ouvre le site dans Chrome (Android) ou Safari (iPhone) → menu →
**« Ajouter à l'écran d'accueil »**. L'application se lance alors en plein écran, comme une app native.

---

## Dépannage

| Problème | Piste |
|---|---|
| « Base de données inaccessible » | Vérifie `DB_HOST` (doit finir par `.mysql.db`), `DB_USER`, `DB_PASS` |
| Écran blanc / erreur 500 | Passe `APP_DEBUG` à `true` le temps du diagnostic, puis repasse à `false` |
| Itinéraire échoue | Les serveurs publics OSRM/Overpass peuvent être saturés : réessaie, ou configure `ORS_API_KEY` |
| « Sans péage » ignoré | Normal sans clé ORS — ajoute la clé (étape 3) |
| Prix carburant indisponibles | Flux data.economie.gouv.fr momentanément down ; saisis un prix manuel dans Réglages |
| Météo absente | Vérifie que le trajet a bien un départ et une arrivée |

## Sécurité

- Ne **versionne jamais** `api/config.php` (déjà dans `.gitignore`).
- Change le mot de passe par défaut (`biker` dans le sample) **avant** la mise en ligne.
- OVH force PHP en version récente par défaut ; vérifie dans **Hébergement → Configuration PHP** (≥ 8.0).
