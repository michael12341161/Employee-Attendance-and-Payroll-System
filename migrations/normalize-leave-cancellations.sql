-- Run against the application schema on MariaDB 10.4+ after taking a backup.
-- A cancellation's employee is determined by its leave request.
DELIMITER //
BEGIN NOT ATOMIC
  IF EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tblleave_cancellations'
      AND COLUMN_NAME = 'employee_id'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM tblleave_cancellations c
      LEFT JOIN tblleaves l ON l.leave_id = c.leave_id
      WHERE l.leave_id IS NULL OR NOT (c.employee_id <=> l.employee_id)
    ) THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Resolve cancellation employee mismatches before running this migration';
    END IF;
    ALTER TABLE tblleave_cancellations
      DROP FOREIGN KEY IF EXISTS fk_lc_employee,
      DROP INDEX IF EXISTS fk_lc_employee,
      DROP COLUMN employee_id;
  END IF;
END//
DELIMITER ;
