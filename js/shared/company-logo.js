import { baseApiUrl } from './api.js';

const logoPattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
let savedLogo;

export function getCompanyLogo() {
  savedLogo ??= fetch(`${baseApiUrl}/system.php?operation=getCompanyLogo`)
    .then(response => response.json())
    .then(data => data.success && logoPattern.test(data.logo) ? data.logo : null)
    .catch(() => null);
  return savedLogo;
}

function applyCompanyLogo(logo) {
  if (!logo) return;
  document.querySelectorAll('img[data-company-logo]').forEach(image => { image.src = logo; });
}

export async function syncCompanyLogo() {
  const request = getCompanyLogo();
  const logo = await request;
  if (request === savedLogo) applyCompanyLogo(logo);
}

export async function saveCompanyLogo(logo) {
  const body = new FormData();
  body.set('operation', 'setCompanyLogo');
  body.set('json', JSON.stringify({ logo }));
  const response = await fetch(`${baseApiUrl}/system.php`, { method: 'POST', body });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.message || 'Could not save the logo.');
  savedLogo = Promise.resolve(logo);
  applyCompanyLogo(logo);
}
