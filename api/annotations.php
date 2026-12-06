<?php
/**
 * Annotations sur les arrêts d'un trajet (clubs, stations, étapes…).
 *
 * GET    ?trip_id=5                       → liste des annotations du trajet
 * POST   {trip_id, stop_type, name, lat, lng, rating, comment}
 * PUT    {id, rating, comment, name}      → met à jour une annotation
 * DELETE ?id=9
 */

require_once __DIR__ . '/db.php';
require_auth();

$method = $_SERVER['REQUEST_METHOD'];
$allowedTypes = ['depart', 'arrivee', 'etape', 'club', 'station', 'parking', 'custom'];

if ($method === 'GET') {
    $tripId = (int)($_GET['trip_id'] ?? 0);
    if ($tripId <= 0) {
        fail('trip_id manquant');
    }
    $stmt = db()->prepare('SELECT * FROM annotations WHERE trip_id = ? ORDER BY created_at ASC');
    $stmt->execute([$tripId]);
    json_out(['annotations' => $stmt->fetchAll()]);
}

if ($method === 'POST') {
    $data = json_input();
    $tripId = (int)($data['trip_id'] ?? 0);
    if ($tripId <= 0) {
        fail('trip_id manquant');
    }
    $check = db()->prepare('SELECT id FROM trips WHERE id = ?');
    $check->execute([$tripId]);
    if (!$check->fetch()) {
        fail('Trajet introuvable', 404);
    }

    $stopType = in_array($data['stop_type'] ?? '', $allowedTypes, true) ? $data['stop_type'] : 'custom';
    $rating = isset($data['rating']) ? max(1, min(5, (int)$data['rating'])) : null;

    $stmt = db()->prepare(
        'INSERT INTO annotations (trip_id, stop_type, name, lat, lng, rating, comment)
         VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    $stmt->execute([
        $tripId,
        $stopType,
        mb_substr(trim((string)($data['name'] ?? 'Arrêt')), 0, 160),
        isset($data['lat']) ? (float)$data['lat'] : null,
        isset($data['lng']) ? (float)$data['lng'] : null,
        $rating,
        isset($data['comment']) ? mb_substr((string)$data['comment'], 0, 4000) : null,
    ]);

    json_out(['ok' => true, 'id' => (int)db()->lastInsertId()], 201);
}

if ($method === 'PUT') {
    $data = json_input();
    $id = (int)($data['id'] ?? 0);
    if ($id <= 0) {
        fail('id manquant');
    }
    $rating = isset($data['rating']) ? max(1, min(5, (int)$data['rating'])) : null;
    $stmt = db()->prepare('UPDATE annotations SET rating = ?, comment = ?, name = ? WHERE id = ?');
    $stmt->execute([
        $rating,
        isset($data['comment']) ? mb_substr((string)$data['comment'], 0, 4000) : null,
        isset($data['name']) ? mb_substr(trim((string)$data['name']), 0, 160) : null,
        $id,
    ]);
    json_out(['ok' => true]);
}

if ($method === 'DELETE') {
    $id = (int)($_GET['id'] ?? 0);
    if ($id <= 0) {
        fail('id manquant');
    }
    $stmt = db()->prepare('DELETE FROM annotations WHERE id = ?');
    $stmt->execute([$id]);
    json_out(['ok' => true]);
}

fail('Méthode non autorisée', 405);
