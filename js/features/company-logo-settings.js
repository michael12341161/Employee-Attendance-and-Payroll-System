import { getCompanyLogo, saveCompanyLogo } from '../shared/company-logo.js';

async function prepareLogo(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a PNG, JPEG, or WebP image up to 5 MB.');
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const logo = canvas.toDataURL('image/webp', 0.85);
    if (logo.length > 61480) throw new Error('The logo is too detailed to store. Choose a smaller image.');
    return logo;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function wireCompanyLogo(form) {
  const input = form.querySelector('#syscfg-company-logo');
  const preview = form.querySelector('#syscfg-logo-preview');
  const button = form.querySelector('#syscfg-logo-save');
  const status = form.querySelector('#syscfg-logo-status');
  const defaultLogo = preview.src;
  let pendingLogo;
  let currentLogo = defaultLogo;

  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle('text-red-800', error);
    status.classList.toggle('text-slate-600', !error);
  }

  void getCompanyLogo().then(logo => {
    if (currentLogo !== defaultLogo) return;
    currentLogo = logo || defaultLogo;
    if (!input.files.length) preview.src = currentLogo;
  });

  input.addEventListener('change', async () => {
    pendingLogo = undefined;
    button.disabled = true;
    preview.src = currentLogo;
    message('');
    const file = input.files[0];
    if (!file) return;
    try {
      const logo = await prepareLogo(file);
      if (input.files[0] !== file) return;
      pendingLogo = logo;
      preview.src = logo;
      button.disabled = false;
      message('Preview ready. Select Save Logo to apply it.');
    } catch (error) {
      if (input.files[0] === file) message(error.message, true);
    }
  });

  button.addEventListener('click', async () => {
    if (!pendingLogo) return;
    input.disabled = button.disabled = true;
    message('Saving logo...');
    try {
      await saveCompanyLogo(pendingLogo);
      currentLogo = pendingLogo;
      pendingLogo = undefined;
      input.value = '';
      message('Company logo saved.');
    } catch (error) {
      message(error.message, true);
    } finally {
      input.disabled = false;
      button.disabled = !pendingLogo;
    }
  });
}
