/**
 * BuyNex BD — Accessible Client-Side Form Validation Helper
 */

export function clearFormErrors(form) {
  form.querySelectorAll('[aria-invalid="true"]').forEach((field) => {
    field.removeAttribute('aria-invalid');
  });
  form.querySelectorAll('.form-error').forEach((el) => {
    el.textContent = '';
  });
}

export function clearFieldError(field) {
  if (!field) return;
  field.removeAttribute('aria-invalid');
  const errorId = field.getAttribute('aria-describedby');
  const errorEl = errorId ? document.getElementById(errorId) : field.parentElement?.querySelector('.form-error');
  if (errorEl && errorEl.classList.contains('form-error')) {
    errorEl.textContent = '';
  }
}

export function setFieldError(field, message) {
  if (!field) return;
  field.setAttribute('aria-invalid', 'true');
  const errorId = field.getAttribute('aria-describedby');
  const errorEl = errorId ? document.getElementById(errorId) : field.parentElement?.querySelector('.form-error');
  if (errorEl) {
    errorEl.textContent = message;
  }
}

/**
 * Clears inline field error states as soon as the user corrects input.
 */
export function attachLiveErrorClear(form) {
  if (!form || form.dataset.liveErrorClearBound === 'true') return;
  form.dataset.liveErrorClearBound = 'true';

  const handleCorrection = (event) => {
    const field = event.target;
    if (field && field.getAttribute && field.getAttribute('aria-invalid') === 'true') {
      clearFieldError(field);
    }
  };

  form.addEventListener('input', handleCorrection);
  form.addEventListener('change', handleCorrection);
}

export function isValidBDPhone(value) {
  const digits = String(value || '').replace(/[^0-9]/g, '');
  // Supports 01XXXXXXXXX (11 digits) or 8801XXXXXXXXX (13 digits)
  return /^01[3-9][0-9]{8}$/.test(digits) || /^8801[3-9][0-9]{8}$/.test(digits);
}

export function isValidUrl(value) {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validates fields based on rules array:
 * [{ name: 'phone', required: true, type: 'bd-phone', label: 'Phone Number' }]
 * Supported types: 'bd-phone', 'email', 'url', 'number', 'integer'
 */
export function validateForm(form, rules) {
  clearFormErrors(form);
  let firstInvalidField = null;
  let isValid = true;

  for (const rule of rules) {
    const field = form.elements.namedItem(rule.name);
    if (!field) continue;
    const rawValue = typeof field.value === 'string' ? field.value.trim() : '';
    let errorMessage = '';

    if (rule.required && !rawValue) {
      errorMessage = `${rule.label} is required.`;
    } else if (rawValue && rule.minLength && rawValue.length < rule.minLength) {
      errorMessage = `${rule.label} must be at least ${rule.minLength} characters.`;
    } else if (rawValue && rule.maxLength && rawValue.length > rule.maxLength) {
      errorMessage = `${rule.label} must be ${rule.maxLength} characters or fewer.`;
    } else if (rawValue && rule.type === 'bd-phone' && !isValidBDPhone(rawValue)) {
      errorMessage = 'Enter a valid Bangladesh mobile number (e.g., 017XXXXXXXX).';
    } else if (rawValue && rule.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawValue)) {
      errorMessage = 'Enter a valid email address.';
    } else if (rawValue && rule.type === 'url' && !isValidUrl(rawValue)) {
      errorMessage = 'Enter a valid URL starting with http:// or https://.';
    } else if (rawValue && rule.type === 'integer') {
      if (!/^[0-9]+$/.test(rawValue)) {
        errorMessage = `${rule.label} must be a whole number.`;
      } else {
        const num = Number.parseInt(rawValue, 10);
        if (!Number.isFinite(num)) {
          errorMessage = `${rule.label} must be a valid whole number.`;
        } else if (rule.min !== undefined && num < rule.min) {
          errorMessage = `${rule.label} must be at least ${rule.min}.`;
        } else if (rule.max !== undefined && num > rule.max) {
          errorMessage = `${rule.label} must not exceed ${rule.max}.`;
        }
      }
    } else if (rawValue && rule.type === 'number') {
      const num = Number(rawValue);
      if (!Number.isFinite(num)) {
        errorMessage = `${rule.label} must be a valid number.`;
      } else if (rule.min !== undefined && num < rule.min) {
        errorMessage = `${rule.label} must be at least ${rule.min}.`;
      } else if (rule.max !== undefined && num > rule.max) {
        errorMessage = `${rule.label} must not exceed ${rule.max}.`;
      }
    }

    if (!errorMessage && typeof rule.validate === 'function') {
      const customError = rule.validate(rawValue, form);
      if (typeof customError === 'string' && customError) {
        errorMessage = customError;
      }
    }

    if (errorMessage) {
      isValid = false;
      setFieldError(field, errorMessage);
      if (!firstInvalidField) firstInvalidField = field;
    }
  }

  if (firstInvalidField) {
    firstInvalidField.focus();
  }

  return isValid;
}
