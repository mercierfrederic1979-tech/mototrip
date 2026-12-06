<?php
/**
 * Configuration de l'application — copier ce fichier en config.php
 * puis renseigner les valeurs avant la mise en production sur OVH.
 */

// --- Accès privé -------------------------------------------------------
// Mot de passe d'accès à l'application (hash PHP password_hash).
// Générer un hash : php -r "echo password_hash('MonMotDePasse', PASSWORD_DEFAULT);"
// Valeur ci-dessous : « biker » (À CHANGER ABSOLUMENT).
define('APP_PASSWORD_HASH', '$2y$10$e0MYzXyjpJS7Pd0RVvHwHe1HlCkAmPZoH0aBh0j8VZQeKZiQeWbUy');

// Clé de session (chaine aléatoire quelconque, à changer).
define('APP_SESSION_SECRET', 'change-moi-chaine-aleatoire-32-caracteres');

// --- Base de données MySQL (OVH mutualisé) -----------------------------
// Ces informations sont fournies dans l'espace client OVH après création de la BDD.
define('DB_HOST', 'mysqlbitogmyname.mysql.db'); // ex: nomduprojet.mysql.db
define('DB_NAME', 'nomduprojet');
define('DB_USER', 'nomduprojet');
define('DB_PASS', 'motdepasse-bdd');

// --- Routage -----------------------------------------------------------
// Clé API OpenRouteService (gratuite sur openrouteservice.org) — recommandée :
// permet « le plus court », « sans péage » et « sans ferry » de façon fiable.
// Sans clé, l'application basculera sur le serveur public OSRM
// (le « sans péage » sera alors approximatif et signalé par un avertissement).
define('ORS_API_KEY', '');

// Limitation des requêtes sortantes (secondes)
define('HTTP_TIMEOUT', 30);

// Mode debug (false en production)
define('APP_DEBUG', false);
