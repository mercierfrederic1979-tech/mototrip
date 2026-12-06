# 🏍️ MotoTrip — Planificateur Biker

Application mobile privée (PWA) au design « biker » pour préparer tes balades sur les routes de France :
routes sinueuses, coût de revient du trajet, stations-service, clubs de motards, météo, historique
et annotations de tes arrêts.

## Fonctionnalités

| Fonction | Détail |
|---|---|
| 🗺️ Création de parcours | Touche la carte pour poser Départ → Arrivée → étapes, ou cherche une ville/route |
| 🏍️ Routes sinueuses | Coefficient de sinuosité (° de virage/km) ; le mode « Sinueux » explore des variantes de tracé et retient la plus courbe |
| ⚡ / 📏 Modes | Le plus rapide, le plus court, le plus sinueux |
| 🚫 Options | Sans péage, sans ferry (fiable avec une clé OpenRouteService gratuite) |
| ⛽ Stations-service | Stations OSM le long du trajet (rayon réglable) |
| 💶 Coût de revient | Distance × consommation × prix du litre — prix officiels français (flux ministère) récupérés automatiquement autour du départ |
| 🏍️ Clubs de motards | Clubs et lieux moto OSM à moins de 15 km du tracé |
| 🌤️ Météo | Départ / milieu / arrivée du jour (Open-Meteo, gratuit) |
| 📚 Historique | Tous les trajets enregistrés en base MySQL |
| ✍️ Annotations | Notes + note ⭐ sur chaque arrêt (club, station, étape…) |
| 🔒 Accès privé | Écran de connexion par mot de passe, session côté serveur |
| 📱 PWA | Installable sur l'écran d'accueil, tuiles de carte mises en cache |

## Architecture

```
├── index.html              Interface (vue carte, historique, réglages)
├── manifest.webmanifest    Manifeste PWA
├── service-worker.js       Cache hors-ligne
├── .htaccess               HTTPS + protections
├── assets/
│   ├── css/style.css       Design biker (cuir, chrome, flammes)
│   ├── js/api.js           Helpers réseau + réglages
│   ├── js/app.js           Carte, itinéraire, POI, météo, coût
│   ├── js/history.js       Historique + annotations
│   ├── icons/              Icônes PWA
│   └── vendor/leaflet/     Leaflet (local)
├── api/                    Backend PHP (à déployer sur OVH)
│   ├── login/logout/session.php   Auth privée
│   ├── route.php           Itinéraires (ORS ou OSRM) + score de sinuosité
│   ├── pois.php            Stations / clubs / parkings via Overpass (OSM)
│   ├── weather.php         Météo Open-Meteo
│   ├── fuel-prices.php     Prix carburants (data.economie.gouv.fr)
│   ├── trips.php           CRUD trajets
│   ├── annotations.php     CRUD annotations
│   ├── db.php / helpers.php
│   └── config.sample.php   ⚠️ à copier en config.php (non versionné)
├── sql/schema.sql          Tables MySQL `trips` et `annotations`
└── tools/make_icons.py     Régénérer les icônes
```

## Services externes utilisés (tous gratuits)

- **OpenStreetMap / CARTO** — fonds de carte
- **Nominatim** — recherche d'adresses
- **OSRM** (démo publique) — itinéraires sans clé
- **OpenRouteService** *(recommandé, clé gratuite)* — « le plus court », « sans péage » fiable
- **Overpass API** — stations, clubs, parkings moto
- **Open-Meteo** — météo
- **data.economie.gouv.fr** — prix des carburants officiels

## Démarrage rapide

1. Lis **[DEPLOIEMENT-OVH.md](DEPLOIEMENT-OVH.md)** — hébergement mutualisé, BDD, HTTPS, installation.
2. Copie `api/config.sample.php` vers `api/config.php` et renseigne : mot de passe, accès MySQL, clé ORS.
3. Importe `sql/schema.sql` dans ta base.
4. Envoie le tout par FTP à la racine du site, ouvre `https://ton-domaine.fr/`, saisis ton mot de passe, roule. 🏁

## 🧪 Tester sans déployer (mode démo)

L'application embarque un **mode démo** qui fonctionne sans backend PHP ni base de données :
itinéraires réels (OSRM), stations/clubs (Overpass), météo (Open-Meteo), et trajets/annotations
stockés dans le navigateur.

- URL : `index.html?demo=1`
- Sur GitHub Pages (si activé) : `https://<utilisateur>.github.io/mototrip/?demo=1`
- Un bandeau orange « MODE DÉMO » indique que rien n'est envoyé sur un serveur.

C'est le moyen le plus simple de vérifier le design et les fonctionnalités avant la mise en
production sur OVH.
