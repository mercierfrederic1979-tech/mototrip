<?php
/**
 * Points d'intérêt le long de l'itinéraire via Overpass (OpenStreetMap).
 *
 * GET api/pois.php?type=fuel|clubs|parking&wp=lat,lon;lat,lon...
 *   fuel    : stations-service à moins de 3 km du tracé
 *   clubs   : clubs/associations de motards à moins de 15 km du tracé
 *   parking : parkings moto à moins de 1 km du tracé
 *
 * Réponse : { pois: [ {id, name, lat, lon, tags} ] }
 * Cache serveur de 1 h (OpenStreetMap évolue lentement).
 */

require_once __DIR__ . '/db.php';
require_auth();

$type = $_GET['type'] ?? '';
$wpRaw = $_GET['wp'] ?? '';

$waypoints = [];
foreach (explode(';', $wpRaw) as $pair) {
    $p = explode(',', $pair);
    if (count($p) === 2 && is_numeric($p[0]) && is_numeric($p[1])) {
        $waypoints[] = [(float)$p[0], (float)$p[1]];
    }
}
if (count($waypoints) < 2) {
    fail('Tracé invalide');
}

$configs = [
    'fuel' => ['radius' => 3000, 'step' => 8, 'max' => 500, 'filters' => ['nwr["amenity"="fuel"]']],
    'clubs' => ['radius' => 15000, 'step' => 15, 'max' => 200, 'filters' => [
        'nwr["club"~"motorcycl|biker|moto",i]',
        'nwr["sport"="motorcycle"]["name"]',
        'nwr["leisure"="track"]["sport"="motorcycle"]',
    ]],
    'parking' => ['radius' => 1000, 'step' => 5, 'max' => 300, 'filters' => ['nwr["amenity"="motorcycle_parking"]']],
];
if (!isset($configs[$type])) {
    fail('Type inconnu');
}
$cfg = $configs[$type];

$sampled = sample_route($waypoints, $cfg['step']);
$cacheKey = 'pois_' . $type . '_' . md5($wpRaw);
$cached = cache_get($cacheKey, 3600);
if ($cached !== null) {
    json_out(['pois' => $cached]);
}

$aroundParts = [];
foreach ($sampled as $c) {
    $aroundParts[] = $cfg['radius'] . ',' . round($c[0], 5) . ',' . round($c[1], 5);
}

$union = [];
foreach ($cfg['filters'] as $filter) {
    foreach ($aroundParts as $around) {
        $union[] = $filter . '(around:' . $around . ');';
    }
}

$query = "[out:json][timeout:60];(\n" . implode("\n", $union) . "\n);out center tags " . $cfg['max'] . ';';

$ch = curl_init('https://overpass-api.de/api/interpreter');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => http_build_query(['data' => $query]),
    CURLOPT_TIMEOUT => 90,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_USERAGENT => 'MotoBikerApp/1.0 (+ovh)',
]);
$body = curl_exec($ch);
$err = curl_error($ch);
curl_close($ch);

if ($body === false) {
    fail('Overpass injoignable : ' . $err, 502);
}

$data = json_decode($body, true);
if (!is_array($data) || !isset($data['elements'])) {
    fail('Réponse Overpass invalide', 502);
}

$seen = [];
$pois = [];
foreach ($data['elements'] as $el) {
    $id = ($el['type'] ?? 'n') . '/' . ($el['id'] ?? 0);
    if (isset($seen[$id])) {
        continue;
    }
    $seen[$id] = true;

    $lat = $el['lat'] ?? ($el['center']['lat'] ?? null);
    $lon = $el['lon'] ?? ($el['center']['lon'] ?? null);
    if ($lat === null || $lon === null) {
        continue;
    }
    $tags = $el['tags'] ?? [];
    $name = $tags['name'] ?? ($tags['brand'] ?? ($tags['operator'] ?? 'Sans nom'));

    $pois[] = [
        'id' => $id,
        'name' => $name,
        'lat' => (float)$lat,
        'lon' => (float)$lon,
        'tags' => $tags,
    ];
}

cache_set($cacheKey, $pois);
json_out(['pois' => $pois]);

// ---------- cache fichier simple ----------

function cache_get(string $key, int $ttl): ?array {
    $f = sys_get_temp_dir() . '/motoapp_' . $key . '.json';
    if (!is_file($f) || time() - filemtime($f) > $ttl) {
        return null;
    }
    $d = json_decode((string)file_get_contents($f), true);
    return is_array($d) ? $d : null;
}

function cache_set(string $key, array $value): void {
    @file_put_contents(sys_get_temp_dir() . '/motoapp_' . $key . '.json', json_encode($value));
}
