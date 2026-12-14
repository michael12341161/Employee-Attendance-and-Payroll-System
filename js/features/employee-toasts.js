/**
 * ENSURE SWEETALERT2 ASSETS ARE LOADED
 * Dynamically loads SweetAlert2 CSS and JavaScript
 * Includes Tailwind CSS compatibility fixes for buttons
 */
export async function ensureSweetAlertAssets(){
  try {
    if (!window.__swalReady){
      await new Promise((resolve) => {
        let pending = 0;
        const done = () => { if (--pending <= 0) resolve(); };
        // Load CSS and wait
        if (!document.getElementById('swal2-css')){
          pending++;
          const link = document.createElement('link');
          link.id = 'swal2-css';
          link.rel = 'stylesheet';
          link.href = 'https://cdn.jsdelivr.net/npm/sweetalert2@11/dist/sweetalert2.min.css';
          link.onload = done; link.onerror = done;
          document.head.appendChild(link);
        }
        // Load JS and wait
        if (!window.Swal){
          pending++;
          const s = document.createElement('script');
          s.id = 'swal2-js';
          s.src = 'https://cdn.jsdelivr.net/npm/sweetalert2@11';
          s.onload = done; s.onerror = done;
          document.head.appendChild(s);
        }
        if (pending === 0) resolve();
      });
      // Force visible buttons even with Tailwind preflight
      if (!document.getElementById('swal2-tailwind-fix')){
        const st = document.createElement('style');
        st.id = 'swal2-tailwind-fix';
        st.textContent = `
          .swal2-styled{color:#fff !important;}
          .swal2-styled.swal2-confirm{background-color:#2563EB !important;border:0 !important;}
          .swal2-styled.swal2-cancel{background-color:#6B7280 !important;border:0 !important;}
          .swal2-select{background-color:#ffffff !important;color:#111827 !important;border:1px solid #d1d5db !important;border-radius:0.5rem !important;padding:0.5rem 0.75rem !important;}
        `;
        document.head.appendChild(st);
      }
            window.__swalReady = true;
    }
  } catch {}
}

export { showToast } from '../shared/toast.js';
