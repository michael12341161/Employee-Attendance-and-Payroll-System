CREATE TABLE IF NOT EXISTS tblleave_balance_adjustments (
  employee_id INT NOT NULL PRIMARY KEY,
  vacation_delta INT NOT NULL,
  sick_delta INT NOT NULL,
  birthday_delta INT NOT NULL,
  CONSTRAINT fk_leave_balance_adjustment_employee FOREIGN KEY (employee_id)
    REFERENCES tblemployees(employee_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
