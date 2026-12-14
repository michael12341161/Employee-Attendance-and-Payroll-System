<?php

require_once __DIR__ . '/server-config.php';

$mailConfig = $introConfig['mail'] ?? [];
define('SMTP_HOST', $mailConfig['host'] ?? 'smtp.gmail.com');
define('SMTP_PORT', (int)($mailConfig['port'] ?? 587));
define('SMTP_USERNAME', $mailConfig['username'] ?? '');
define('SMTP_PASSWORD', $mailConfig['password'] ?? '');
define('SMTP_FROM_EMAIL', $mailConfig['from_email'] ?? SMTP_USERNAME);
define('SMTP_FROM_NAME', $mailConfig['from_name'] ?? 'Unitop');
define('EMAIL_SUBJECT', $mailConfig['subject'] ?? 'Password reset code');
define('CODE_EXPIRY_MINUTES', 15);
define('MAX_RESET_ATTEMPTS', 3);
define('RATE_LIMIT_HOURS', 1);
