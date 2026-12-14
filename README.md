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

## Private server configuration

Put `config.json` outside Apache's document root. XAMPP defaults to `C:/xampp/intro-private/config.json` for this project layout. For other layouts, set the server-side `INTRO_SERVER_CONFIG` environment variable to the file's absolute path. Grant read access to the PHP service account and restrict access for other users.

```json
{
  "database": {
    "host": "localhost",
    "name": "dbattendance",
    "user": "intro_app",
    "password": "<database account password>"
  },
  "mail": {
    "host": "smtp.gmail.com",
    "port": 587,
    "username": "<SMTP account>",
    "password": "<SMTP app password>",
    "from_email": "<sender address>",
    "from_name": "Unitop"
  }
}
```

Give the application account privileges only on its own database. The administrator backup restore feature also needs schema privileges in that database. The `mail` settings are required for email-based password resets.

Store private SQL backups in a `backups` directory beside `config.json`. The administrator backup screen uses that directory. Keep Apache's access rules enabled and verify that direct requests to SQL dumps, backup paths, and internal configuration endpoints return HTTP 403. Review equivalent deny rules when deploying behind a different web server.
