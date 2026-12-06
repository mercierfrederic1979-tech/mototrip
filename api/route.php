<?php
/**
 * Calcul d'itinéraire moto.
 *
 * GET api/route.php?wp=lat,lon;lat,lon[;lat,lon...]&pref=fastest|shortest|curvy&no_tolls=1&no_ferry=1
 *
 * Utilise OpenRouteService si ORS_API_KEY est défini (sinon OSRM public).
 * En mode « curvy », plusieurs itinéraires alternatifs sont calculés puis
 * classés par coefficient de sinuosité (degrés de virage / km) et le plus
 * sinueux est retourné (dans la limite de +40 % de distance vs le direct).
 */

require_once __DIR__ . '/db.php';
require_auth();

$wpRaw = isset($_GET['wp']) ? (string)$_GET['wp'] : '';
$pref = in_array($_GET['pref'] ?? 'fastest', ['fastest', 'shortest', 'curvy'], true) ? $_GET['pref'] : 'fastest';
$noTolls = !empty($_GET['no_tolls']);
$noFerry = !empty($_GET['no_ferry']);

$waypoints = [];
foreach (explode(';', $wpRaw) as $pair) {
    $parts = explode(',', $pair);
    if (count($parts) !== 2) {
        fail('Points invalides');
    }
    $lat = (float)$parts[0];
    $lon = (float)$parts[1];
    if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
        fail('Coordonnées hors limites');
    }
    $waypoints[] = [$lat, $lon];
}
if (count($waypoints) < 2 || count($waypoints) > 12) {
    fail('Il faut entre 2 et 12 points');
}

$warnings = [];
$result = null;

if (ORS_API_KEY !== '') {
    $result = route_ors($waypoints, $pref, $noTolls, $noFerry, $warnings);
} else {
    $result = route_osrm($waypoints, $pref, $warnings);
    if ($noTolls || $noFerry) {
        $warnings[] = "Sans clé OpenRouteService, l'évitement des péages/ferrys n'est pas garanti. Ajoutez ORS_API_KEY dans api/config.php.";
    }
}

if ($result === null) {
    fail('Calcul d\'itinéraire impossible pour le moment', 502);
}

$sin = sinuosity_score($result['geometry']);
$labels = [
    ['min' => 60, 'label' => 'Très sinueux — grand Col de moto'],
    ['min' => 35, 'label' => 'Sinueux — belles courbes'],
    ['min' => 15, 'label' => 'Vallonné — quelques virages'],
    ['min' => 0, 'label' => 'Rectiligne — axe rapide'],
];
$label = 'Rectiligne';
foreach ($labels as $l) {
    if ($sin >= $l['min']) {
        $label = $l['label'];
        break;
    }
}

json_out([
    'provider' => $result['provider'],
    'distance_m' => $result['distance_m'],
    'duration_s' => $result['duration_s'],
    'geometry' => $result['geometry'],
    'waypoints' => $waypoints,
    'sinuosity' => $sin,
    'sinuosity_label' => $label,
    'warnings' => $warnings,
]);

// ---------------------------------------------------------------------

function route_ors(array $waypoints, string $pref, bool $noTolls, bool $noFerry, array &$warnings): ?array {
    $coords = array_map(static fn($w) => [$w[1], $w[0]], $waypoints);

    $body = ['coordinates' => $coords, 'instructions' => false];
    if ($pref === 'shortest') {
        $body['preference'] = 'shortest';
    } else {
        $body['preference'] = 'recommended';
    }
    $avoid = [];
    if ($noTolls) {
        $avoid[] = 'tollways';
    }
    if ($noFerry) {
        $avoid[] = 'ferries';
    }
    if ($avoid) {
        $body['avoid_features'] = $avoid;
    }
    if ($pref === 'curvy') {
        $body['alternative_routes'] = ['share_factor' => 0.7, 'target_count' => 3];
    }

    $resp = http_post_json(
        'https://api.openrouteservice.org/v2/directions/driving-car/geojson',
        $body,
        ['Authorization: ' . ORS_API_KEY]
    );

    if (!$resp['ok'] || empty($resp['data']['features'][0])) {
        $warnings[] = 'OpenRouteService indisponible (' . ($resp['error'] ?? 'réponse vide') . '), bascule OSRM.';
        return route_osrm($waypoints, $pref, $warnings);
    }

    $candidates = [];
    foreach ($resp['data']['features'] as $f) {
        $props = $f['properties'] ?? [];
        $summary = $props['summary'] ?? [];
        $lonLat = $f['geometry']['coordinates'] ?? [];
        if (count($lonLat) < 2) {
            continue;
        }
        $geometry = array_map(static fn($c) => [$c[1], $c[0]], $lonLat);
        $candidates[] = [
            'provider' => 'openrouteservice',
            'distance_m' => (float)($summary['distance'] ?? 0),
            'duration_s' => (float)($summary['duration'] ?? 0),
            'geometry' => $geometry,
        ];
    }
    if (!$candidates) {
        return route_osrm($waypoints, $pref, $warnings);
    }

    if ($pref === 'curvy') {
        usort($candidates, static function ($a, $b) {
            return sinuosity_score($b['geometry']) <=> sinuosity_score($a['geometry']);
        });
    } else {
        usort($candidates, static function ($a, $b) {
            return $a['duration_s'] <=> $b['duration_s'];
        });
    }
    return $candidates[0];
}

