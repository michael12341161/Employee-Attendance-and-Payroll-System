import { baseApiUrl } from '../shared/api.js';

/**
 * PASSWORD RESET FUNCTIONALITY
 * Handles two-step password reset process with email verification
 * Includes password strength validation and user feedback
 */

export function mountPasswordReset(root, onSuccess = () => {
  setTimeout(() => { window.location.href = './login.html'; }, 2000);
}) {
  const requestForm = root.querySelector('#request-code-form');
  const resetForm = root.querySelector('#reset-password-form');
  const requestMessage = root.querySelector('#request-message');
  const resetMessage = root.querySelector('#reset-message');
  const toggle = root.querySelector('#toggle-reset-password');
  const sendBtn = root.querySelector('#send-code-btn');
  const resetBtn = resetForm.querySelector('button[type=submit]');
  const pwdInput = root.querySelector('#new-password');

  /**
   * HANDLE PASSWORD RESET CODE REQUEST
   * Validates username/email and sends verification code via email
   * Includes timeout handling and loading state management
   */
  requestForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    if (sendBtn.disabled) return;
    const username = root.querySelector('#forgot-username').value.trim();
    let controller;
    let timeoutId;
    if (!username) {
      showMessage(requestMessage, 'Please enter a username or email.');
      return;
    }
    
    // Show loading state
    const btnText = root.querySelector('#btn-text');
    const loadingSpinner = root.querySelector('#loading-spinner');
    
    sendBtn.disabled = true;
    btnText.textContent = 'Sending...';
    loadingSpinner.classList.remove('hidden');
    
    try {
      const fd = new FormData();
      fd.append('operation', 'forgotPassword');
      fd.append('json', JSON.stringify({ username }));
      
      // Add timeout to prevent hanging
      controller = new AbortController();
      timeoutId = setTimeout(() => controller.abort(), 30000); // 30 second timeout
      
      const res = await axios.post(`${baseApiUrl}/auth.php`, fd, { 
        signal: controller.signal,
        timeout: 30000 // 30 second timeout
      });
      
      clearTimeout(timeoutId);
      
      if (!root.isConnected) return;
      if (res.data && res.data.success) {
        // Hide request form and show reset form
        requestForm.classList.add('hidden');
        resetForm.classList.remove('hidden');
        // Focus code input
        root.querySelector('#reset-code').focus();
      } else {
        showMessage(requestMessage, res.data?.message || 'Failed to process request.');
      }
    } catch (err) {
      if (timeoutId) clearTimeout(timeoutId);
      console.error('Error:', err);
      
      let errorMessage = 'An error occurred. Please try again.';
      
      if (err.name === 'AbortError') {
        errorMessage = 'Request timed out. Please check your internet connection and try again.';
      } else if (err.code === 'ECONNABORTED') {
        errorMessage = 'Connection timed out. Please try again.';
      } else if (err.response) {
        errorMessage = err.response.data?.message || 'Server error. Please try again.';
      }
      
      if (root.isConnected) showMessage(requestMessage, errorMessage);
    } finally {
      // Reset button state
      sendBtn.disabled = false;
      btnText.textContent = 'Send Reset Code';
      loadingSpinner.classList.add('hidden');
    }
  });
  
  /**
   * HANDLE PASSWORD RESET WITH VERIFICATION CODE
   * Validates 6-digit code and updates user password
   * Includes password confirmation and strength validation
   */
  resetForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    if (resetBtn.disabled) return;
    const code = root.querySelector('#reset-code').value.trim();
    const newPassword = root.querySelector('#new-password').value;
    const confirmPassword = root.querySelector('#confirm-password').value;
    
    if (!code || code.length !== 6) {
      showMessage(resetMessage, 'Please enter the 6-digit code.');
      return;
    }
    
    if (newPassword.length < 6) {
      showMessage(resetMessage, 'Password must be at least 6 characters long.');
      return;
    }
    
    if (newPassword !== confirmPassword) {
      showMessage(resetMessage, 'Passwords do not match.');
      return;
    }
    
    resetBtn.disabled = true;
    try {
      const fd = new FormData();
      fd.append('operation', 'resetPassword');
      fd.append('json', JSON.stringify({ 
        code, 
        newPassword 
      }));
      
      const res = await axios.post(`${baseApiUrl}/auth.php`, fd);
      
      if (!root.isConnected) return;
      if (res.data?.success) {
        showMessage(resetMessage, 'Password reset successfully. You can sign in with your new password.', 'success');
        onSuccess();
      } else {
        showMessage(resetMessage, res.data?.message || 'Failed to reset password.');
        resetBtn.disabled = false;
      }
    } catch (err) {
      console.error('Error:', err);
      if (root.isConnected) showMessage(resetMessage, 'An error occurred. Please try again.');
      resetBtn.disabled = false;
    }
  });

  // Password toggle functionality
  if (toggle && pwdInput) {
    toggle.addEventListener('click', () => {
      const isPassword = pwdInput.type === 'password';
      pwdInput.type = isPassword ? 'text' : 'password';
      toggle.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    });
  }
  
  // Password strength checking
  pwdInput.addEventListener('input', () => {
    const password = pwdInput.value;
    const strengthDiv = root.querySelector('#password-strength');
    
    if (password.length === 0) {
      strengthDiv.classList.add('hidden');
      return;
    }
    
    strengthDiv.classList.remove('hidden');
    const strength = checkPasswordStrength(password);
    updatePasswordStrengthIndicator(strength);
  });
  
  // Code input formatting (only allow numbers)
  root.querySelector('#reset-code').addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/\D/g, '').substring(0, 6);
  });
  
  /**
   * EVALUATE PASSWORD STRENGTH SCORE
   * Checks multiple criteria: length, case, numbers, special characters
   * Returns strength score from 0-4 for visual indicator
   */
  function checkPasswordStrength(password) {
    let score = 0;
    
    if (password.length >= 8) score++;
    if (/[a-z]/.test(password)) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    
    return Math.min(score, 4);
  }
  
  /**
   * UPDATE PASSWORD STRENGTH VISUAL INDICATOR
   * Changes color and text based on password strength score
   * Provides real-time feedback to encourage strong passwords
   */
  function updatePasswordStrengthIndicator(strength) {
    const strengthText = root.querySelector('#strength-text');
    const strength1 = root.querySelector('#strength-1');
    const strength2 = root.querySelector('#strength-2');
    const strength3 = root.querySelector('#strength-3');
    const strength4 = root.querySelector('#strength-4');
    
    const colors = ['bg-red-500', 'bg-orange-500', 'bg-yellow-500', 'bg-green-500'];
    const texts = ['Very Weak', 'Weak', 'Fair', 'Strong'];
    
    // Reset all indicators
    [strength1, strength2, strength3, strength4].forEach((el, index) => {
      el.className = `w-2 h-2 rounded-full ${index < strength ? colors[strength - 1] : 'bg-gray-300'}`;
    });
    
    strengthText.textContent = texts[strength - 1] || '';
    strengthText.className = `ml-2 ${strength >= 3 ? 'text-green-600' : strength >= 2 ? 'text-yellow-600' : 'text-red-600'}`;
  }
  
  /**
   * DISPLAY FEEDBACK MESSAGE TO USER
   * Shows success or error messages with appropriate styling
   * Auto-hides success messages after timeout
   */
  function showMessage(element, message, type) {
    element.textContent = message;
    element.className = `text-sm ${type === 'success' ? 'text-green-600' : 'text-red-600'}`;
    element.classList.remove('hidden');
    
  }
}
