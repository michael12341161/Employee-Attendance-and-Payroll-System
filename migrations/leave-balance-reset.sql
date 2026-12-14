CREATE TABLE IF NOT EXISTS tblleave_balance_resets (
  employee_id INT NOT NULL PRIMARY KEY,
  through_leave_id INT NOT NULL,
  reset_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_leave_balance_reset_employee FOREIGN KEY (employee_id)
    REFERENCES tblemployees(employee_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
