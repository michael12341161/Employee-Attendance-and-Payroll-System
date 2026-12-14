<?php

function getLeaveEmployeeGender(PDO $conn, int $employeeId): string {
  if ($employeeId <= 0) return '';
  $query = $conn->prepare('SELECT gender FROM tblemployees WHERE employee_id = :id LIMIT 1');
  $query->execute(['id' => $employeeId]);
  return strtolower(trim((string)$query->fetchColumn()));
}

function leaveTypeRequiredGender(string $leaveType): ?string {
  $name = preg_replace('/\s+/', ' ', strtolower(trim($leaveType)));
  return match ($name) {
    'maternity', 'maternity leave' => 'female',
    'paternity', 'paternity leave' => 'male',
    default => null
  };
}

function leaveTypeMatchesGender(string $leaveType, string $gender): bool {
  $required = leaveTypeRequiredGender($leaveType);
  return $required === null || $required === $gender;
}

function employeeCanRequestLeaveType(PDO $conn, int $employeeId, string $leaveType): bool {
  return leaveTypeRequiredGender($leaveType) === null
    || leaveTypeMatchesGender($leaveType, getLeaveEmployeeGender($conn, $employeeId));
}
