<?php
/**
 * Prix des carburants autour d'un point, d'après le flux instantané
 * public du ministère de la Transition écologique (data.economie.gouv.fr).
 *
 * GET api/fuel-prices.php?lat=45.75&lon=4.85&r=10  (rayon en km, max 25)
 * Réponse : { updated: "...", stations: [ {name, city, lat, lon, prices: {Gazole, SP95, SP98, E10, E85}} ] }
 */

require_once __DIR__ . '/db.php';
require_auth();

$lat = isset($_GET['lat']) ? (float)$_GET['lat'] : null;
$lon = isset($_GET['lon']) ? (float)$_GET['lon'] : null;
$r = min(25.0, max(1.0, (float)($_GET['r'] ?? 10)));

if ($lat === null || $lon === null) {
    fail('Position manquante');
}

$cacheKey = 'fuel_' . round($lat, 2) . '_' . round($lon, 2) . '_' . (int)$r;
$cached = fuel_cache_get($cacheKey, 3 * 3600);
if ($cached !== null) {
    json_out($cached);
}

$url = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-a-la-station/records'
    . '?geofilter.distance=' . round($lat, 5) . ',' . round($lon, 5) . ',' . (int)round($r * 1000)
    . '&limit=100';

$resp = http_get_json($url);
if (!$resp['ok'] || !isset($resp['data']['results'])) {
    json_out(['stations' => [], 'error' => 'Flux des prix momentanément indisponible — saisie manuelle possible.']);
}

$byStation = [];
foreach ($resp['data']['results'] as $row) {
    $geo = $row['geo_point_2d'] ?? null;
    if (!is_array($geo) || count($geo) < 2) {
        continue;
    }
    $id = ($row['id'] ?? ($row['adresse'] ?? '') . '|' . ($row['ville'] ?? ''));
    if (!isset($byStation[$id])) {
        $byStation[$id] = [
            'id' => $id,
            'name' => trim(($row['marque'] ?? '') !== '' ? $row['marque'] : ($row['enseigne'] ?? 'Station')),
            'city' => trim(($row['cp'] ?? '') . ' ' . ($row['ville'] ?? $row['com_name'] ?? '')),
            'lat' => (float)$geo[0],
            'lon' => (float)$geo[1],
            'prices' => [],
        ];
    }
    $fuel = $row['prix_nom'] ?? null;
    $price = $row['prix_valeur'] ?? null;
    if ($fuel !== null && $price !== null) {
        $byStation[$id]['prices'][$fuel] = round((float)$price, 3);
        if (!empty($row['prix_maj'])) {
            $byStation[$id]['updated'] = $row['prix_maj'];
        }
    }
}

$stations = array_values($byStation);
usort($stations, static function ($a, $b) use ($lat, $lon) {
    return haversine_km($lat, $lon, $a['lat'], $a['lon']) <=> haversine_km($lat, $lon, $b['lat'], $b['lon']);
});

$out = ['stations' => $stations, 'unit' => 'EUR/L'];
fuel_cache_set($cacheKey, $out);
json_out($out);

function fuel_cache_get(string $key, int $ttl): ?array {
    $f = sys_get_temp_dir() . '/motoapp_' . $key . '.json';
    if (!is_file($f) || time() - filemtime($f) > $ttl) {
        return null;
    }
    $d = json_decode((string)file_get_contents($f), true);
    return is_array($d) ? $d : null;
}

function fuel_cache_set(string $key, array $value): void {
    @file_put_contents(sys_get_temp_dir() . '/motoapp_' . $key . '.json', json_encode($value));
}
