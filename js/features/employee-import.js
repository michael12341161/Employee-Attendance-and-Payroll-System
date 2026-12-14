import { baseApiUrl } from '../shared/api.js';

const fields = [
  'first_name', 'middle_name', 'last_name', 'date_of_birth', 'gender', 'email', 'phone',
  'address', 'department', 'position', 'basic_salary', 'salary_rate_type', 'date_hired', 'status'
];
const dateFields = new Set(['date_of_birth', 'date_hired']);
const limit = 5000;
const batchSize = 100;
let sheetJs;

function loadSheetJs() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  sheetJs ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.mini.min.js';
    script.onload = () => window.XLSX ? resolve(window.XLSX) : reject(new Error('Excel tools could not be loaded.'));
    script.onerror = () => {
      script.remove();
      reject(new Error('Excel tools could not be loaded. Check your connection and try again.'));
    };
    document.head.append(script);
  }).catch(error => {
    sheetJs = undefined;
    throw error;
  });
  return sheetJs;
}

function downloadTemplate(xlsx) {
  const sheet = xlsx.utils.aoa_to_sheet([fields]);
  sheet['!ref'] = xlsx.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: limit, c: fields.length - 1 } });
  sheet['!cols'] = fields.map(field => ({ wch: field === 'address' ? 34 : Math.max(16, field.length + 3) }));
  for (let row = 1; row <= limit; row++) {
    for (const field of ['phone', ...dateFields]) {
      const cell = xlsx.utils.encode_cell({ r: row, c: fields.indexOf(field) });
      sheet[cell] = { t: 's', v: '', z: field === 'phone' ? '@' : 'yyyy-mm-dd' };
    }
  }

  const instructions = xlsx.utils.aoa_to_sheet([
    ['Employee Excel Import'],
    ['Fill in the Employees sheet. Keep the column headers in row 1.'],
    ['Up to 5,000 employee rows. Import runs in batches of 100 rows.'],
    ['Required: first_name, last_name, basic_salary.'],
    ['Dates: YYYY-MM-DD or an Excel date cell.'],
    ['gender: male or female, or blank.'],
    ['salary_rate_type: monthly, daily, or hourly. Blank defaults to monthly.'],
    ['status: active or inactive. Blank defaults to active.'],
    ['Use a different email for each employee when email is provided.'],
    ['Phone numbers are text so leading zeros can be kept.'],
    ['The system assigns employee IDs. Imports do not create login accounts.']
  ]);
  instructions['!cols'] = [{ wch: 88 }];
  const book = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(book, sheet, 'Employees');
  xlsx.utils.book_append_sheet(book, instructions, 'Instructions');
  xlsx.writeFile(book, 'employee-import-template.xlsx');
}

function valueAsText(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    const year = String(value.getFullYear()).padStart(4, '0');
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(value ?? '').trim();
}

export function employeeRowsFromWorkbook(xlsx, data) {
  const book = xlsx.read(data, { cellDates: true, sheetRows: limit + 2 });
  const sheet = book.Sheets.Employees;
  if (!sheet) throw new Error('The workbook must contain an Employees sheet. Use the template.');
  const [header = [], ...rows] = xlsx.utils.sheet_to_json(sheet, {
    header: 1, defval: '', blankrows: true
  });
  const columns = header.map(valueAsText);
  while (columns.at(-1) === '') columns.pop();
  if (columns.length !== fields.length || fields.some(field => !columns.includes(field))) {
    throw new Error('The Employees sheet must use all the column headers from the template.');
  }

  const records = rows.map((row, index) => {
    if (row.slice(columns.length).some(value => valueAsText(value))) {
      throw new Error(`Row ${index + 2} contains data outside the template columns.`);
    }
    const values = columns.map((field, column) => {
      const value = row[column];
      if (dateFields.has(field) && typeof value === 'number') {
        const date = xlsx.SSF.parse_date_code(value, { date1904: book.Workbook?.WBProps?.date1904 });
        if (date) return [date.y, date.m, date.d].map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-');
      }
      return valueAsText(value);
    });
    return values.some(Boolean) ? Object.fromEntries(columns.map((field, column) => [field, values[column]])) : null;
  });
  if (records.slice(limit).some(Boolean)
      || (sheet['!fullref'] && xlsx.utils.decode_range(sheet['!fullref']).e.r > limit + 1)) {
    throw new Error('The Employees sheet supports up to 5,000 rows per import.');
  }
  const result = records.slice(0, limit);
  while (result.at(-1) === null) result.pop();
  if (!result.length) throw new Error('The Employees sheet has no employee records to import.');
  return result;
}

