// A second submit while the first is still waiting would repeat the change.
export function holdWhileSubmitting(form: HTMLFormElement): void {
  let submitting = false;

  form.addEventListener('submit', event => {
    if (event.defaultPrevented) {
      return;
    }
    if (submitting) {
      event.preventDefault();
      return;
    }
    submitting = true;
    buttons(form).forEach(button => button.setAttribute('aria-disabled', 'true'));
  });

  window.addEventListener('pageshow', () => {
    submitting = false;
    buttons(form).forEach(button => button.removeAttribute('aria-disabled'));
  });
}

function buttons(form: HTMLFormElement): HTMLElement[] {
  return Array.from(form.querySelectorAll('button:not([type="button"])'));
}

if (typeof document !== 'undefined') {
  document.querySelectorAll<HTMLFormElement>('form[data-hold-on-submit]').forEach(holdWhileSubmitting);
}
