<?php
/**
 * Météo le long du trajet via Open-Meteo (gratuit, sans clé).
 *
 * GET api/weather.php?wp=lat,lon;lat,lon;...&date=YYYY-MM-DD
 * Retourne 5 points maximum (départ, arrivée et points intermédiaires).
 */

require_once __DIR__ . '/db.php';
require_auth();

$wpRaw = $_GET['wp'] ?? '';
$date = $_GET['date'] ?? '';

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

$pts = sample_route($waypoints, 1e9);
$pts = array_slice($pts, 0, 5);
if (count($pts) < 2) {
    $pts = [$waypoints[0], end($waypoints)];
}

$lats = implode(',', array_map(static fn($p) => round($p[0], 4), $pts));
$lons = implode(',', array_map(static fn($p) => round($p[1], 4), $pts));

$url = 'https://api.open-meteo.com/v1/forecast'
    . '?latitude=' . $lats
    . '&longitude=' . $lons
    . '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max'
    . '&timezone=Europe%2FParis'
    . ($date !== '' ? '&start_date=' . urlencode($date) . '&end_date=' . urlencode($date) : '');

$resp = http_get_json($url);
if (!$resp['ok'] || empty($resp['data'])) {
    fail('Service météo indisponible', 502);
}

$data = $resp['data'];
$locations = isset($data[0]) ? $data : [$data];

$weather = [];
foreach ($locations as $i => $loc) {
    $daily = $loc['daily'] ?? [];
    if (empty($daily['time'])) {
        continue;
    }
    $idx = 0;
    if ($date !== '') {
        $pos = array_search($date, $daily['time'], true);
        $idx = $pos === false ? 0 : $pos;
    }
    $weather[] = [
        'lat' => $pts[$i][0] ?? null,
        'lon' => $pts[$i][1] ?? null,
        'date' => $daily['time'][$idx] ?? null,
        'code' => $daily['weather_code'][$idx] ?? null,
        'label' => wmo_label($daily['weather_code'][$idx] ?? null),
        'icon' => wmo_icon($daily['weather_code'][$idx] ?? null),
        'temp_max' => $daily['temperature_2m_max'][$idx] ?? null,
        'temp_min' => $daily['temperature_2m_min'][$idx] ?? null,
        'rain_prob' => $daily['precipitation_probability_max'][$idx] ?? null,
        'rain_mm' => $daily['precipitation_sum'][$idx] ?? null,
        'wind_max' => $daily['wind_speed_10m_max'][$idx] ?? null,
        'gust_max' => $daily['wind_gusts_10m_max'][$idx] ?? null,
    ];
}

json_out(['weather' => $weather]);

function wmo_label($code): string {
    $map = [
        0 => 'Ciel dégagé', 1 => 'Plutôt dégagé', 2 => 'Partiellement nuageux', 3 => 'Couvert',
        45 => 'Brouillard', 48 => 'Brouillard givrant',
        51 => 'Bruine faible', 53 => 'Bruine', 55 => 'Bruine forte',
        56 => 'Bruine verglaçante', 57 => 'Bruine verglaçante forte',
        61 => 'Pluie faible', 63 => 'Pluie', 65 => 'Pluie forte',
        66 => 'Pluie verglaçante', 67 => 'Pluie verglaçante forte',
        71 => 'Neige faible', 73 => 'Neige', 75 => 'Neige forte', 77 => 'Grains de neige',
        80 => 'Averses faibles', 81 => 'Averses', 82 => 'Averses violentes',
        85 => 'Averses de neige', 86 => 'Fortes averses de neige',
        95 => 'Orage', 96 => 'Orage et grêle', 99 => 'Orage violent et grêle',
    ];
    return $map[$code] ?? 'Inconnu';
}

function wmo_icon($code): string {
    if ($code === null) return '❓';
    if ($code === 0) return '☀️';
    if ($code <= 2) return '🌤️';
    if ($code === 3) return '☁️';
    if ($code <= 48) return '🌫️';
    if ($code <= 57) return '🌦️';
    if ($code <= 67) return '🌧️';
    if ($code <= 77) return '🌨️';
    if ($code <= 82) return '🌧️';
    if ($code <= 86) return '🌨️';
    return '⛈️';
}
