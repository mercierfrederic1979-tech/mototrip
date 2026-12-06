<?php
/**
 * Amorçage : configuration, session, connexion MySQL.
 * Chaque point d'entrée API commence par require_once __DIR__ . '/db.php';
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

if (session_status() === PHP_SESSION_NONE) {
    session_name('motoapp_sid');
    session_set_cookie_params([
        'lifetime' => 60 * 60 * 24 * 30,
        'path' => '/',
        'secure' => !empty($_SERVER['HTTPS']),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function db(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
        try {
            $pdo = new PDO($dsn, DB_USER, DB_PASS, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
        } catch (PDOException $e) {
            fail('Base de données inaccessible : ' . $e->getMessage(), 500);
        }
    }
    return $pdo;
}

function is_authenticated(): bool {
    return !empty($_SESSION['auth']);
}

function require_auth(): void {
    if (!is_authenticated()) {
        fail('Non authentifié', 401);
    }
}