const statuses = {
  ready: { label: 'Ready', color: 'bg-blue-100 text-blue-900' },
  imported: { label: 'Imported', color: 'bg-green-100 text-green-900' },
  skipped: { label: 'Skipped', color: 'bg-amber-100 text-amber-900' },
  failed: { label: 'Failed', color: 'bg-red-100 text-red-900' },
  unconfirmed: { label: 'Unconfirmed', color: 'bg-amber-100 text-amber-900' },
  unprocessed: { label: 'Not processed', color: 'bg-slate-100 text-slate-900' }
};

function showStatus(element, text, failed = false) {
  element.textContent = text;
  element.classList.toggle('text-red-800', failed);
  element.classList.toggle('text-gray-700', !failed);
}

function renderImportSummary(section, result, isPreview) {
  section.hidden = false;
  section.querySelector('h6').textContent = isPreview ? 'Import preview' : 'Import results';

  const summary = section.querySelector('[data-summary]');
  const keys = [isPreview ? 'ready' : 'imported', 'skipped', 'failed',
    ...['unconfirmed', 'unprocessed'].filter(key => result.summary[key])];
  summary.replaceChildren(...keys.map(key => {
    const tile = document.createElement('li');
    const status = statuses[key];
    tile.className = `rounded-lg p-3 text-sm font-semibold ${status.color}`;
    tile.textContent = `${status.label}: ${result.summary[key]}`;
    return tile;
  }));

  const table = section.querySelector('[data-rows]');
  table.replaceChildren(...result.rows.map(resultRow => {
    const row = document.createElement('tr');
    row.className = 'border-t';
    for (const value of [resultRow.row, resultRow.employee || '-', statuses[resultRow.status].label, resultRow.message || '-']) {
      const cell = row.insertCell();
      cell.className = 'p-2 align-top break-words';
      cell.textContent = value;
    }
    const badge = row.cells[2];
    badge.className += ` font-semibold ${statuses[resultRow.status].color}`;
    return row;
  }));
}

async function submitWorkbook(operation, rows, offset = 0) {
  const payload = new FormData();
  payload.append('operation', operation);
  payload.append('json', JSON.stringify(rows));
  payload.append('row_offset', offset);
  const response = await axios.post(`${baseApiUrl}/employees.php`, payload, { withCredentials: true });
  if (!response.data?.success) throw new Error(response.data?.message || 'Could not process employee import.');
  return response.data;
}

export async function importEmployeeBatches(rows, previewRows, onProgress) {
  const byLine = new Map(previewRows.map(row => [row.row, { ...row }]));
  const batches = [];
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize);
    if (batch.some(Boolean)) batches.push({ batch, offset });
  }
  let stopped = false;
  let imported = 0;

  for (const [index, { batch, offset }] of batches.entries()) {
    onProgress(index + 1, batches.length, imported);
    try {
      const result = await submitWorkbook('importEmployees', batch, offset);
      for (const row of result.rows) byLine.set(row.row, row);
      imported += result.summary.imported;
    } catch (error) {
      stopped = true;
      for (const [rowIndex, employee] of batch.entries()) {
        if (!employee) continue;
        const row = byLine.get(offset + rowIndex + 2);
        row.status = error.response?.data?.success === 0 ? 'failed' : 'unconfirmed';
        row.message = error.response?.data?.message || 'The server response was interrupted. Check Employee Records before retrying.';
      }
      break;
    }
  }

  const summary = { imported: 0, skipped: 0, failed: 0, unconfirmed: 0, unprocessed: 0 };
  const results = [...byLine.values()].sort((a, b) => a.row - b.row);
  for (const row of results) {
    if (row.status === 'ready') {
      row.status = 'unprocessed';
      row.message = 'Import stopped before this row was sent.';
    }
    summary[row.status]++;
  }
  return { rows: results, summary, stopped };
}

