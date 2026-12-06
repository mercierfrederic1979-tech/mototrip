<?php
require_once __DIR__ . '/db.php';

json_out([
    'authenticated' => is_authenticated(),
]);
