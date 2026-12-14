<?php

$configPath = realpath(getenv('INTRO_SERVER_CONFIG') ?: dirname(__DIR__, 3) . '/intro-private/config.json');
$publicRoot = realpath($_SERVER['DOCUMENT_ROOT'] ?? dirname(__DIR__, 2));
$appRoot = realpath(dirname(__DIR__));

if ($configPath !== false) {
    $normalizedPath = str_replace('\\', '/', $configPath);
    foreach ([$publicRoot, $appRoot] as $root) {
        if ($root === false) {
            continue;
        }
        $prefix = rtrim(str_replace('\\', '/', $root), '/') . '/';
        if (stripos($normalizedPath, $prefix) === 0) {
            $configPath = false;
            break;
        }
    }
}

$introConfig = $configPath && is_file($configPath) && is_readable($configPath)
    ? json_decode(file_get_contents($configPath), true)
    : null;

if (!is_array($introConfig)) {
    error_log('Intro server configuration is missing, invalid, or inside the public web root.');
    http_response_code(503);
    header('Content-Type: application/json');
    exit(json_encode(['success' => false, 'message' => 'Server configuration unavailable']));
}

$introPrivateDirectory = dirname($configPath);
