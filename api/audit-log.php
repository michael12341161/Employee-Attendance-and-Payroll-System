<?php

function writeAuditEvent(PDO $conn, string $action, array $details): void {
  $locked = false;
  try {
    $schema = $conn->query("SHOW COLUMNS FROM tblaudit_logs LIKE 'log_id'")->fetch(PDO::FETCH_ASSOC);
    $params = [
      'user_id' => $_SESSION['user_id'] ?? null,
      'action' => $action,
      'details' => json_encode($details, JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR),
      'ip' => $_SERVER['REMOTE_ADDR'] ?? null
    ];
    if (str_contains($schema['Extra'] ?? '', 'auto_increment')) {
      $sql = 'INSERT INTO tblaudit_logs (user_id, action, details, ip_address) VALUES (:user_id, :action, :details, :ip)';
    } else {
      $locked = (int)$conn->query("SELECT GET_LOCK('unitop_audit_log_id', 5)")->fetchColumn() === 1;
      if (!$locked) throw new RuntimeException('Audit ID lock unavailable');
      $params['log_id'] = (int)$conn->query('SELECT COALESCE(MAX(log_id), 0) + 1 FROM tblaudit_logs')->fetchColumn();
      $sql = 'INSERT INTO tblaudit_logs (log_id, user_id, action, details, ip_address) VALUES (:log_id, :user_id, :action, :details, :ip)';
    }
    $conn->prepare($sql)->execute($params);
  } catch (Throwable $error) {
    error_log('Audit log write failed for ' . $action . ': ' . $error->getMessage());
  } finally {
    if ($locked) $conn->query("SELECT RELEASE_LOCK('unitop_audit_log_id')");
  }
}

function auditTransaction(PDO $conn, string $action, $response, string $requestJson = '') {
  $result = is_string($response) ? json_decode($response, true) : $response;
  $request = json_decode($requestJson, true);
  $success = $result === 1 || $result === true || (is_array($result) && !empty($result['success']));
  $details = [
    'outcome' => $success ? 'Succeeded' : 'Failed',
    'actor' => $_SESSION['username'] ?? null,
    'role' => $_SESSION['role'] ?? null
  ];
  foreach (['id', 'employee_id', 'attendance_id', 'leave_id', 'ot_id', 'ut_id', 'payroll_id', 'batch_id', 'notification_id', 'user_id', 'imported', 'inserted', 'succeeded', 'skipped', 'failed'] as $key) {
    $value = $result[$key] ?? $request[$key] ?? null;
    if ((is_int($value) && $value >= 0) || (is_string($value) && preg_match('/^\d{1,12}$/D', $value))) {
      $details[$key] = (int)$value;
    }
  }
  writeAuditEvent($conn, $action, $details);
  return $response;
}
