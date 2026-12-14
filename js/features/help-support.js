const guides = {
  admin: [
    ['Manage employee records', '#employees', 'Review employee details or use the Excel template to import new records.'],
    ['Review daily time records', '#attendance-records', 'Filter by employee or date range, then open View DTR.'],
    ['Change the portal appearance', '#settings', 'Open Appearance to choose the color used across the portal.']
  ],
  hr: [
    ['Manage employee records', '#employees', 'Review employee details or import new records from Excel.'],
    ['Review daily time records', '#attendance-records', 'Select the reporting period, then open View DTR for an employee.'],
    ['Review leave requests', '#leave-management', 'Check requests and their approval status.']
  ],
  manager: [
    ['Find department employees', '#employee', 'Open employee records for your department.'],
    ['Review team attendance', '#attendance', 'Filter attendance by date and status.'],
    ['Review leave approvals', '#leaves', 'Open a request and review its dates and status before taking action.']
  ],
  employee: [
    ['Check my attendance', '#attendance', 'Review your clock-in and clock-out records. Contact HR if a record is missing or incorrect.'],
    ['Manage my leave requests', '#requests', 'Submit a leave request or check the status of one you already filed.'],
    ['Find my payslips', '#payslips', 'Open or download a payslip for the relevant payroll period.']
  ]
};

export function wireHelpSupport(trigger) {
  if (!trigger || !Object.hasOwn(guides, trigger.dataset.helpRole)) return;
  const topics = guides[trigger.dataset.helpRole];
  let dialog;

  trigger.addEventListener('click', () => {
    if (dialog) return;

    dialog = document.createElement('dialog');
    dialog.className = 'help-dialog';
    dialog.setAttribute('aria-labelledby', 'help-dialog-title');
    dialog.innerHTML = `
      <header class="help-dialog-header">
        <div>
          <h2 id="help-dialog-title">Help &amp; Support</h2>
          <p class="help-description">Find the right page or see who to contact.</p>
        </div>
        <button type="button" data-close class="help-close" aria-label="Close Help and Support" autofocus>&times;</button>
      </header>
      <div class="help-dialog-body">
        <section aria-labelledby="help-tasks-title">
          <h3 id="help-tasks-title">Common tasks</h3>
          <ul class="help-task-list">
            ${topics.map(([title, href, description]) => `
              <li>
                <a href="${href}" class="help-task">
                  <span><strong>${title}</strong><span class="help-description">${description}</span></span>
                  <span class="help-arrow" aria-hidden="true">&rarr;</span>
                </a>
              </li>
            `).join('')}
          </ul>
        </section>
        <section aria-labelledby="help-contact-title">
          <h3 id="help-contact-title">Who to contact</h3>
          <dl class="help-contacts">
            <div><dt>Your HR team</dt><dd>Attendance corrections, leave requests, payroll, and employee records.</dd></div>
            <div><dt>Your system administrator</dt><dd>Sign-in problems, account access, and unexpected errors.</dd></div>
          </dl>
          <p class="help-description help-report-note">When reporting an issue, include the page name, the date, what you were doing, and any error message. Keep passwords and verification codes private.</p>
        </section>
      </div>`;

    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
      const link = event.target.closest('a[href^="#"]');
      if (link && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        dialog.close();
      }
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      dialog = undefined;
    }, { once: true });

    document.body.append(dialog);
    dialog.showModal();
  });
}