export function wireEmployeeImport(app, onImported) {
  const dialog = app.querySelector('#employee-import-dialog');
  const template = app.querySelector('#employee-import-template');
  const open = app.querySelector('#employee-import-open');
  const pageStatus = app.querySelector('#employee-import-status');
  if (!dialog || !template || !open || !pageStatus) return;

  const form = dialog.querySelector('form');
  const input = form.querySelector('input[type=file]');
  const message = form.querySelector('[role=status]');
  const submit = form.querySelector('button[type=submit]');
  const close = dialog.querySelector('[data-close]');
  const results = dialog.querySelector('[data-results]');
  let busy = false;
  let pendingImport;

  function setBusy(value) {
    busy = value;
    input.disabled = close.disabled = value;
    submit.disabled = value || !pendingImport;
  }

  function clearPreview() {
    pendingImport = undefined;
    results.hidden = true;
    showStatus(message, '');
    setBusy(false);
  }

  template.addEventListener('click', async () => {
    template.disabled = true;
    showStatus(pageStatus, '');
    try {
      downloadTemplate(await loadSheetJs());
      showStatus(pageStatus, 'Excel template downloaded.');
    } catch (error) {
      showStatus(pageStatus, error.message, true);
    } finally {
      template.disabled = false;
    }
  });

  open.addEventListener('click', () => {
    form.reset();
    clearPreview();
    dialog.showModal();
  });

  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => {
    if (busy) event.preventDefault();
  });

  input.addEventListener('change', async () => {
    if (busy) return;
    clearPreview();
    if (!input.files.length) return;
    setBusy(true);
    showStatus(message, 'Reading workbook...');
    try {
      const file = input.files[0];
      if (!file || !/\.xlsx$/i.test(file.name) || file.size > 2 * 1024 * 1024) {
        throw new Error('Choose an Excel .xlsx workbook up to 2 MB.');
      }
      const xlsx = await loadSheetJs();
      const rows = employeeRowsFromWorkbook(xlsx, await file.arrayBuffer());
      if (!dialog.isConnected) return;
      const result = await submitWorkbook('previewEmployees', rows);
      renderImportSummary(results, result, true);
      if (result.summary.ready) {
        const readyLines = new Set(result.rows.filter(row => row.status === 'ready').map(row => row.row));
        pendingImport = {
          rows: rows.map((row, index) => readyLines.has(index + 2) ? row : null),
          previewRows: result.rows
        };
      }
      showStatus(message, pendingImport ? 'Review the rows before importing.' : 'No rows are ready to import.', !pendingImport);
    } catch (error) {
      showStatus(message, error.response?.data?.message || error.message || 'Could not preview the workbook.', true);
    } finally {
      setBusy(false);
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !pendingImport) return;
    const { rows, previewRows } = pendingImport;
    pendingImport = undefined;
    setBusy(true);
    showStatus(message, 'Importing employees...');
    try {
      const result = await importEmployeeBatches(rows, previewRows, (batch, total, saved) => {
        showStatus(message, `Importing batch ${batch} of ${total}. Imported so far: ${saved}.`);
      });
      if (!dialog.isConnected) return;
      renderImportSummary(results, result, false);
      const { imported, skipped, failed, unconfirmed, unprocessed } = result.summary;
      const text = `${result.stopped ? 'Import stopped. ' : ''}Imported: ${imported}. Skipped: ${skipped}. Failed: ${failed}.`
        + (unconfirmed ? ` Unconfirmed: ${unconfirmed}.` : '')
        + (unprocessed ? ` Not processed: ${unprocessed}.` : '');
      showStatus(message, text, result.stopped || failed > 0);
      if (imported) {
        try {
          await onImported();
        } catch {
          showStatus(message, `${text} Reopen Employee Records to refresh the list.`, result.stopped || failed > 0);
        }
      }
    } catch (error) {
      results.hidden = true;
      showStatus(message, error.response?.data?.message || 'The import could not be confirmed. Check Employee Records before retrying.', true);
    } finally {
      setBusy(false);
    }
  });
}
