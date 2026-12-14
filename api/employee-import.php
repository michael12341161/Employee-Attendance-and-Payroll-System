<?php

function importEmployees(PDO $conn, string $json, bool $preview = false, $rowOffset = 0): array {
  if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    return ['success' => 0, 'message' => 'Sign in again to import employee records.'];
  }
  if (!in_array($_SESSION['role'] ?? '', ['admin', 'hr'], true)) {
    http_response_code(403);
    return ['success' => 0, 'message' => 'Only Admin and HR can import employee records.'];
  }

  $rows = json_decode($json, true);
  $limit = $preview ? 5000 : 100;
  if (!is_array($rows) || !array_is_list($rows) || !$rows || count($rows) > $limit
      || $rowOffset === false || $rowOffset < 0 || $rowOffset + count($rows) > 5000) {
    http_response_code(422);
    return ['success' => 0, 'message' => "Provide between 1 and $limit employee rows with a valid row offset."];
  }

  $results = [];
  $ready = [];
  $seenEmails = [];
  $locked = false;
  try {
    if (!$preview) {
      $locked = (int)$conn->query("SELECT GET_LOCK('unitop_employee_import', 5)")->fetchColumn() === 1;
      if (!$locked) {
        http_response_code(409);
        return ['success' => 0, 'message' => 'Another import is running. Please try again.'];
      }
      $conn->beginTransaction();
    }

    foreach ($rows as $index => $row) {
      if ($row === null) continue;
      $line = $rowOffset + $index + 2;
      $label = '';
      foreach (['first_name', 'last_name'] as $field) {
        $part = $row[$field] ?? null;
        if (is_string($part)) $label .= ' ' . trim($part);
      }
      $results[$line] = ['row' => $line, 'employee' => trim($label), 'status' => 'ready', 'message' => ''];
      try {
        $employee = validateEmployeeImportRow($row);
      } catch (InvalidArgumentException $error) {
        $results[$line]['status'] = 'failed';
        $results[$line]['message'] = $error->getMessage();
        continue;
      }

      if ($employee['email'] !== null) {
        $email = strtolower($employee['email']);
        if (isset($seenEmails[$email])) {
          $results[$line]['status'] = 'skipped';
          $results[$line]['message'] = 'Email repeated in this workbook.';
          continue;
        }
        $seenEmails[$email] = true;
      }
      $ready[$line] = $employee;
    }

    $existing = [];
    foreach (array_chunk(array_keys($seenEmails), 500) as $emails) {
      $placeholders = implode(',', array_fill(0, count($emails), '?'));
      $check = $conn->prepare("SELECT LOWER(TRIM(email)) FROM tblemployees WHERE LOWER(TRIM(email)) IN ($placeholders)");
      $check->execute($emails);
      foreach ($check->fetchAll(PDO::FETCH_COLUMN) as $email) $existing[$email] = true;
    }
    foreach ($ready as $line => $employee) {
      if ($employee['email'] !== null && isset($existing[strtolower($employee['email'])])) {
        $results[$line]['status'] = 'skipped';
        $results[$line]['message'] = 'Email already belongs to an employee.';
        unset($ready[$line]);
      }
    }

    if (!$preview && $ready) {
      $schema = $conn->query("SHOW COLUMNS FROM tblemployees LIKE 'employee_id'")->fetch(PDO::FETCH_ASSOC);
      $hasAutoId = strpos($schema['Extra'] ?? '', 'auto_increment') !== false;
      $nextId = $hasAutoId ? null : (int)$conn->query('SELECT COALESCE(MAX(employee_id), 0) FROM tblemployees')->fetchColumn() + 1;
      $columns = array_keys(reset($ready));
      if (!$hasAutoId) $columns[] = 'employee_id';
      $insert = $conn->prepare('INSERT INTO tblemployees (' . implode(', ', $columns) . ') VALUES (:' . implode(', :', $columns) . ')');
      foreach ($ready as $line => $employee) {
        if (!$hasAutoId) $employee['employee_id'] = $nextId++;
        $insert->execute($employee);
      }
    }
    if (!$preview) {
      $conn->commit();
      foreach ($ready as $line => $employee) {
        $results[$line]['status'] = 'imported';
      }
    }

    return employeeImportSummary($results);
  } catch (Throwable $error) {
    if ($conn->inTransaction()) $conn->rollBack();
    error_log('Employee import failed: ' . $error->getMessage());
    http_response_code(500);
    return ['success' => 0, 'message' => $preview ? 'Could not preview the workbook. Please try again.' : 'Could not import this batch. No rows from this batch were saved.'];
  } finally {
    if ($locked) $conn->query("SELECT RELEASE_LOCK('unitop_employee_import')");
  }
}

