/**
 * @jest-environment jsdom
 */
import { holdWhileSubmitting } from '../../../main/bundles/hold-on-submit';

function page(): HTMLFormElement {
  document.body.innerHTML = `
    <form id="the-form" data-hold-on-submit>
      <button id="submit">Regenerate client secret</button>
      <button id="other" type="button">Not a submit</button>
    </form>`;
  return document.getElementById('the-form') as HTMLFormElement;
}

const submit = (form: HTMLFormElement): Event => {
  const event = new Event('submit', { cancelable: true });
  form.dispatchEvent(event);
  return event;
};
const held = (id: string) => document.getElementById(id)?.getAttribute('aria-disabled');

describe('hold-on-submit bundle', () => {
  test('the_first_submit_should_go_through_and_hold_the_submit_button', () => {
    const form = page();
    holdWhileSubmitting(form);

    expect(submit(form).defaultPrevented).toBe(false);
    expect(held('submit')).toBe('true');
    expect(held('other')).toBeNull();
  });

  test('a_second_submit_while_waiting_should_be_stopped', () => {
    const form = page();
    holdWhileSubmitting(form);

    submit(form);

    expect(submit(form).defaultPrevented).toBe(true);
  });

  test('coming_back_to_the_page_should_release_the_button', () => {
    const form = page();
    holdWhileSubmitting(form);
    submit(form);

    window.dispatchEvent(new Event('pageshow'));

    expect(held('submit')).toBeNull();
    expect(submit(form).defaultPrevented).toBe(false);
  });

  test('a_submit_already_stopped_elsewhere_should_not_hold_the_button', () => {
    const form = page();
    form.addEventListener('submit', event => event.preventDefault());
    holdWhileSubmitting(form);

    submit(form);

    expect(held('submit')).toBeNull();
  });
});
