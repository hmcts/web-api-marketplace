import { statusText } from '../../../main/services/RequestStatus';

describe('RequestStatus', () => {
  test.each([
    ['SUBMITTED', 'Submitted'],
    ['IN_REVIEW', 'In review'],
    ['MORE_INFORMATION_NEEDED', 'More information needed'],
    ['APPROVED', 'Approved'],
    ['DECLINED', 'Declined'],
    ['SOMETHING_NEW', 'SOMETHING_NEW'],
  ])('the_status_%s_should_read_as_%s', (status, text) => {
    expect(statusText(status)).toBe(text);
  });
});
