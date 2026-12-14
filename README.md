# Employee Attendance and Payroll System

Open `http://localhost/intro/` with Apache running in XAMPP. The frontend uses plain HTML, CSS, and vanilla JavaScript. The browser loads ES modules directly.

| Path | Contents |
| --- | --- |
| `index.html`, `master/` | Login and role-based page entry points |
| `master/admin/views/`, `master/hr/views/` | HTML fragments for in-page sidebar routes |
| `js/pages/` | JavaScript entry points for individual pages |
| `js/features/` | Feature code for attendance, payroll, reports, and portal views |
| `js/shared/` | Shared API configuration, helpers, and portal UI scripts |
| `css/`, `images/` | Styles and visual assets |
| `api/` | PHP API endpoints |
| `database.sql`, `no_data_dabatase.sql`, `backups/` | Database imports and backups |
| `PHPMailer-master/` | Bundled mail library |

See the setup notes for [attendance deductions](docs/attendance-deductions.md), [the attendance scanner](docs/attendance-scanner.md), and [password reset](docs/password-reset.md).

## Database setup

Use `database.sql` for the schema with sample records, or `no_data_dabatase.sql` for the schema with lookup and configuration defaults. Import into a fresh database. For an existing installation, back it up and select its schema before running `migrations/normalize-leave-cancellations.sql`. The migration preserves cancellation records and stops if their stored employee IDs disagree with the associated leave requests.
