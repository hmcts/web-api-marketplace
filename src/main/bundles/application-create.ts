const MESSAGE = 'Creating your application. This can take up to a minute';
const DOTS_MS = 500;

export function reportCreateInProgress(
  form: HTMLFormElement,
  every: (run: () => void, ms: number) => unknown = setInterval
): void {
  let creating = false;

  form.addEventListener('submit', event => {
    if (creating) {
      event.preventDefault();
      return;
    }
    creating = true;
    holdButtons(form);
    showProgress(every);
  });

  window.addEventListener('pageshow', () => {
    creating = false;
    releaseButtons(form);
  });
}

function showProgress(every: (run: () => void, ms: number) => unknown): void {
  const status = document.getElementById('create-status');
  const message = document.getElementById('create-status-message');
  const dots = document.getElementById('create-status-dots');
  if (!status || !message || !dots) {
    return;
  }

  message.textContent = MESSAGE;
  status.hidden = false;

  if (prefersReducedMotion()) {
    dots.textContent = '...';
    return;
  }
  let shown = 0;
  every(() => (dots.textContent = '.'.repeat((shown++ % 3) + 1)), DOTS_MS);
}

function buttons(form: HTMLFormElement): HTMLElement[] {
  return Array.from(form.querySelectorAll('button:not([type="button"])'));
}

function holdButtons(form: HTMLFormElement): void {
  buttons(form).forEach(button => {
    button.setAttribute('aria-disabled', 'true');
    button.classList.add('govuk-button--disabled');
  });
}

function releaseButtons(form: HTMLFormElement): void {
  buttons(form).forEach(button => {
    button.removeAttribute('aria-disabled');
    button.classList.remove('govuk-button--disabled');
  });
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

const form = typeof document === 'undefined' ? null : document.getElementById('create-application-form');
if (form) {
  reportCreateInProgress(form as HTMLFormElement);
}
