const init = jest.fn();
const error = jest.fn();

jest.mock('i18next', () => ({ __esModule: true, default: {}, init }));
jest.mock('i18next-http-middleware', () => ({ handle: () => jest.fn() }));
jest.mock('../../../main/modules/logging', () => ({ Logger: { getLogger: () => ({ error }) } }));

import { I18next } from '../../../main/modules/i18next';

describe('I18next', () => {
  beforeEach(() => {
    init.mockReset();
    error.mockReset();
  });

  test('a_failure_to_load_the_page_text_should_be_logged', async () => {
    init.mockReturnValue(Promise.reject(new Error('bad locale')));

    new I18next().enableFor({ use: jest.fn() } as never);
    await new Promise(resolve => setImmediate(resolve));

    expect(error).toHaveBeenCalledWith('Could not load the page text: bad locale');
  });

  test('loading_the_page_text_should_log_nothing', async () => {
    init.mockReturnValue(Promise.resolve());

    new I18next().enableFor({ use: jest.fn() } as never);
    await new Promise(resolve => setImmediate(resolve));

    expect(error).not.toHaveBeenCalled();
  });
});
