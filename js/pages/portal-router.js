const commonViews = {
  'attendance-records': () => import('./employees-attendance-record.js'),
  'payroll-by-batch': () => import('./payroll-by-batch.js'),
  undertime: () => import('./request-undertime.js')
};

const roleViews = {
  admin: {
    ...commonViews,
    departments: () => import('./departments.js'),
    'leave-types': () => import('./leave-types.js'),
    overtime: () => import('./admin-overtime.js')
  },
  hr: {
    ...commonViews,
    overtime: () => import('./hr-overtime.js')
  }
};

export function createPortalRouter(role, routes) {
  let activeView;
  const templates = new Map();

  return async function navigate() {
    const route = location.hash.slice(1) || 'dashboard';
    const loadView = Object.hasOwn(roleViews[role], route) && roleViews[role][route];
    const dashboard = document.getElementById('app');

    activeView?.controller.abort();
    activeView?.element.remove();
    activeView = undefined;
    dashboard.hidden = Boolean(loadView);

    if (!loadView) {
      return (Object.hasOwn(routes, route) ? routes[route] : routes.dashboard)();
    }

    const controller = new AbortController();
    const { signal } = controller;
    const element = document.createElement('div');
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'Loading view...';
    element.append(status);
    dashboard.after(element);
    activeView = { controller, element };

    try {
      const [markup, view] = await Promise.all([
        templates.get(route) ?? fetch(`./views/${route}.html`, { signal }).then(response => {
          if (!response.ok) throw new Error(`View returned HTTP ${response.status}`);
          return response.text();
        }),
        loadView()
      ]);
      if (signal.aborted) return;
      templates.set(route, markup);
      element.innerHTML = markup;
      await view.mount(element, signal);
    } catch (error) {
      if (signal.aborted) return;
      console.error('Could not open the view', error);
      status.textContent = 'Could not open this view.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'mt-2 text-primary-700 underline';
      retry.textContent = 'Try again';
      retry.addEventListener('click', navigate, { once: true });
      element.replaceChildren(status, retry);
    }
  };
}