function route_osrm(array $waypoints, string $pref, array &$warnings): ?array {
    $candidates = [];

    foreach (osrm_candidates($waypoints) as $c) {
        $candidates[] = $c;
    }

    if ($pref === 'curvy') {
        foreach (curvy_detours($waypoints) as $wp) {
            foreach (osrm_candidates($wp) as $c) {
                $candidates[] = $c;
            }
        }
        if (!$candidates) {
            return null;
        }
        $baseDist = min(array_map(static fn($c) => $c['distance_m'], $candidates));
        $eligible = array_filter($candidates, static fn($c) => $c['distance_m'] <= $baseDist * 1.5);
        usort($eligible, static function ($a, $b) {
            return sinuosity_score($b['geometry']) <=> sinuosity_score($a['geometry']);
        });
        $picked = reset($eligible);
        $picked['provider'] = 'osrm';
        return $picked;
    }

    usort($candidates, static function ($a, $b) {
        return $a['duration_s'] <=> $b['duration_s'];
    });
    $best = reset($candidates);
    if (!$best) {
        return null;
    }
    $best['provider'] = 'osrm';
    return $best;
}

function osrm_candidates(array $waypoints): array {
    $coords = [];
    foreach ($waypoints as $w) {
        $coords[] = $w[1] . ',' . $w[0];
    }
    $url = 'https://router.project-osrm.org/route/v1/driving/' . implode(';', $coords)
        . '?alternatives=3&overview=full&geometries=geojson';
    $resp = http_get_json($url);
    $out = [];
    if ($resp['ok'] && !empty($resp['data']['routes'])) {
        foreach ($resp['data']['routes'] as $r) {
            $latLon = $r['geometry']['coordinates'] ?? [];
            if (count($latLon) < 2) {
                continue;
            }
            $out[] = [
                'distance_m' => (float)$r['distance'],
                'duration_s' => (float)$r['duration'],
                'geometry' => array_map(static fn($c) => [$c[1], $c[0]], $latLon),
            ];
        }
    }
    return $out;
}

/**
 * Génère deux variantes de passage : points intermédiaires décalés
 * perpendiculairement à la ligne directe (+/- 8 % de la distance),
 * afin de faire traverser l'itinéraire par des routes secondaires.
 */
function curvy_detours(array $waypoints): array {
    if (count($waypoints) !== 2) {
        return [];
    }
    [$a, $b] = $waypoints;
    $dist = haversine_km($a[0], $a[1], $b[0], $b[1]);
    if ($dist < 8) {
        return [];
    }
    $offset = $dist * 0.08;
    $bearing = bearing_deg($a[0], $a[1], $b[0], $b[1]);
    $variants = [];
    foreach ([1.0, -1.0] as $sign) {
        $p1 = destination($a[0], $a[1], $bearing + 90 * $sign, $dist / 3.0);
        $p2 = destination($b[0], $b[1], $bearing - 90 * $sign, $dist / 3.0);
        $variants[] = [$a, offset_point($p1, $bearing + 180 * $sign, $offset), offset_point($p2, $bearing + 180 * $sign, $offset), $b];
    }
    return $variants;
}

function destination(float $lat, float $lon, float $bearing, float $distKm): array {
    $R = 6371.0;
    $br = deg2rad($bearing);
    $la1 = deg2rad($lat);
    $lo1 = deg2rad($lon);
    $dr = $distKm / $R;
    $la2 = asin(sin($la1) * cos($dr) + cos($la1) * sin($dr) * cos($br));
    $lo2 = $lo1 + atan2(sin($br) * sin($dr) * cos($la1), cos($dr) - sin($la1) * sin($la2));
    return [rad2deg($la2), rad2deg($lo2)];
}

function offset_point(array $p, float $bearing, float $distKm): array {
    return destination($p[0], $p[1], $bearing, $distKm / 2.0);
}
