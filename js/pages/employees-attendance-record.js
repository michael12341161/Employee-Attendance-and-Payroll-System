import { showToast } from '../shared/toast.js';
import { renderDailyTimeRecord } from '../features/daily-time-record.js';

/**
 * EMPLOYEES ATTENDANCE RECORD PAGE
 * Handles the display and filtering of employee attendance records
 */

export function mount(root) {
  const findById = id => root.querySelector(`#${CSS.escape(id)}`);
  async function init() {
    // Initialize page elements
    initializeElements();
    // Load initial data
    await loadDepartments();
    if (minimalColumns) {
      await loadEmployees();
    } else {
      await loadAttendanceRecords();
    }
    // Setup event listeners
    if (root.isConnected) setupEventListeners();
  }

  // Global variables
  let allAttendanceRecords = [];
  let currentPage = 1;
  let pageSize = 10;
  let currentQuery = '';
  const minimalColumns = true;
  let allEmployees = [];

  function isHrPortal() {
    try {
      const p = (window.location && window.location.pathname) ? window.location.pathname.toLowerCase() : '';
      return p.includes('/master/hr/');
    } catch { return false; }
  }

  /**
   * INITIALIZE PAGE ELEMENTS
   * Set default values and states for page elements
   */
  function initializeElements() {
    // Set today as default end date
    const today = new Date().toISOString().split('T')[0];
    findById('attendance-filter-end-date').value = today;
    
    // Set default start date to 30 days ago
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 30);
    findById('attendance-filter-start-date').value = startDate.toISOString().split('T')[0];
  }

  /**
   * SETUP EVENT LISTENERS
   * Attach event handlers to interactive elements
   */
  function setupEventListeners() {
    // Search input
    const searchInput = findById('attendance-filter-emp');
    if (searchInput) {
      searchInput.addEventListener('input', function() {
        currentQuery = this.value.trim().toLowerCase();
        currentPage = 1;
        renderAttendanceTable();
      });
    }
    
    // Department filter
    const deptFilter = findById('attendance-filter-dept');
    if (deptFilter) {
      deptFilter.addEventListener('change', function() {
        currentPage = 1;
        renderAttendanceTable();
      });
    }
    
    // Date filters
    const startDateFilter = findById('attendance-filter-start-date');
    const endDateFilter = findById('attendance-filter-end-date');
    if (startDateFilter) {
      startDateFilter.addEventListener('change', function() {
        currentPage = 1;
        if (minimalColumns) { renderAttendanceTable(); } else { loadAttendanceRecords(); }
      });
    }
    if (endDateFilter) {
      endDateFilter.addEventListener('change', function() {
        currentPage = 1;
        if (minimalColumns) { renderAttendanceTable(); } else { loadAttendanceRecords(); }
      });
    }
    
    // Page size selector
    const pageSizeSelect = findById('attendance-page-size');
    if (pageSizeSelect) {
      pageSizeSelect.addEventListener('change', function() {
        pageSize = parseInt(this.value) || 10;
        currentPage = 1;
        renderAttendanceTable();
      });
    }
    
    // Export button
    const exportBtn = findById('btn-export');
    if (exportBtn) {
      exportBtn.addEventListener('click', exportAttendanceRecords);
    }

    // Delegate clicks on Action buttons in minimal mode
    if (minimalColumns) {
      const tbody = findById('attendance-tbody');
      if (tbody) {
        tbody.addEventListener('click', async (e) => {
          const btn = e.target.closest('.btn-view-records');
          if (!btn) return;
          const eid = btn.getAttribute('data-eid');
          const emp = (allEmployees || []).find(x => String(x.employee_id) === String(eid));
          if (!emp) return;
          await openEmployeeRecordsModal(emp);
        });
      }
    }
  }

  /**
   * LOAD DEPARTMENTS
   * Fetch and populate the department filter dropdown
   */
  async function loadDepartments() {
    try {
      const response = await axios.get(`${window.baseApiUrl}/employees.php?operation=getEmployees`);
      const all = response.data || [];
      const baseEmployees = isHrPortal() 
        ? all.filter(e => String(e.user_role || e.role || '').toLowerCase() !== 'hr')
        : all;
      
      // Get unique departments
      const departments = [...new Set(baseEmployees.map(emp => emp.department).filter(Boolean))].sort();
      
      const deptSelect = findById('attendance-filter-dept');
      if (deptSelect) {
        deptSelect.innerHTML = '<option value="">All Departments</option>' + 
          departments.map(dept => `<option value="${dept}">${dept}</option>`).join('');
      }
    } catch (error) {
      console.error('Error loading departments:', error);
    }
  }

  async function loadEmployees() {
    try {
      const resp = await axios.get(`${window.baseApiUrl}/employees.php?operation=getEmployees`);
      let list = (resp.data || []).map(e => ({
        ...e,
        full_name: `${e.first_name || ''} ${e.last_name || ''}`.trim()
      }));
      if (isHrPortal()) {
        list = list.filter(e => String(e.user_role || e.role || '').toLowerCase() !== 'hr');
      }
      allEmployees = list;
      currentPage = 1;
      renderAttendanceTable();
    } catch (error) {
      console.error('Error loading employees:', error);
      showErrorMessage('Failed to load employees');
    }
  }

  /**
   * LOAD ATTENDANCE RECORDS
   * Fetch attendance records from the API
   */
  async function loadAttendanceRecords() {
    try {
      const startDate = findById('attendance-filter-start-date').value;
      const endDate = findById('attendance-filter-end-date').value;
      
      const params = {
        operation: 'getAttendance',
        start_date: startDate,
        end_date: endDate
      };
      
      const response = await axios.get(`${window.baseApiUrl}/attendance.php`, { params });
      allAttendanceRecords = response.data || [];
      
      // Add department information from employees
      try {
        const empResponse = await axios.get(`${window.baseApiUrl}/employees.php?operation=getEmployees`);
        const employees = empResponse.data || [];
        const empMap = new Map(employees.map(emp => [emp.employee_id, emp]));
        
        allAttendanceRecords = allAttendanceRecords.map(record => {
          const employee = empMap.get(record.employee_id);
          return {
            ...record,
            department: employee ? employee.department : ''
          };
        });
      } catch (empError) {
        console.error('Error loading employee data:', empError);
      }
      
      currentPage = 1;
      renderAttendanceTable();
    } catch (error) {
      console.error('Error loading attendance records:', error);
      showErrorMessage('Failed to load attendance records');
    }
  }

  /**
   * RENDER ATTENDANCE TABLE
   * Display attendance records in the table with filtering and pagination
   */
  function renderAttendanceTable() {
    const tbody = findById('attendance-tbody');
    const pagination = findById('attendance-pagination');
    
    if (!tbody || !pagination) return;
    
    // Minimal mode: list all employees
    if (minimalColumns) {
      let filteredEmployees = applyEmployeeFilters(allEmployees);
      // Sort by name then by ID for stability
      filteredEmployees.sort((a, b) => {
        const an = `${a.first_name || ''} ${a.last_name || ''}`.trim().toLowerCase();
        const bn = `${b.first_name || ''} ${b.last_name || ''}`.trim().toLowerCase();
        if (an === bn) return String(a.employee_id || '').localeCompare(String(b.employee_id || ''));
        return an.localeCompare(bn);
      });

      const totalRecords = filteredEmployees.length;
      const totalPages = Math.ceil(totalRecords / pageSize) || 1;
      if (currentPage > totalPages && totalPages > 0) {
        currentPage = totalPages;
      } else if (currentPage < 1) {
        currentPage = 1;
      }
      const startIndex = (currentPage - 1) * pageSize;
      const endIndex = startIndex + pageSize;
      const pageRecords = filteredEmployees.slice(startIndex, endIndex);

      if (pageRecords.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="4" class="px-3 py-4 text-center text-gray-500">
              No employees found
            </td>
          </tr>
        `;
      } else {
        tbody.innerHTML = pageRecords.map((emp, index) => {
          const fullName = `${emp.first_name || ''} ${emp.last_name || ''}`.trim() || 'Unknown';
          const department = emp.department || '-';
          return `
            <tr>
              <td class="px-3 py-2 text-sm text-gray-700">${startIndex + index + 1}</td>
              <td class="px-3 py-2 text-sm text-gray-700">${fullName}</td>
              <td class="px-3 py-2 text-sm text-gray-700">${department}</td>
              <td class="px-3 py-2 text-sm text-gray-700">
                <button class="btn-view-records inline-flex items-center gap-1 px-2 py-1 text-xs rounded border hover:bg-gray-50" data-eid="${emp.employee_id}">
                  <svg class="w-4 h-4 text-gray-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h10M7 11h10M7 15h6M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h9l5 5v11a2 2 0 01-2 2z"></path>
                  </svg>
                  <span>View DTR</span>
                </button>
              </td>
            </tr>
          `;
        }).join('');
      }
      renderPagination(pagination, totalRecords, totalPages);
      return;
    }
    
    // Apply filters
    let filteredRecords = applyFilters(allAttendanceRecords);
    
    // Sort by date (newest first)
    filteredRecords.sort((a, b) => new Date(b.attendance_date) - new Date(a.attendance_date));
    
    // Pagination
    const totalRecords = filteredRecords.length;
    const totalPages = Math.ceil(totalRecords / pageSize);
    
    // Ensure current page is within bounds
    if (currentPage > totalPages && totalPages > 0) {
      currentPage = totalPages;
    } else if (currentPage < 1) {
      currentPage = 1;
    }
    
    // Get records for current page
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    const pageRecords = filteredRecords.slice(startIndex, endIndex);
    
    // Render table rows
    if (pageRecords.length === 0) {
      const colCount = minimalColumns ? 4 : 8;
      tbody.innerHTML = `
        <tr>
          <td colspan="${colCount}" class="px-3 py-4 text-center text-gray-500">
            No attendance records found
          </td>
        </tr>
      `;
    } else {
      tbody.innerHTML = pageRecords.map((record, index) => {
        const fullName = `${record.first_name || ''} ${record.last_name || ''}`.trim() || 'Unknown';
        const department = record.department || '-';

        // Minimal columns rendering
        if (minimalColumns) {
          return `
            <tr>
              <td class="px-3 py-2 text-sm text-gray-700">${startIndex + index + 1}</td>
              <td class="px-3 py-2 text-sm text-gray-700">${fullName}</td>
              <td class="px-3 py-2 text-sm text-gray-700">${department}</td>
              <td class="px-3 py-2 text-sm text-gray-700">
                <button class="btn-view-records inline-flex items-center gap-1 px-2 py-1 text-xs rounded border hover:bg-gray-50" data-eid="${record.employee_id}">
                  <svg class="w-4 h-4 text-gray-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h10M7 11h10M7 15h6M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h9l5 5v11a2 2 0 01-2 2z"></path>
                  </svg>
                  <span>View DTR</span>
                </button>
              </td>
            </tr>
          `;
        }

        const status = getStatusBadge(record.status);
        const timeIn = formatTime(record.time_in);
        const timeOut = formatTime(record.time_out);
        const totalHours = calculateTotalHours(record.time_in, record.time_out);
        
        return `
          <tr>
            <td class="px-3 py-2 text-sm text-gray-700">${startIndex + index + 1}</td>
            <td class="px-3 py-2 text-sm text-gray-700">${formatDate(record.attendance_date)}</td>
            <td class="px-3 py-2 text-sm text-gray-700">${fullName}</td>
            <td class="px-3 py-2 text-sm text-gray-700">${department}</td>
            <td class="px-3 py-2">${status}</td>
            <td class="px-3 py-2 text-sm text-gray-700">${timeIn}</td>
            <td class="px-3 py-2 text-sm text-gray-700">${timeOut}</td>
            <td class="px-3 py-2 text-sm text-gray-700">${totalHours}</td>
          </tr>
        `;
      }).join('');
    }
    
    // Render pagination controls
    renderPagination(pagination, totalRecords, totalPages);
  }

  /**
   * APPLY FILTERS
   * Filter attendance records based on search criteria
   */
  function applyFilters(records) {
    let filtered = records;
    
    // Employee name/ID filter
    if (currentQuery) {
      filtered = filtered.filter(record => {
        const fullName = `${record.first_name || ''} ${record.last_name || ''}`.toLowerCase();
        const employeeId = String(record.employee_id);
        return fullName.includes(currentQuery) || employeeId.includes(currentQuery);
      });
    }
    
    // Department filter
    const deptFilter = findById('attendance-filter-dept');
    if (deptFilter && deptFilter.value) {
      const selectedDept = deptFilter.value;
      filtered = filtered.filter(record => record.department === selectedDept);
    }
    
    return filtered;
  }

  function applyEmployeeFilters(records) {
    let filtered = records || [];
    // Employee name/ID filter
    if (currentQuery) {
      filtered = filtered.filter(emp => {
        const fullName = `${emp.first_name || ''} ${emp.last_name || ''}`.toLowerCase();
        const employeeId = String(emp.employee_id || '');
        return fullName.includes(currentQuery) || employeeId.includes(currentQuery);
      });
    }
    // Department filter
    const deptFilter = findById('attendance-filter-dept');
    if (deptFilter && deptFilter.value) {
      const selectedDept = deptFilter.value;
      filtered = filtered.filter(emp => emp.department === selectedDept);
    }
    return filtered;
  }

  async function openEmployeeRecordsModal(employee) {
    const startDate = findById('attendance-filter-start-date').value;
    const endDate = findById('attendance-filter-end-date').value;
    if (!startDate || !endDate || startDate > endDate) {
      showErrorMessage('Select a valid start and end date for the DTR.');
      return;
    }

    const dialog = document.createElement('dialog');
    dialog.className = 'dtr-dialog rounded-lg bg-white shadow-lg';
    dialog.setAttribute('aria-labelledby', 'dtr-title');
    dialog.innerHTML = `
      <header class="dtr-toolbar">
        <h2 id="dtr-title">Daily Time Record</h2>
        <div>
          <button type="button" data-print class="rounded border px-3 py-2 text-sm" disabled>Print DTR</button>
          <button type="button" data-close class="rounded border px-3 py-2 text-sm" autofocus>Close</button>
        </div>
      </header>
      <div data-record class="p-4"><p role="status">Loading attendance records...</p></div>
    `;
    const controller = new AbortController();
    const signal = controller.signal;
    const record = dialog.querySelector('[data-record]');
    const print = dialog.querySelector('[data-print]');
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      controller.abort();
      dialog.remove();
    }, { once: true });
    root.append(dialog);
    dialog.showModal();

    const period = { employee_id: employee.employee_id, start_date: startDate, end_date: endDate };
    const request = (file, operation, params = {}) => axios.get(`${window.baseApiUrl}/${file}.php`, {
      signal, params: { operation, ...params }
    });
    const [attendance, undertime, overtime, settings] = await Promise.allSettled([
      request('attendance', 'getAttendance', period),
      request('undertime', 'listAll', { ...period, status: 'approved' }),
      request('overtime', 'listAll', period),
      request('system', 'getSystemSettings')
    ]);
    if (signal.aborted) return;

    const employeeRows = result => {
      if (result.status !== 'fulfilled' || !Array.isArray(result.value.data)) return null;
      return result.value.data.filter(row => String(row.employee_id) === String(employee.employee_id));
    };
    const attendanceRows = employeeRows(attendance);
    if (!attendanceRows) {
      record.innerHTML = '<p role="alert">Could not load attendance records. Close and reopen the DTR to try again.</p>';
      return;
    }

    record.innerHTML = renderDailyTimeRecord({
      employee, startDate, endDate, attendance: attendanceRows,
      undertime: employeeRows(undertime), overtime: employeeRows(overtime),
      settings: settings.status === 'fulfilled' ? settings.value.data : null
    });
    print.disabled = false;
    print.addEventListener('click', () => {
      const stylesheet = new URL('../../css/dtr.css', import.meta.url).href;
      const frame = document.createElement('iframe');
      frame.title = 'Daily Time Record print preview';
      frame.className = 'dtr-print-frame';
      frame.addEventListener('load', () => {
        const printWindow = frame.contentWindow;
        printWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
        printWindow.print();
      }, { once: true });
      frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>Daily Time Record</title><link rel="stylesheet" href="${stylesheet}"></head><body>${record.innerHTML}</body></html>`;
      dialog.append(frame);
    });
  }

  /**
   * RENDER PAGINATION
   * Create pagination controls
   */
  function renderPagination(container, totalRecords, totalPages) {
    if (!container) return;
    
    if (totalPages <= 1) {
      container.innerHTML = '';
      return;
    }
    
    let paginationHTML = `
      <div class="flex items-center gap-2">
        <span class="text-sm text-gray-600">
          Showing ${(currentPage - 1) * pageSize + 1} to ${Math.min(currentPage * pageSize, totalRecords)} of ${totalRecords}
        </span>
      </div>
      <div class="flex items-center gap-1">
    `;
    
    // Previous button
    paginationHTML += `
      <button id="prev-page" class="px-2 py-1 text-sm rounded border ${currentPage === 1 ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-50'}"
              ${currentPage === 1 ? 'disabled' : ''}>
        Previous
      </button>
    `;
    
    // Page numbers (show up to 5 pages around current page)
    const startPage = Math.max(1, currentPage - 2);
    const endPage = Math.min(totalPages, currentPage + 2);
    
    for (let i = startPage; i <= endPage; i++) {
      paginationHTML += `
        <button class="px-3 py-1 text-sm rounded border ${i === currentPage ? 'bg-primary-600 text-white' : 'hover:bg-gray-50'} page-btn" 
                data-page="${i}">
          ${i}
        </button>
      `;
    }
    
    // Next button
    paginationHTML += `
      <button id="next-page" class="px-2 py-1 text-sm rounded border ${currentPage === totalPages ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-50'}"
              ${currentPage === totalPages ? 'disabled' : ''}>
        Next
      </button>
    `;
    
    paginationHTML += '</div>';
    container.innerHTML = paginationHTML;
    
    // Attach event listeners to pagination buttons
    findById('prev-page')?.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage--;
        renderAttendanceTable();
      }
    });
    
    findById('next-page')?.addEventListener('click', () => {
      if (currentPage < totalPages) {
        currentPage++;
        renderAttendanceTable();
      }
    });
    
    root.querySelectorAll('.page-btn').forEach(button => {
      button.addEventListener('click', () => {
        const page = parseInt(button.getAttribute('data-page'));
        if (page && page !== currentPage) {
          currentPage = page;
          renderAttendanceTable();
        }
      });
    });
  }

  /**
   * EXPORT ATTENDANCE RECORDS
   * Export attendance records to CSV
   */
  function exportAttendanceRecords() {
    try {
      // Apply current filters
      let recordsToExport = applyFilters(allAttendanceRecords);
      
      // Sort by date
      recordsToExport.sort((a, b) => new Date(b.attendance_date) - new Date(a.attendance_date));
      
      // Create CSV content
      const headers = ['Date', 'Employee ID', 'Employee Name', 'Department', 'Status', 'Time In', 'Time Out', 'Total Hours'];
      const csvContent = [
        headers.join(','),
        ...recordsToExport.map(record => {
          const fullName = `${record.first_name || ''} ${record.last_name || ''}`.trim();
          const timeIn = formatTime(record.time_in);
          const timeOut = formatTime(record.time_out);
          const totalHours = calculateTotalHours(record.time_in, record.time_out);
          
          return [
            record.attendance_date,
            record.employee_id,
            `"${fullName}"`,
            `"${record.department || ''}"`,
            record.status,
            timeIn,
            timeOut,
            totalHours
          ].join(',');
        })
      ].join('\n');
      
      // Create download link
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `attendance_records_${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      root.appendChild(link);
      link.click();
      root.removeChild(link);
    } catch (error) {
      console.error('Error exporting attendance records:', error);
      showErrorMessage('Failed to export attendance records');
    }
  }

  /**
   * HELPER FUNCTIONS
   */

  /**
   * FORMAT DATE
   * Format date as MM/DD/YYYY
   */
  function formatDate(dateString) {
    if (!dateString) return '-';
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    } catch {
      return dateString;
    }
  }

  /**
   * FORMAT TIME
   * Format time as HH:MM AM/PM
   */
  function formatTime(timeString) {
    if (!timeString) return '-';
    try {
      const [hours, minutes] = timeString.split(':');
      const hour = parseInt(hours, 10);
      const minute = parseInt(minutes, 10);
      
      if (isNaN(hour) || isNaN(minute)) return timeString;
      
      const period = hour >= 12 ? 'PM' : 'AM';
      const displayHour = hour % 12 || 12;
      
      return `${displayHour}:${minute.toString().padStart(2, '0')} ${period}`;
    } catch {
      return timeString;
    }
  }

  /**
   * CALCULATE TOTAL HOURS
   * Calculate total hours between time in and time out
   */
  function calculateTotalHours(timeIn, timeOut) {
    if (!timeIn) return '-';
    
    try {
      const parseTime = (timeStr) => {
        const [hours, minutes] = timeStr.split(':').map(Number);
        return hours * 60 + minutes;
      };
      
      const inMinutes = parseTime(timeIn);
      let outMinutes;
      
      if (timeOut) {
        outMinutes = parseTime(timeOut);
        // Handle overnight shifts
        if (outMinutes < inMinutes) {
          outMinutes += 24 * 60;
        }
      } else {
        // If no time out, use current time
        const now = new Date();
        outMinutes = now.getHours() * 60 + now.getMinutes();
        // If current time is before time in, it's likely an overnight shift
        if (outMinutes < inMinutes) {
          outMinutes += 24 * 60;
        }
      }
      
      const totalMinutes = outMinutes - inMinutes;
      if (totalMinutes <= 0) return '-';
      
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      
      if (minutes === 0) return `${hours}h`;
      return `${hours}h ${minutes}m`;
    } catch {
      return '-';
    }
  }

  /**
   * GET STATUS BADGE
   * Create a styled badge for attendance status
   */
  function getStatusBadge(status) {
    const statusLower = (status || '').toLowerCase();
    
    const statusMap = {
      'present': { class: 'bg-green-100 text-green-800', text: 'Present' },
      'absent': { class: 'bg-red-100 text-red-800', text: 'Absent' },
      'late': { class: 'bg-yellow-100 text-yellow-800', text: 'Late' },
      'leave': { class: 'bg-blue-100 text-blue-800', text: 'On Leave' },
      'undertime': { class: 'bg-purple-100 text-purple-800', text: 'Undertime' }
    };
    
    const statusInfo = statusMap[statusLower] || { class: 'bg-gray-100 text-gray-800', text: status || 'Unknown' };
    
    return `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusInfo.class}">
      ${statusInfo.text}
    </span>`;
  }

  /**
   * SHOW ERROR MESSAGE
   * Display an error message using SweetAlert
   */
  function showErrorMessage(message) {
    showToast(message, 'error');
  }
}
