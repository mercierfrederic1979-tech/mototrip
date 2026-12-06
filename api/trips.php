<?php
/**
 * Historique des trajets.
 *
 * GET               → liste (sans la géométrie complète)
 * GET ?id=12        → un trajet complet (avec géométrie)
 * POST              → enregistre un trajet {name, trip_date, distance_km, duration_s,
 *                     sinuosity, cost_eur, fuel_price, consumption, geometry, waypoints, notes}
 * DELETE ?id=12     → supprime le trajet (et ses annotations en cascade)
 */

require_once __DIR__ . '/db.php';
require_auth();

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $pdo = db();

    if (!empty($_GET['id'])) {
        $stmt = $pdo->prepare('SELECT * FROM trips WHERE id = ?');
        $stmt->execute([(int)$_GET['id']]);
        $trip = $stmt->fetch();
        if (!$trip) {
            fail('Trajet introuvable', 404);
        }
        json_out(['trip' => decode_trip($trip)]);
    }

    $stmt = $pdo->query(
        'SELECT id, name, trip_date, distance_km, duration_s, sinuosity, cost_eur,
                fuel_price, consumption, waypoints, notes, created_at
         FROM trips ORDER BY created_at DESC'
    );
    $trips = array_map('decode_trip', $stmt->fetchAll());
    json_out(['trips' => $trips]);
}

if ($method === 'POST') {
    $data = json_input();
    $name = trim((string)($data['name'] ?? ''));
    if ($name === '') {
        $name = 'Trajet du ' . date('d/m/Y');
    }
    $geometry = json_encode(array_slice((array)($data['geometry'] ?? []), 0, 20000));
    $waypoints = json_encode(array_slice((array)($data['waypoints'] ?? []), 0, 12));
    if ($geometry === '[]') {
        fail('Géométrie manquante');
    }

    $stmt = db()->prepare(
        'INSERT INTO trips (name, trip_date, distance_km, duration_s, sinuosity, cost_eur,
                            fuel_price, consumption, geometry, waypoints, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $stmt->execute([
        mb_substr($name, 0, 160),
        !empty($data['trip_date']) ? (string)$data['trip_date'] : date('Y-m-d'),
        (float)($data['distance_km'] ?? 0),
        (int)($data['duration_s'] ?? 0),
        (float)($data['sinuosity'] ?? 0),
        (float)($data['cost_eur'] ?? 0),
        (float)($data['fuel_price'] ?? 0),
        (float)($data['consumption'] ?? 0),
        $geometry,
        $waypoints,
        isset($data['notes']) ? mb_substr((string)$data['notes'], 0, 2000) : null,
    ]);

    $id = (int)db()->lastInsertId();
    json_out(['ok' => true, 'id' => $id], 201);
}

if ($method === 'DELETE') {
    $id = (int)($_GET['id'] ?? 0);
    if ($id <= 0) {
        fail('Identifiant manquant');
    }
    $stmt = db()->prepare('DELETE FROM trips WHERE id = ?');
    $stmt->execute([$id]);
    json_out(['ok' => true, 'deleted' => $stmt->rowCount()]);
}

fail('Méthode non autorisée', 405);

function decode_trip(array $row): array {
    $row['geometry'] = json_decode($row['geometry'] ?? '[]', true) ?: [];
    $row['waypoints'] = json_decode($row['waypoints'] ?? '[]', true) ?: [];
    if (isset($row['cost_eur'])) $row['cost_eur'] = (float)$row['cost_eur'];
    if (isset($row['distance_km'])) $row['distance_km'] = (float)$row['distance_km'];
    return $row;
}
