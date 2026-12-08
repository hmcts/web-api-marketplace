import config = require('config');

import { recordDecisionEnabled } from '../../../main/services/Features';

describe('Features', () => {
  test('an_environment_that_sets_the_flag_should_enable_recording_a_decision', () => {
    jest.spyOn(config, 'get').mockReturnValue(true);

    expect(recordDecisionEnabled()).toBe(true);
  });

  test('an_environment_that_leaves_the_flag_off_should_not_enable_recording_a_decision', () => {
    jest.spyOn(config, 'get').mockReturnValue(false);

    expect(recordDecisionEnabled()).toBe(false);
  });

  test('a_flag_arriving_as_a_string_should_not_enable_recording_a_decision', () => {
    jest.spyOn(config, 'get').mockReturnValue('true');

    expect(recordDecisionEnabled()).toBe(false);
  });

  afterEach(() => jest.restoreAllMocks());
});
