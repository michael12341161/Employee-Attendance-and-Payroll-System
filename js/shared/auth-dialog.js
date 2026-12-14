export function showAuthDialog(options) {
  return Swal.fire({
    width: 'min(20rem, 100%)',
    padding: '1rem',
    ...options,
    customClass: { popup: 'auth-dialog' }
  });
}

export function confirmLogout() {
  return showAuthDialog({
    title: 'Log out?',
    text: 'You will need to sign in again to access your dashboard.',
    showCancelButton: true,
    focusCancel: true,
    confirmButtonText: 'Log out',
    cancelButtonText: 'Cancel'
  });
}