function employeeImportSummary(array $results): array {
  $summary = ['ready' => 0, 'imported' => 0, 'skipped' => 0, 'failed' => 0];
  foreach ($results as $row) {
    $summary[$row['status']]++;
  }
  return ['success' => 1, 'imported' => $summary['imported'], 'summary' => $summary, 'rows' => array_values($results)];
}

function validateEmployeeImportRow($row): array {
  $textColumns = [
    'first_name' => 50, 'middle_name' => 50, 'last_name' => 50, 'email' => 100,
    'phone' => 20, 'address' => 16383, 'department' => 50, 'position' => 50
  ];
  $dates = ['date_of_birth', 'date_hired'];
  $enums = [
    'gender' => [null, ['male', 'female']],
    'salary_rate_type' => ['monthly', ['monthly', 'daily', 'hourly']],
    'status' => ['active', ['active', 'inactive']]
  ];
  $allowed = array_merge(array_keys($textColumns), $dates, array_keys($enums), ['basic_salary']);
  if (!is_array($row) || array_diff(array_keys($row), $allowed)) {
    throw new InvalidArgumentException('Contains unsupported fields.');
  }
  $value = static function ($field) use ($row) {
    $input = $row[$field] ?? '';
    if (!is_string($input)) {
      throw new InvalidArgumentException("Invalid $field.");
    }
    return trim($input);
  };

  $employee = [];
  foreach ($textColumns as $field => $limit) {
    $text = $value($field);
    if (!preg_match('/^.{0,' . $limit . '}$/usD', $text)) {
      throw new InvalidArgumentException("$field is too long or invalid.");
    }
    $employee[$field] = $text !== '' ? $text : null;
  }
  if ($employee['first_name'] === null || $employee['last_name'] === null) {
    throw new InvalidArgumentException("Requires first_name and last_name.");
  }
  if ($employee['email'] !== null && !filter_var($employee['email'], FILTER_VALIDATE_EMAIL)) {
    throw new InvalidArgumentException('Invalid email address.');
  }

  foreach ($dates as $field) {
    $text = $value($field);
    if ($text !== '' && (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $text, $parts)
        || (int)$parts[1] < 1000 || !checkdate((int)$parts[2], (int)$parts[3], (int)$parts[1]))) {
      throw new InvalidArgumentException("$field must be a valid YYYY-MM-DD date.");
    }
    $employee[$field] = $text !== '' ? $text : null;
  }
  foreach ($enums as $field => [$default, $choices]) {
    $text = strtolower($value($field));
    if ($text !== '' && !in_array($text, $choices, true)) {
      throw new InvalidArgumentException("$field must be " . implode(', ', $choices) . '.');
    }
    $employee[$field] = $text !== '' ? $text : $default;
  }
  $salary = $value('basic_salary');
  if (!preg_match('/^\d{1,8}(\.\d{1,2})?$/D', $salary) || (float)$salary <= 0) {
    throw new InvalidArgumentException("basic_salary must be greater than zero and have at most two decimal places.");
  }
  $employee['basic_salary'] = $salary;
  return $employee;
}
