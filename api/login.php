<?php
require_once __DIR__ . '/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    fail('Méthode non autorisée', 405);
}

$data = json_input();
$password = isset($data['password']) ? (string)$data['password'] : '';

if ($password === '' || !password_verify($password, APP_PASSWORD_HASH)) {
    usleep(400000);
    fail('Mot de passe incorrect', 401);
}

$_SESSION['auth'] = true;
session_regenerate_id(true);

json_out(['ok' => true]);
