<?php
  header('Content-Type: application/json');
  header('Access-Control-Allow-Origin: *');
  if (session_status() === PHP_SESSION_NONE) { session_start(); }

  if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
    exit(0);
  }

  include 'connection-pdo.php';
  require_once __DIR__ . '/audit-log.php';
  require_once __DIR__ . '/leave-eligibility.php';

  $operation = '';
  $json = '';
  if ($_SERVER['REQUEST_METHOD'] == 'GET'){
    $operation = isset($_GET['operation']) ? $_GET['operation'] : '';
  } else if($_SERVER['REQUEST_METHOD'] == 'POST'){
    $operation = isset($_POST['operation']) ? $_POST['operation'] : '';
    $json = isset($_POST['json']) ? $_POST['json'] : '';
  }

  switch ($operation) {
    case 'listRecent':
      echo listRecent($conn);
      break;
    case 'listPending':
      echo listPending($conn);
      break;
    case 'listApproved':
      echo listApproved($conn);
      break;
    case 'getLeaveBalances':
      echo leaveBalanceResponse($conn, false);
      break;
    case 'listLeaveBalances':
      echo leaveBalanceResponse($conn, true);
      break;
    case 'editLeaveBalance':
      echo auditTransaction($conn, 'leaves.editLeaveBalance', changeLeaveBalance($conn, $json, 'edit'), $json);
      break;
    case 'resetAllLeaveBalances':
      echo auditTransaction($conn, 'leaves.resetAllLeaveBalances', changeLeaveBalance($conn, $json, 'all'), $json);
      break;
    case 'resetLeaveBalance':
      echo auditTransaction($conn, 'leaves.resetLeaveBalance', changeLeaveBalance($conn, $json, 'reset'), $json);
      break;
    case 'requestLeave':
      echo auditTransaction($conn, 'leaves.requestLeave', requestLeave($conn, $json), $json);
      break;
    case 'listByEmployee':
      echo listByEmployee($conn);
      break;
    case 'approve':
      echo auditTransaction($conn, 'leaves.approve', setStatus($conn, $json, 'approved'), $json);
      break;
    case 'reject':
      echo auditTransaction($conn, 'leaves.reject', setStatus($conn, $json, 'rejected'), $json);
      break;
    case 'cancel':
      echo auditTransaction($conn, 'leaves.cancel', cancelLeave($conn, $json), $json);
      break;
    case 'updateLeave':
      echo auditTransaction($conn, 'leaves.updateLeave', updateLeave($conn, $json), $json);
      break;
    case 'archiveLeaveBulk':
      echo auditTransaction($conn, 'leaves.archiveLeaveBulk', archiveLeaveBulk($conn, $json), $json);
      break;
    case 'listLeaveArchive':
      echo listLeaveArchive($conn);
      break;
    case 'unarchiveAllLeaves':
      echo auditTransaction($conn, 'leaves.unarchiveAllLeaves', unarchiveAllLeaves($conn), $json);
      break;
    default:
      echo json_encode([]);
  }

  /**
   * GET RECENT LEAVE REQUESTS
   * Retrieves latest 20 leave requests with employee and approver details
   * Shows all statuses ordered by creation date
   */
  function listRecent($conn){
    $sql = "SELECT l.*, e.first_name, e.last_name,
                   CASE WHEN l.status = 'approved' THEN COALESCE(l.decision_username, u1.username) END AS approved_by_username,
                   CASE WHEN l.status = 'rejected' THEN COALESCE(l.decision_username, u2.username) END AS rejected_by_username
            FROM tblleaves l
            INNER JOIN tblemployees e ON e.employee_id = l.employee_id
            LEFT JOIN (SELECT user_id, MAX(username) AS username FROM tblusers GROUP BY user_id HAVING COUNT(*) = 1) u1 ON u1.user_id = l.approved_by
            LEFT JOIN (SELECT user_id, MAX(username) AS username FROM tblusers GROUP BY user_id HAVING COUNT(*) = 1) u2 ON u2.user_id = l.rejected_by
            LEFT JOIN tblleave_archive a ON a.leave_id = l.leave_id
            WHERE a.leave_id IS NULL
            ORDER BY l.created_at DESC LIMIT 20";
    $stmt = $conn->prepare($sql);
    $stmt->execute();
    return json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
  }

  /**
   * GET PENDING LEAVE REQUESTS
   * Fetches all pending leave requests awaiting approval
   * Ordered by submission date for processing priority
   */
  function listPending($conn){
    $sql = "SELECT l.*, e.first_name, e.last_name FROM tblleaves l
            INNER JOIN tblemployees e ON e.employee_id = l.employee_id
            WHERE l.status = 'pending'
            ORDER BY l.created_at ASC";
    $stmt = $conn->prepare($sql);
    $stmt->execute();
    return json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
  }

  /**
   * GET APPROVED LEAVE REQUESTS
   * Retrieves approved leaves with optional date range filtering
   * Supports overlap detection for scheduling conflicts
   */
  function listApproved($conn){
    // Optionally accept overlap filter by a specific date or date range
    $start = isset($_GET['start_date']) ? $_GET['start_date'] : null;
    $end = isset($_GET['end_date']) ? $_GET['end_date'] : null;
    if ($start && !$end) { $end = $start; }

    if ($start && $end) {
      // Overlap condition: leave where (start_date <= end) AND (end_date >= start)
      $sql = "SELECT l.*, e.first_name, e.last_name, e.position
              FROM tblleaves l
              INNER JOIN tblemployees e ON e.employee_id = l.employee_id
              WHERE l.status = 'approved' AND l.start_date <= :end AND l.end_date >= :start
              ORDER BY l.start_date DESC, l.end_date DESC, l.created_at DESC";
      $stmt = $conn->prepare($sql);
      $stmt->bindParam(':start', $start);
      $stmt->bindParam(':end', $end);
      $stmt->execute();
      return json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
    }

    $sql = "SELECT l.*, e.first_name, e.last_name, e.position
            FROM tblleaves l
            INNER JOIN tblemployees e ON e.employee_id = l.employee_id
            WHERE l.status = 'approved'
            ORDER BY l.start_date DESC, l.end_date DESC, l.created_at DESC";
    $stmt = $conn->prepare($sql);
    $stmt->execute();
    return json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
  }

  /**
   * SUBMIT NEW LEAVE REQUEST
   * Creates leave request with automatic employee ID resolution
   * Validates leave type against system configurations
   */
  function leaveToday(): string {
    return (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
  }

  function pastLeaveError(): string {
    http_response_code(409);
    return json_encode(['success' => 0, 'message' => 'Leave requests that started before today cannot be changed.']);
  }

  function leaveBalanceAdmins(): bool {
    return isset($_SESSION['user_id']) && in_array($_SESSION['role'] ?? '', ['admin', 'hr'], true);
  }

  function ensureLeaveBalanceResets(PDO $conn): void {
    if (!$conn->query("SHOW TABLES LIKE 'tblleave_balance_resets'")->fetchColumn()) {
      $conn->exec(file_get_contents(__DIR__ . '/../migrations/leave-balance-reset.sql'));
    }
    if (!$conn->query("SHOW TABLES LIKE 'tblleave_balance_adjustments'")->fetchColumn()) {
      $conn->exec(file_get_contents(__DIR__ . '/../migrations/leave-balance-adjustments.sql'));
    }
  }

  function readLeaveBalances(PDO $conn, ?int $employeeId, bool $raw = false): array {
    $where = $employeeId === null ? '' : 'WHERE e.employee_id = :employee_id';
    $query = $conn->prepare("SELECT e.employee_id, e.first_name, e.last_name, e.department, r.reset_at,
        5 + COALESCE(a.vacation_delta, 0) - COALESCE(SUM(CASE WHEN LOWER(TRIM(l.leave_type)) IN ('vacation', 'vacation leave') THEN DATEDIFF(l.end_date, l.start_date) + 1 END), 0) AS remainingVacation,
        5 + COALESCE(a.sick_delta, 0) - COALESCE(SUM(CASE WHEN LOWER(TRIM(l.leave_type)) IN ('sick', 'sick leave') THEN DATEDIFF(l.end_date, l.start_date) + 1 END), 0) AS remainingSick,
        1 + COALESCE(a.birthday_delta, 0) - COALESCE(SUM(CASE WHEN LOWER(TRIM(l.leave_type)) IN ('birthday', 'birthday leave') THEN DATEDIFF(l.end_date, l.start_date) + 1 END), 0) AS remainingBirthday
      FROM tblemployees e
      LEFT JOIN tblleave_balance_resets r ON r.employee_id = e.employee_id
      LEFT JOIN tblleave_balance_adjustments a ON a.employee_id = e.employee_id
      LEFT JOIN tblleaves l ON l.employee_id = e.employee_id AND l.status IN ('pending', 'approved')
        AND l.end_date >= l.start_date
        AND (r.employee_id IS NULL OR l.leave_id > r.through_leave_id OR l.status = 'pending' OR l.approved_at >= r.reset_at)
      $where
      GROUP BY e.employee_id, e.first_name, e.last_name, e.department, r.reset_at, a.vacation_delta, a.sick_delta, a.birthday_delta
      ORDER BY e.last_name, e.first_name, e.employee_id");
    $query->execute($employeeId === null ? [] : ['employee_id' => $employeeId]);
    return array_map(function ($row) use ($raw) {
      foreach (['remainingVacation', 'remainingSick', 'remainingBirthday'] as $key) {
        $row[$key] = $raw ? (int)$row[$key] : max(0, (int)$row[$key]);
      }
      return $row;
    }, $query->fetchAll(PDO::FETCH_ASSOC));
  }

  function leaveBalanceResponse(PDO $conn, bool $list): string {
    $employeeId = (int)($_SESSION['employee_id'] ?? 0);
    if ($list ? !leaveBalanceAdmins() : (!isset($_SESSION['user_id']) || $employeeId <= 0)) {
      http_response_code(403);
      return json_encode(['success' => 0, 'message' => 'You do not have access to these leave balances.']);
    }
    ensureLeaveBalanceResets($conn);
    $rows = readLeaveBalances($conn, $list ? null : $employeeId);
    return json_encode($list ? $rows : ($rows[0] ?? null));
  }

  function changeLeaveBalance(PDO $conn, string $json, string $operation): string {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !leaveBalanceAdmins()) {
      http_response_code(403);
      return json_encode(['success' => 0, 'message' => 'Only Admin and HR can change leave balances.']);
    }
    $data = json_decode($json, true);
    $all = $operation === 'all';
    $employeeId = $all ? null : filter_var($data['employee_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$all && ($employeeId === false || $employeeId <= 0)) {
      http_response_code(422);
      return json_encode(['success' => 0, 'message' => 'Select an employee.']);
    }
    $requested = [];
    if ($operation === 'edit') {
      foreach (['remainingVacation', 'remainingSick', 'remainingBirthday'] as $key) {
        $days = filter_var($data[$key] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 3650]]);
        if ($days === false) {
          http_response_code(422);
          return json_encode(['success' => 0, 'message' => 'Enter whole numbers from 0 to 3650 days.']);
        }
        $requested[$key] = $days;
      }
    }
    $params = $all ? [] : [$employeeId];
    $where = $all ? '' : 'WHERE employee_id = ?';
    try {
      ensureLeaveBalanceResets($conn);
      $conn->beginTransaction();
      $employees = $conn->prepare("SELECT employee_id FROM tblemployees $where ORDER BY employee_id FOR UPDATE");
      $employees->execute($params);
      $ids = $employees->fetchAll(PDO::FETCH_COLUMN);
      if (!$all && !$ids) {
        $conn->rollBack();
        http_response_code(404);
        return json_encode(['success' => 0, 'message' => 'Employee not found.']);
      }
      if ($operation === 'edit') {
        $current = readLeaveBalances($conn, $employeeId, true)[0];
        $adjustment = $conn->prepare('INSERT INTO tblleave_balance_adjustments (employee_id, vacation_delta, sick_delta, birthday_delta)
          VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE
          vacation_delta = vacation_delta + VALUES(vacation_delta), sick_delta = sick_delta + VALUES(sick_delta),
          birthday_delta = birthday_delta + VALUES(birthday_delta)');
        $adjustment->execute([
          $employeeId, $requested['remainingVacation'] - $current['remainingVacation'],
          $requested['remainingSick'] - $current['remainingSick'], $requested['remainingBirthday'] - $current['remainingBirthday']
        ]);
      } else {
        $scope = $all ? '' : 'WHERE e.employee_id = ?';
        $reset = $conn->prepare("INSERT INTO tblleave_balance_resets (employee_id, through_leave_id, reset_at)
          SELECT e.employee_id, COALESCE(MAX(l.leave_id), 0), NOW()
          FROM tblemployees e LEFT JOIN tblleaves l ON l.employee_id = e.employee_id
          $scope GROUP BY e.employee_id
          ON DUPLICATE KEY UPDATE through_leave_id = VALUES(through_leave_id), reset_at = VALUES(reset_at)");
        $reset->execute($params);
        $conn->prepare("DELETE FROM tblleave_balance_adjustments $where")->execute($params);
      }
      $balances = readLeaveBalances($conn, $employeeId);
      $conn->commit();
      return json_encode(['success' => 1, 'succeeded' => count($ids), 'balances' => $all ? $balances : $balances[0]]);
    } catch (Throwable $error) {
      if ($conn->inTransaction()) $conn->rollBack();
      error_log('Leave balance change failed: ' . $error->getMessage());
      http_response_code(500);
      return json_encode(['success' => 0, 'message' => 'Could not save the leave balance changes.']);
    }
  }

  function parseLeaveDate($value): ?DateTimeImmutable {
    if (!is_string($value) || !preg_match('/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/D', $value)) return null;
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('UTC'));
    return $date && $date->format('Y-m-d') === $value ? $date : null;
  }

  function requestLeave($conn, $json){
    $data = json_decode($json, true);
    $employee_id = isset($data['employee_id']) ? intval($data['employee_id']) : 0;
    if ($employee_id <= 0 && isset($_SESSION['employee_id'])) {
      $employee_id = (int)$_SESSION['employee_id'];
    }
    if ($employee_id <= 0 && isset($_SESSION['user_id'])){
      // Fallback: derive employee_id from logged-in user
      $u = $conn->prepare('SELECT employee_id FROM tblusers WHERE user_id = :id LIMIT 1');
      $u->bindParam(':id', $_SESSION['user_id'], PDO::PARAM_INT);
      $u->execute();
      $row = $u->fetch(PDO::FETCH_ASSOC);
      if ($row && intval($row['employee_id']) > 0){ $employee_id = intval($row['employee_id']); }
    }
    if ($employee_id <= 0){
      return json_encode(['success' => 0, 'message' => 'No employee mapping']);
    }
    if (($_SESSION['role'] ?? '') === 'employee' && (int)($_SESSION['employee_id'] ?? 0) !== $employee_id) {
      http_response_code(403);
      return json_encode(['success' => 0, 'message' => 'You can only file leave for your own employee record.']);
    }
    $start = parseLeaveDate($data['start_date'] ?? null);
    $end = parseLeaveDate($data['end_date'] ?? null);
    if (!$start || !$end || $end < $start) {
      http_response_code(422);
      return json_encode(['success' => 0, 'message' => 'Enter valid leave dates with the end date on or after the start date.']);
    }
    if ($start->format('Y-m-d') < leaveToday()) {
      http_response_code(422);
      return json_encode(['success' => 0, 'message' => 'Leave must start today or later.']);
    }

    $requestedType = (string)($data['leave_type'] ?? '');
    $leaveType = normalizeLeaveType($conn, $requestedType, 'vacation');
    if (!employeeCanRequestLeaveType($conn, $employee_id, $requestedType) ||
        ($leaveType !== $requestedType && !employeeCanRequestLeaveType($conn, $employee_id, $leaveType))) {
      http_response_code(422);
      return json_encode(['success' => 0, 'message' => 'This leave type is unavailable for the selected employee.']);
    }
    try { ensureLeaveTypeColumnsAreVarchar($conn); } catch (Exception $e) {}
    $manualId = leaveNotificationsNeedManualId($conn);
    $locked = false;
    try {
      ensureLeaveBalanceResets($conn);
      if ($manualId) {
        $locked = (int)$conn->query("SELECT GET_LOCK('unitop_leave_notification_id', 5)")->fetchColumn() === 1;
        if (!$locked) throw new RuntimeException('Notification ID lock unavailable');
      }
      $conn->beginTransaction();
      $employeeQuery = $conn->prepare('SELECT first_name, last_name, LOWER(TRIM(department)) AS department FROM tblemployees WHERE employee_id = :id LIMIT 1 FOR UPDATE');
      $employeeQuery->execute(['id' => $employee_id]);
      $employee = $employeeQuery->fetch(PDO::FETCH_ASSOC);
      if (!$employee) throw new RuntimeException('Employee record not found');
      $balanceKey = match (strtolower(trim($leaveType))) {
        'vacation', 'vacation leave' => 'remainingVacation',
        'sick', 'sick leave' => 'remainingSick',
        'birthday', 'birthday leave' => 'remainingBirthday',
        default => null
      };
      if ($balanceKey !== null) {
        $remaining = readLeaveBalances($conn, $employee_id)[0][$balanceKey];
        if ($start->diff($end)->days + 1 > $remaining) {
          $conn->rollBack();
          http_response_code(422);
          return json_encode(['success' => 0, 'message' => "This leave type has $remaining day(s) remaining."]);
        }
      }

      $stmt = $conn->prepare("INSERT INTO tblleaves (employee_id, start_date, end_date, reason, leave_type, status)
        VALUES (:eid, :start, :end, :reason, :type, 'pending')");
      $stmt->execute([
        'eid' => $employee_id, 'start' => $data['start_date'], 'end' => $data['end_date'],
        'reason' => $data['reason'] ?? null, 'type' => $leaveType
      ]);

      $name = trim($employee['first_name'] . ' ' . $employee['last_name']);
      $range = $data['start_date'] === $data['end_date'] ? $data['start_date'] : $data['start_date'] . ' to ' . $data['end_date'];
      $message = "$name filed a leave request ($range).";
      $recipients = leaveReviewerUsernames($conn, $employee['department'] ?? '', $employee_id);
      insertLeaveNotifications($conn, $manualId, $employee_id, 'leave_request', $_SESSION['user_id'] ?? null,
        array_fill_keys($recipients, $message));
      $conn->commit();
      return json_encode(['success' => 1]);
    } catch (Throwable $error) {
      if ($conn->inTransaction()) $conn->rollBack();
      error_log('Leave submission failed: ' . $error->getMessage());
      http_response_code(500);
      return json_encode(['success' => 0, 'message' => 'Could not submit the leave request. Please try again.']);
    } finally {
      if ($locked) $conn->query("SELECT RELEASE_LOCK('unitop_leave_notification_id')");
    }
  }

  function leaveReviewerUsernames(PDO $conn, string $department, int $employeeId): array {
    $reviewers = $conn->prepare("SELECT DISTINCT u.username FROM tblusers u
      LEFT JOIN tblemployees e ON e.employee_id = u.employee_id
      WHERE u.role IN ('admin', 'hr') OR (u.role = 'manager' AND LOWER(TRIM(e.department)) = :department AND TRIM(e.department) <> '' AND u.employee_id <> :owner)");
    $reviewers->execute(['department' => $department, 'owner' => $employeeId]);
    return $reviewers->fetchAll(PDO::FETCH_COLUMN);
  }

  function leaveNotificationsNeedManualId(PDO $conn): bool {
    $column = $conn->query("SHOW COLUMNS FROM tblnotifications LIKE 'id'")->fetch(PDO::FETCH_ASSOC);
    return !str_contains($column['Extra'] ?? '', 'auto_increment');
  }

  function insertLeaveNotifications(PDO $conn, bool $manualId, int $employeeId, string $type, ?int $actor, array $messages): void {
    if (!$messages) return;
    $notification = $conn->prepare($manualId
      ? 'INSERT INTO tblnotifications (id, employee_id, message, type, actor_user_id, recipient_username) VALUES (:nid, :eid, :message, :type, (SELECT user_id FROM tblusers WHERE user_id = :actor LIMIT 1), :recipient)'
      : 'INSERT INTO tblnotifications (employee_id, message, type, actor_user_id, recipient_username) VALUES (:eid, :message, :type, (SELECT user_id FROM tblusers WHERE user_id = :actor LIMIT 1), :recipient)');
    $nextId = $manualId ? (int)$conn->query('SELECT COALESCE(MAX(id), 0) + 1 FROM tblnotifications')->fetchColumn() : null;
    foreach ($messages as $recipient => $message) {
      $params = ['eid' => $employeeId, 'message' => mb_substr($message, 0, 255), 'type' => $type, 'actor' => $actor, 'recipient' => $recipient === '' ? null : (string)$recipient];
      if ($manualId) $params['nid'] = $nextId++;
      $notification->execute($params);
    }
  }

  /**
   * GET EMPLOYEE LEAVE HISTORY
   * Retrieves leave records for specific employee
   * Includes approval/rejection details and actor information
   */
  function listByEmployee($conn){
    $employee_id = isset($_GET['employee_id']) ? intval($_GET['employee_id']) : 0;
    if ($employee_id <= 0) return json_encode([]);
    $sql = "SELECT l.*, CASE WHEN l.status = 'approved' THEN COALESCE(l.decision_username, u1.username) END AS approved_by_username, CASE WHEN l.status = 'rejected' THEN COALESCE(l.decision_username, u2.username) END AS rejected_by_username FROM tblleaves l
            LEFT JOIN (SELECT user_id, MAX(username) AS username FROM tblusers GROUP BY user_id HAVING COUNT(*) = 1) u1 ON u1.user_id = l.approved_by
            LEFT JOIN (SELECT user_id, MAX(username) AS username FROM tblusers GROUP BY user_id HAVING COUNT(*) = 1) u2 ON u2.user_id = l.rejected_by
            WHERE l.employee_id = :eid
            ORDER BY l.created_at DESC LIMIT 50";
    $stmt = $conn->prepare($sql);
    $stmt->bindParam(':eid', $employee_id, PDO::PARAM_INT);
    $stmt->execute();
    return json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
  }

  /**
   * UPDATE LEAVE REQUEST STATUS
   * Approves or rejects leave requests with audit trail
   * Creates notifications and attendance records for approved leaves
   */
  function setStatus($conn, $json, $status) {
    $data = json_decode($json, true);
    $id = filter_var($data['leave_id'] ?? null, FILTER_VALIDATE_INT);
    $note = trim((string)($data['note'] ?? ''));
    $username = trim((string)($_SESSION['username'] ?? ''));
    $role = $_SESSION['role'] ?? '';
    $actor = $_SESSION['user_id'] ?? null;
    if ($actor === null || $username === '' || !in_array($role, ['admin', 'hr', 'manager'], true)) {
      http_response_code(403);
      return json_encode(['success' => 0, 'message' => 'You do not have permission to decide this leave request.']);
    }
    if ($id === false || $id < 0) {
      http_response_code(422);
      return json_encode(['success' => 0, 'message' => 'Select a valid leave request.']);
    }

    $manualId = leaveNotificationsNeedManualId($conn);
    $locked = false;
    try {
      if ($manualId) {
        $locked = (int)$conn->query("SELECT GET_LOCK('unitop_leave_notification_id', 5)")->fetchColumn() === 1;
        if (!$locked) throw new RuntimeException('Notification ID lock unavailable');
      }
      $conn->beginTransaction();
      $query = $conn->prepare('SELECT l.*, e.first_name, e.last_name, LOWER(TRIM(e.department)) AS department
        FROM tblleaves l JOIN tblemployees e ON e.employee_id = l.employee_id WHERE l.leave_id = :id LIMIT 2 FOR UPDATE');
      $query->execute(['id' => $id]);
      $matches = $query->fetchAll(PDO::FETCH_ASSOC);
      if (count($matches) !== 1 || $matches[0]['status'] !== 'pending') {
        $conn->rollBack();
        http_response_code(409);
        return json_encode(['success' => 0, 'message' => 'This request is no longer pending or could not be uniquely identified.']);
      }
      $leave = $matches[0];
      $employeeId = (int)$leave['employee_id'];
      $department = $leave['department'] ?? '';
      $recipients = leaveReviewerUsernames($conn, $department, $employeeId);
      if (!in_array($username, $recipients, true) || ($role === 'manager' && (int)($_SESSION['employee_id'] ?? 0) === $employeeId)) {
        $conn->rollBack();
        http_response_code(403);
        return json_encode(['success' => 0, 'message' => 'You do not have access to decide this leave request.']);
      }

      if ($leave['start_date'] < leaveToday()) {
        $conn->rollBack();
        return pastLeaveError();
      }

      $decision = $status === 'approved'
        ? 'approved_by = :actor, approved_at = NOW(), rejected_by = NULL, rejected_at = NULL'
        : 'rejected_by = :actor, rejected_at = NOW(), approved_by = NULL, approved_at = NULL';
      $update = $conn->prepare("UPDATE tblleaves SET status = :status, decision_username = :username, $decision WHERE leave_id = :id AND status = 'pending'");
      $update->execute(['status' => $status, 'username' => $username, 'actor' => $actor, 'id' => $id]);
      if ($update->rowCount() !== 1) throw new RuntimeException('Leave decision did not update one request');

      $employeeName = trim($leave['first_name'] . ' ' . $leave['last_name']);
      $type = 'leave_' . $status;
      $dateRange = $leave['start_date'] === $leave['end_date'] ? $leave['start_date'] : $leave['start_date'] . ' to ' . $leave['end_date'];
      $suffix = " ($dateRange) was $status by $username.";
      $messages = array_fill_keys($recipients, "$employeeName's leave request" . $suffix);
      $messages[''] = 'Your leave request' . $suffix . ($note !== '' ? ' Reviewer note: ' . $note : '');
      insertLeaveNotifications($conn, $manualId, $employeeId, $type, $actor, $messages);

      if ($status === 'approved') {
        $period = new DatePeriod(new DateTimeImmutable($leave['start_date']), new DateInterval('P1D'), (new DateTimeImmutable($leave['end_date']))->modify('+1 day'));
        $attendance = $conn->prepare("INSERT INTO tblattendance (employee_id, attendance_date, status, remarks)
          VALUES (:eid, :day, 'leave', 'Leave approved')
          ON DUPLICATE KEY UPDATE attendance_id = attendance_id");
        foreach ($period as $day) $attendance->execute(['eid' => $employeeId, 'day' => $day->format('Y-m-d')]);
      }
      $conn->commit();
      return json_encode(1);
    } catch (Throwable $error) {
      if ($conn->inTransaction()) $conn->rollBack();
      error_log('Leave decision failed: ' . $error->getMessage());
      http_response_code(500);
      return json_encode(['success' => 0, 'message' => 'Could not save the leave decision. Please try again.']);
    } finally {
      if ($locked) $conn->query("SELECT RELEASE_LOCK('unitop_leave_notification_id')");
    }
  }

  function cancelLeave($conn, $json){
    $data = json_decode($json, true);
    $leave_id = isset($data['leave_id']) ? (int)$data['leave_id'] : 0;
    if (!$leave_id) return json_encode(0);

    // Verify ownership and pending status
    $check = $conn->prepare('SELECT employee_id, status, start_date, end_date FROM tblleaves WHERE leave_id = :id LIMIT 1');
    $check->bindParam(':id', $leave_id, PDO::PARAM_INT);
    $check->execute();
    $row = $check->fetch(PDO::FETCH_ASSOC);
    if (!$row) { http_response_code(404); return json_encode(0); }
    if (strtolower($row['status']) !== 'pending') { http_response_code(403); return json_encode(0); }

    // Ensure the actor is the owner (if session has employee_id)
    if (isset($_SESSION['user_id'])) {
      $u = $conn->prepare('SELECT employee_id FROM tblusers WHERE user_id = :id LIMIT 1');
      $u->bindParam(':id', $_SESSION['user_id'], PDO::PARAM_INT);
      $u->execute();
      $urow = $u->fetch(PDO::FETCH_ASSOC);
      if ($urow && intval($urow['employee_id']) > 0 && intval($urow['employee_id']) !== intval($row['employee_id'])) {
        http_response_code(403);
        return json_encode(0);
      }
    }

    $today = leaveToday();
    if ($row['start_date'] < $today) return pastLeaveError();

    $sql = "UPDATE tblleaves
            SET status = 'rejected', rejected_by = NULL, rejected_at = NOW(),
                approved_by = NULL, approved_at = NULL
            WHERE leave_id = :id AND status = 'pending' AND start_date >= :today";
    $stmt = $conn->prepare($sql);
    $stmt->bindParam(':id', $leave_id, PDO::PARAM_INT);
    $stmt->bindValue(':today', $today);
    $ok = $stmt->execute() && $stmt->rowCount() === 1;

    // Notify employee and broadcast to managers and HR about the self-cancellation; also log cancellation
    try {
      if ($ok) {
        $eid = (int)$row['employee_id'];
        $actor = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : null;
        $reason = isset($data['reason']) ? trim($data['reason']) : '';

        // 1) Log cancellation details for audit
        try {
          $legacyEmployeeColumn = $conn->query("SHOW COLUMNS FROM tblleave_cancellations LIKE 'employee_id'")->fetchColumn();
          $insCancel = $conn->prepare($legacyEmployeeColumn
            ? 'INSERT INTO tblleave_cancellations(leave_id, employee_id, cancelled_by_user_id, reason) VALUES(:lid, :eid, :actor, :reason)'
            : 'INSERT INTO tblleave_cancellations(leave_id, cancelled_by_user_id, reason) VALUES(:lid, :actor, :reason)');
          $insCancel->bindParam(':lid', $leave_id, PDO::PARAM_INT);
          if ($legacyEmployeeColumn) $insCancel->bindParam(':eid', $eid, PDO::PARAM_INT);
          if ($actor !== null) { $insCancel->bindParam(':actor', $actor, PDO::PARAM_INT); } else { $null = null; $insCancel->bindParam(':actor', $null, PDO::PARAM_NULL); }
          $insCancel->bindParam(':reason', $reason);
          $insCancel->execute();
        } catch (Exception $e) { /* ignore logging errors */ }

        // 2) Notify the employee
        if ($eid > 0) {
          $msg = 'You cancelled your leave request';
          if ($reason !== '') { $msg .= ' — Reason: ' . $reason; }
          $ins = $conn->prepare('INSERT INTO tblnotifications(employee_id, message, type, actor_user_id) VALUES(:eid, :msg, :type, :actor)');
          $type = 'cancelled';
          $ins->bindParam(':eid', $eid, PDO::PARAM_INT);
          $ins->bindParam(':msg', $msg);
          $ins->bindParam(':type', $type);
          if ($actor !== null) { $ins->bindParam(':actor', $actor, PDO::PARAM_INT); } else { $null = null; $ins->bindParam(':actor', $null, PDO::PARAM_NULL); }
          $ins->execute();
        }

        // 3) Broadcast to all HR and Manager users (with mapped employee_id)
        try {
          $recipients = $conn->prepare("SELECT employee_id FROM tblusers WHERE role IN ('hr','manager') AND employee_id IS NOT NULL");
          $recipients->execute();
          $rows = $recipients->fetchAll(PDO::FETCH_ASSOC);
          if ($rows) {
            // Compose a descriptive message including employee name and date range
            $empName = '';
            try {
              $einfo = $conn->prepare('SELECT first_name, last_name FROM tblemployees WHERE employee_id = :eid LIMIT 1');
              $einfo->bindParam(':eid', $eid, PDO::PARAM_INT);
              $einfo->execute();
              $erow = $einfo->fetch(PDO::FETCH_ASSOC);
              if ($erow) { $empName = trim(((isset($erow['first_name']) ? $erow['first_name'] : '') . ' ' . (isset($erow['last_name']) ? $erow['last_name'] : ''))); }
            } catch (Exception $e) { /* ignore */ }
            $dates = '';
            if (!empty($row['start_date']) && !empty($row['end_date'])) { $dates = $row['start_date'] . ' → ' . $row['end_date']; }
            $m = ($empName !== '' ? $empName : ('Employee #' . $eid)) . ' cancelled a leave request' . ($dates ? ' (' . $dates . ')' : '');
            if ($reason !== '') { $m .= ' — Reason: ' . $reason; }

            foreach ($rows as $r) {
              $rid = (int)$r['employee_id'];
              if ($rid <= 0) continue;
              $ins2 = $conn->prepare('INSERT INTO tblnotifications(employee_id, message, type, actor_user_id) VALUES(:eid, :msg, :type, :actor)');
              $ntype = 'leave_cancelled';
              $ins2->bindParam(':eid', $rid, PDO::PARAM_INT);
              $ins2->bindParam(':msg', $m);
              $ins2->bindParam(':type', $ntype);
              if ($actor !== null) { $ins2->bindParam(':actor', $actor, PDO::PARAM_INT); } else { $null = null; $ins2->bindParam(':actor', $null, PDO::PARAM_NULL); }
              $ins2->execute();
            }
          }
        } catch (Exception $e) { /* ignore broadcast errors */ }
      }
    } catch (Exception $e) { /* ignore notification errors */ }

    return json_encode($ok ? 1 : 0);
  }

  function updateLeave($conn, $json){
    $data = json_decode($json, true);
    $leave_id = isset($data['leave_id']) ? (int)$data['leave_id'] : 0;
    $start = isset($data['start_date']) ? $data['start_date'] : null;
    $end = isset($data['end_date']) ? $data['end_date'] : null;
    $reason = isset($data['reason']) ? $data['reason'] : '';
    $leaveType = isset($data['leave_type']) ? strtolower(trim($data['leave_type'])) : '';

    if (!$leave_id || !$start || !$end) { http_response_code(400); return json_encode(['success' => 0, 'message' => 'Missing parameters']); }

    // Only allow update if status is pending and (optionally) owned by employee in session
    $check = $conn->prepare('SELECT employee_id, status, leave_type, start_date FROM tblleaves WHERE leave_id = :id');
    $check->bindParam(':id', $leave_id, PDO::PARAM_INT);
    $check->execute();
    $row = $check->fetch(PDO::FETCH_ASSOC);
    if (!$row) { http_response_code(404); return json_encode(['success' => 0, 'message' => 'Leave not found']); }
    if (strtolower($row['status']) !== 'pending') { http_response_code(403); return json_encode(['success' => 0, 'message' => 'Only pending requests can be edited']); }

    if (isset($_SESSION['user_id'])) {
      $u = $conn->prepare('SELECT employee_id FROM tblusers WHERE user_id = :id LIMIT 1');
      $u->bindParam(':id', $_SESSION['user_id'], PDO::PARAM_INT);
      $u->execute();
      $urow = $u->fetch(PDO::FETCH_ASSOC);
      if ($urow && intval($urow['employee_id']) > 0 && intval($urow['employee_id']) !== intval($row['employee_id'])) {
        http_response_code(403);
        return json_encode(['success' => 0, 'message' => 'Not allowed']);
      }
    }

    $today = leaveToday();
    if ($row['start_date'] < $today) return pastLeaveError();
    if (!is_string($start) || !preg_match('/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/D', $start) || $start < $today) {
      http_response_code(422);
      return json_encode(['success' => 0, 'message' => 'Leave must start today or later.']);
    }

    $requestedType = $leaveType;
    $leaveType = normalizeLeaveType($conn, $requestedType, $row['leave_type']);
    if (($requestedType !== '' && $requestedType !== $row['leave_type'] &&
        !employeeCanRequestLeaveType($conn, (int)$row['employee_id'], $requestedType)) ||
        ($leaveType !== $row['leave_type'] && !employeeCanRequestLeaveType($conn, (int)$row['employee_id'], $leaveType))) {
      http_response_code(422);
      return json_encode(['success' => 0, 'message' => 'This leave type is unavailable for the selected employee.']);
    }

    // Ensure schema supports dynamic leave types (convert ENUM -> VARCHAR if needed)
    try { ensureLeaveTypeColumnsAreVarchar($conn); } catch (Exception $e) {}

    $sql = "UPDATE tblleaves SET start_date = :start, end_date = :end, reason = :reason, leave_type = :type WHERE leave_id = :id AND status = 'pending' AND start_date >= :today";
    $stmt = $conn->prepare($sql);
    $stmt->bindValue(':today', $today);
    $stmt->bindParam(':start', $start);
    $stmt->bindParam(':end', $end);
    $stmt->bindParam(':reason', $reason);
    $stmt->bindParam(':type', $leaveType);
    $stmt->bindParam(':id', $leave_id, PDO::PARAM_INT);
    try {
      $ok = $stmt->execute();
    } catch (PDOException $e) {
      try { ensureLeaveTypeColumnsAreVarchar($conn); } catch (Exception $e2) {}
      try { $ok = $stmt->execute(); } catch (PDOException $e3) { $ok = false; }
    }

    return json_encode(['success' => $ok ? 1 : 0]);
  }

  function getAllowedLeaveTypes($conn) {
    try {
      $stmt = $conn->query("SELECT name FROM tblleave_types WHERE is_active = 1");
      $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
      $names = [];
      foreach ($rows as $r) { $names[] = strtolower(trim($r['name'])); }
      if (empty($names)) { $names = ['vacation','sick leave','birthday leave','deductible against pay','maternity','paternity']; }
      return $names;
    } catch (Exception $e) {
      return ['vacation','sick leave','birthday leave','deductible against pay','maternity','paternity'];
    }
  }

  function normalizeLeaveType($conn, $input, $default) {
    $val = strtolower(trim((string)$input));
    $allowed = getAllowedLeaveTypes($conn);
    if (in_array($val, $allowed, true)) return $val;
    return $default;
  }
  
  // Ensure leave_type columns accept dynamic values by converting ENUM to VARCHAR if needed
  function ensureLeaveTypeColumnsAreVarchar($conn){
    try {
      $stmt = $conn->prepare("SHOW COLUMNS FROM `tblleaves` LIKE 'leave_type'");
      $stmt->execute();
      $row = $stmt->fetch(PDO::FETCH_ASSOC);
      if ($row && isset($row['Type']) && stripos($row['Type'], 'enum(') === 0) {
        $conn->exec("ALTER TABLE `tblleaves` MODIFY `leave_type` VARCHAR(100) NOT NULL");
      }
    } catch (Exception $e) {}
    try {
      $stmt = $conn->prepare("SHOW COLUMNS FROM `tblleave_archive` LIKE 'leave_type'");
      $stmt->execute();
      $row = $stmt->fetch(PDO::FETCH_ASSOC);
      if ($row && isset($row['Type']) && stripos($row['Type'], 'enum(') === 0) {
        $conn->exec("ALTER TABLE `tblleave_archive` MODIFY `leave_type` VARCHAR(100) NOT NULL");
      }
    } catch (Exception $e) {}
  }
  /**
   * ARCHIVE LEAVE REQUESTS (BULK)
   * Inserts matching leave rows into tblleave_archive; skips duplicates
   */
  function archiveLeaveBulk($conn, $json){
    try {
      $data = json_decode($json, true);
      $ids = isset($data['leave_ids']) && is_array($data['leave_ids']) ? $data['leave_ids'] : [];
      $reason = isset($data['reason']) ? trim($data['reason']) : '';
      $archivedBy = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : null;
      $succeeded = 0; $skipped = 0; $failed = 0;
      $sel = $conn->prepare('SELECT * FROM tblleaves WHERE leave_id = :id LIMIT 1');
      $chk = $conn->prepare('SELECT COUNT(*) FROM tblleave_archive WHERE leave_id = :id');
      $ins = $conn->prepare('INSERT INTO tblleave_archive (leave_id, employee_id, start_date, end_date, reason, leave_type, status, approved_by, approved_at, rejected_by, rejected_at, created_at, archived_reason, archived_by, archived_at) VALUES (:leave_id, :employee_id, :start_date, :end_date, :reason, :leave_type, :status, :approved_by, :approved_at, :rejected_by, :rejected_at, :created_at, :archived_reason, :archived_by, NOW())');
      foreach ($ids as $rawId){
        $id = (int)$rawId; if ($id <= 0) { $failed++; continue; }
        try {
          $sel->bindParam(':id', $id, PDO::PARAM_INT);
          $sel->execute();
          $row = $sel->fetch(PDO::FETCH_ASSOC);
          if (!$row) { $failed++; continue; }
          $chk->bindParam(':id', $id, PDO::PARAM_INT);
          $chk->execute();
          $exists = ((int)$chk->fetchColumn()) > 0;
          if ($exists) { $skipped++; continue; }
          $ins->bindValue(':leave_id', $id, PDO::PARAM_INT);
          $ins->bindValue(':employee_id', (int)$row['employee_id'], PDO::PARAM_INT);
          $ins->bindValue(':start_date', $row['start_date']);
          $ins->bindValue(':end_date', $row['end_date']);
          $ins->bindValue(':reason', $row['reason']);
          $ins->bindValue(':leave_type', $row['leave_type']);
          $ins->bindValue(':status', $row['status']);
          if (!empty($row['approved_by'])) { $ins->bindValue(':approved_by', (int)$row['approved_by'], PDO::PARAM_INT); } else { $ins->bindValue(':approved_by', null, PDO::PARAM_NULL); }
          if (!empty($row['approved_at'])) { $ins->bindValue(':approved_at', $row['approved_at']); } else { $ins->bindValue(':approved_at', null, PDO::PARAM_NULL); }
          if (!empty($row['rejected_by'])) { $ins->bindValue(':rejected_by', (int)$row['rejected_by'], PDO::PARAM_INT); } else { $ins->bindValue(':rejected_by', null, PDO::PARAM_NULL); }
          if (!empty($row['rejected_at'])) { $ins->bindValue(':rejected_at', $row['rejected_at']); } else { $ins->bindValue(':rejected_at', null, PDO::PARAM_NULL); }
          if (!empty($row['created_at'])) { $ins->bindValue(':created_at', $row['created_at']); } else { $ins->bindValue(':created_at', null, PDO::PARAM_NULL); }
          if ($reason !== '') { $ins->bindValue(':archived_reason', $reason, PDO::PARAM_STR); } else { $ins->bindValue(':archived_reason', null, PDO::PARAM_NULL); }
          if ($archivedBy) { $ins->bindValue(':archived_by', $archivedBy, PDO::PARAM_INT); } else { $ins->bindValue(':archived_by', null, PDO::PARAM_NULL); }
          try {
            $ok = $ins->execute();
          } catch (PDOException $e) {
            try { ensureLeaveTypeColumnsAreVarchar($conn); } catch (Exception $e2) {}
            try { $ok = $ins->execute(); } catch (PDOException $e3) { $ok = false; }
          }
          if ($ok) $succeeded++; else $failed++;
        } catch (Exception $e) {
          $failed++;
        }
      }
      return json_encode(['succeeded' => $succeeded, 'skipped' => $skipped, 'failed' => $failed]);
    } catch (Exception $e) {
      return json_encode(['succeeded' => 0, 'skipped' => 0, 'failed' => 0, 'message' => 'Archive error: ' . $e->getMessage()]);
    }
  }

  /**
   * LIST ARCHIVED LEAVES
   */
  function listLeaveArchive($conn){
    try {
      $sql = "SELECT a.*, e.first_name, e.last_name, e.department FROM tblleave_archive a INNER JOIN tblemployees e ON e.employee_id = a.employee_id ORDER BY a.archived_at DESC, a.archive_id DESC";
      $stmt = $conn->prepare($sql);
      $stmt->execute();
      return json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
    } catch (Exception $e) { return json_encode([]); }
  }

  /**
   * UNARCHIVE ALL (CLEAR ARCHIVE TABLE)
   */
  function unarchiveAllLeaves($conn){
    try {
      $stmt = $conn->prepare('DELETE FROM tblleave_archive');
      $ok = $stmt->execute();
      return json_encode(['success' => $ok ? 1 : 0]);
    } catch (Exception $e) { return json_encode(['success' => 0]); }
  }
?>


