<?php
/**
 * Fonctions utilitaires partagées : session, JSON, HTTP, géométrie.
 */

if (APP_DEBUG) {
    ini_set('display_errors', '1');
    error_reporting(E_ALL);
} else {
    ini_set('display_errors', '0');
}

function json_out(array $data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_input(): array {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function fail(string $message, int $status = 400): void {
    json_out(['error' => $message], $status);
}

function http_get_json(string $url, array $headers = []): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => HTTP_TIMEOUT,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_USERAGENT => 'MotoBikerApp/1.0 (+ovh)',
        CURLOPT_HTTPHEADER => $headers,
    ]);
    $body = curl_exec($ch);
    $err = curl_error($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($body === false) {
        return ['ok' => false, 'error' => 'HTTP: ' . $err];
    }
    $json = json_decode($body, true);
    if ($json === null && $code >= 400) {
        return ['ok' => false, 'error' => 'HTTP ' . $code, 'body' => substr($body, 0, 300)];
    }
    return ['ok' => true, 'status' => $code, 'data' => $json, 'body' => $body];
}

function http_post_json(string $url, array $payload, array $headers = []): array {
    $ch = curl_init($url);
    $allHeaders = array_merge(['Content-Type: application/json'], $headers);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => HTTP_TIMEOUT,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($payload),
        CURLOPT_USERAGENT => 'MotoBikerApp/1.0 (+ovh)',
        CURLOPT_HTTPHEADER => $allHeaders,
    ]);
    $body = curl_exec($ch);
    $err = curl_error($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($body === false) {
        return ['ok' => false, 'error' => 'HTTP: ' . $err];
    }
    return ['ok' => true, 'status' => $code, 'data' => json_decode($body, true), 'body' => $body];
}

// ---------- Géométrie ----------

function haversine_km(float $lat1, float $lon1, float $lat2, float $lon2): float {
    $r = 6371.0;
    $dLat = deg2rad($lat2 - $lat1);
    $dLon = deg2rad($lon2 - $lon1);
    $a = sin($dLat / 2) ** 2 +
         cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLon / 2) ** 2;
    return 2 * $r * asin(min(1.0, sqrt($a)));
}

function bearing_deg(float $lat1, float $lon1, float $lat2, float $lon2): float {
    $dLon = deg2rad($lon2 - $lon1);
    $y = sin($dLon) * cos(deg2rad($lat2));
    $x = cos(deg2rad($lat1)) * sin(deg2rad($lat2)) -
         sin(deg2rad($lat1)) * cos(deg2rad($lat2)) * cos($dLon);
    return fmod(rad2deg(atan2($y, $x)) + 360.0, 360.0);
}

/**
 * Coefficient de sinuosité : degrés de virage cumulés par kilomètre.
 * < 15 : rectiligne · 15-35 : vallonné · 35-60 : sinueux · > 60 : très sinueux (col de montagne).
 */
function sinuosity_score(array $coords): float {
    $n = count($coords);
    if ($n < 3) {
        return 0.0;
    }
    $turns = 0.0;
    for ($i = 2; $i < $n; $i++) {
        $b1 = bearing_deg($coords[$i - 2][0], $coords[$i - 2][1], $coords[$i - 1][0], $coords[$i - 1][1]);
        $b2 = bearing_deg($coords[$i - 1][0], $coords[$i - 1][1], $coords[$i][0], $coords[$i][1]);
        $d = abs($b2 - $b1);
        if ($d > 180.0) {
            $d = 360.0 - $d;
        }
        $turns += $d;
    }
    $dist = 0.0;
    for ($i = 1; $i < $n; $i++) {
        $dist += haversine_km($coords[$i - 1][0], $coords[$i - 1][1], $coords[$i][0], $coords[$i][1]);
    }
    return $dist > 0.05 ? round($turns / $dist, 1) : 0.0;
}

/**
 * Échantillonne un itinéraire (liste [lat,lon]) environ tous les $step_km.
 */
function sample_route(array $coords, float $step_km = 10.0): array {
    $out = [];
    $acc = 0.0;
    $prev = null;
    foreach ($coords as $c) {
        if ($prev !== null) {
            $acc += haversine_km($prev[0], $prev[1], $c[0], $c[1]);
        }
        $prev = $c;
        if ($acc >= $step_km) {
            $out[] = $c;
            $acc = 0.0;
        }
    }
    if (empty($out) && !empty($coords)) {
        $out[] = $coords[0];
        $out[] = end($coords);
    }
    return $out;
}

function bbox_of(array $coords, float $pad = 0.02): array {
    $minLat = 90.0; $maxLat = -90.0; $minLon = 180.0; $maxLon = -180.0;
    foreach ($coords as $c) {
        $minLat = min($minLat, $c[0]); $maxLat = max($maxLat, $c[0]);
        $minLon = min($minLon, $c[1]); $maxLon = max($maxLon, $c[1]);
    }
    return [$minLat - $pad, $minLon - $pad, $maxLat + $pad, $maxLon + $pad];
}
