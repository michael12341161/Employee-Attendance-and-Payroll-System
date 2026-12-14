<?php

require_once __DIR__ . '/server-config.php';

$db = $introConfig['database'] ?? [];
if (empty($db['host']) || empty($db['name']) || empty($db['user']) || empty($db['password']) || strtolower($db['user']) === 'root') {
    error_log('Intro database configuration requires a dedicated account and password.');
    http_response_code(503);
    header('Content-Type: application/json');
    exit(json_encode(['success' => false, 'message' => 'Database temporarily unavailable']));
}

try {
    $conn = new PDO(
        "mysql:host={$db['host']};dbname={$db['name']}",
        $db['user'],
        $db['password'],
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
} catch (PDOException $e) {
    error_log('Intro database connection failed.');
    http_response_code(503);
    header('Content-Type: application/json');
    exit(json_encode(['success' => false, 'message' => 'Database temporarily unavailable']));
}
