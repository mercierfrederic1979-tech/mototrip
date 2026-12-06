-- Schéma MySQL — application Moto Biker (OVH mutualisé)
-- Jeu de caractères : utf8mb4 (encodage par défaut d'OVH, OK)

CREATE TABLE IF NOT EXISTS trips (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name         VARCHAR(160)  NOT NULL,
    trip_date    DATE          NULL,
    distance_km  DOUBLE        NOT NULL DEFAULT 0,
    duration_s   INT UNSIGNED  NOT NULL DEFAULT 0,
    sinuosity    DOUBLE        NOT NULL DEFAULT 0,
    cost_eur     DOUBLE        NOT NULL DEFAULT 0,
    fuel_price   DOUBLE        NOT NULL DEFAULT 0,
    consumption  DOUBLE        NOT NULL DEFAULT 0,
    geometry     LONGTEXT      NOT NULL,  -- JSON [[lat,lon],...]
    waypoints    LONGTEXT      NOT NULL,  -- JSON [[lat,lon],...]
    notes        TEXT          NULL,
    created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_trips_date (trip_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS annotations (
    id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    trip_id    INT UNSIGNED NOT NULL,
    stop_type  ENUM('depart','arrivee','etape','club','station','parking','custom') NOT NULL DEFAULT 'custom',
    name       VARCHAR(160) NOT NULL,
    lat        DOUBLE NULL,
    lng        DOUBLE NULL,
    rating     TINYINT UNSIGNED NULL,   -- 1 à 5 étoiles (ambiance du lieu)
    comment    TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_annotations_trip
        FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
    INDEX idx_annotations_trip (trip_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
