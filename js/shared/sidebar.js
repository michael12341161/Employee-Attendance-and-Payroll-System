import { syncCompanyLogo } from './company-logo.js';
import { wireHelpSupport } from '../features/help-support.js';

(() => {
  const shell = document.getElementById('app-shell');
  const sidebar = document.getElementById('portal-sidebar');
  const menuToggle = document.querySelector('.sidebar-menu-toggle');
  const main = document.querySelector('main');
  const links = [...sidebar.querySelectorAll('nav a[href^="#"]')];
  const pageTitle = document.title;
  const collapseKey = 'portal-sidebar-collapsed';
  const desktop = window.matchMedia('(width > 52rem)');
  const collapseToggle = document.createElement('button');
  const navigation = sidebar.querySelector('.sidebar-navigation');
  collapseToggle.type = 'button';
  collapseToggle.className = 'sidebar-collapse-toggle';
  collapseToggle.setAttribute('aria-controls', sidebar.id);
  collapseToggle.innerHTML = '<svg class="sidebar-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 5v14m7-10-3 3 3 3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  sidebar.querySelector('.sidebar-brand').append(collapseToggle);

  const groups = [...navigation.querySelectorAll('.sidebar-group')];
  for (const control of sidebar.querySelectorAll('.sidebar-link:has(> .sidebar-icon)')) {
    control.title = control.textContent.trim();
  }

  function setSidebarCollapsed(collapsed) {
    shell.toggleAttribute('data-sidebar-collapsed', collapsed);
    collapseToggle.setAttribute('aria-expanded', String(!collapsed));
    const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
    collapseToggle.setAttribute('aria-label', label);
    collapseToggle.title = label;
    if (desktop.matches && collapsed) {
      for (const group of groups) group.open = false;
    }
    if (!collapsed || !desktop.matches) {
      const activeGroup = navigation.querySelector('[aria-current="page"]')?.closest('details');
      if (activeGroup) activeGroup.open = true;
    }
  }

  let collapsed = false;
  try { collapsed = localStorage.getItem(collapseKey) === 'true'; } catch {}
  setSidebarCollapsed(collapsed);
  function saveSidebarCollapsed(value) {
    collapsed = value;
    setSidebarCollapsed(collapsed);
    try { localStorage.setItem(collapseKey, String(collapsed)); } catch {}
  }
  collapseToggle.addEventListener('click', () => saveSidebarCollapsed(!collapsed));
  desktop.addEventListener('change', () => setSidebarCollapsed(collapsed));

  main.tabIndex = -1;

  function setMenuOpen(open) {
    sidebar.toggleAttribute('data-open', open);
    menuToggle.setAttribute('aria-expanded', String(open));
  }

  function updateCurrentPage() {
    const hash = location.hash || '#dashboard';
    let activeLink;
    for (const link of links) {
      if (link.hash === hash) {
        link.setAttribute('aria-current', 'page');
        const group = link.closest('details');
        if (group && (!collapsed || !desktop.matches)) group.open = true;
        activeLink = link;
      } else {
        link.removeAttribute('aria-current');
      }
    }
    document.title = activeLink ? `${activeLink.textContent.trim()} | ${pageTitle}` : pageTitle;
  }

  function focusMain() {
    main.scrollTop = 0;
    main.focus({ preventScroll: true });
  }

  menuToggle.addEventListener('click', () => {
    setMenuOpen(!sidebar.hasAttribute('data-open'));
  });

  shell.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.key !== 'Escape' || !sidebar.hasAttribute('data-open') ||
        !menuToggle.getClientRects().length ||
        (event.target !== menuToggle && !sidebar.contains(event.target))) return;
    event.preventDefault();
    setMenuOpen(false);
    menuToggle.focus();
  });

  sidebar.addEventListener('click', event => {
    const summary = event.target.closest('.sidebar-group > summary');
    if (summary && desktop.matches && collapsed && !event.defaultPrevented) {
      event.preventDefault();
      saveSidebarCollapsed(false);
      summary.parentElement.open = true;
      return;
    }
    const link = event.target.closest('nav a');
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.hash !== (location.hash || '#dashboard')) return;
    event.preventDefault();
    setMenuOpen(false);
    focusMain();
  });

  wireHelpSupport(sidebar.querySelector('#btn-help'));
  updateCurrentPage();
  window.addEventListener('hashchange', () => {
    setMenuOpen(false);
    updateCurrentPage();
    focusMain();
  });
})();

void syncCompanyLogo();
