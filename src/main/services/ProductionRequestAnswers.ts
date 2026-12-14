import { ProductionRequestDetail } from './ProductionRequests';
import { SummaryRow } from './answers';

export const CALL_VOLUMES = [
  { value: 'low', text: 'Low', hint: { text: 'Under 1,000 calls per day' } },
  { value: 'medium', text: 'Medium', hint: { text: '1,000 to 100,000 calls per day' } },
  { value: 'high', text: 'High', hint: { text: 'Over 100,000 calls per day' } },
];

export const ORGANISATION_TYPES = [
  { value: 'hmcts', text: 'HMCTS' },
  { value: 'moj', text: 'Ministry of Justice' },
  { value: 'other-government', text: 'Other government department/public body' },
  { value: 'external', text: 'Other external organisation' },
];

export const OWN_TEAM_ONLY = 'own-team';
export const DATA_RECIPIENTS = [
  { value: OWN_TEAM_ONLY, text: 'Me/my immediate team only' },
  { value: 'other-hmcts', text: 'Other HMCTS teams' },
  { value: 'wider-moj', text: 'Wider MOJ' },
  { value: 'other-government', text: 'Another government department/public body' },
  { value: 'supplier', text: 'Supplier/contract/delivery partner' },
  { value: 'external', text: 'Other external organisation' },
  { value: 'public', text: 'The data will be published or used in a public-facing service' },
];

export const DATA_COMBINED = [
  { value: 'no', text: 'No' },
  { value: 'yes', text: 'Yes' },
  { value: 'unsure', text: 'Unsure' },
];

// A value no option has is shown as stored.
export function answerLabel(options: { value: string; text: string }[], value: string): string {
  return options.find(option => option.value === value)?.text ?? value;
}

type StoredAnswers = Pick<
  ProductionRequestDetail,
  | 'goLiveDate'
  | 'callVolume'
  | 'dataRequest'
  | 'dataRecipients'
  | 'dataRecipientsExplanation'
  | 'dataCombined'
  | 'dataCombinedDescription'
  | 'proposedOutputs'
>;

// Every triage answer is optional: older requests carry only proposedOutputs.
export function storedAnswerRows(request: StoredAnswers): SummaryRow[] {
  return [
    { key: 'Go-live date', value: formatDay(request.goLiveDate) },
    { key: 'Expected call volume', value: answerLabel(CALL_VOLUMES, request.callVolume) },
    ...(request.dataRequest ? [{ key: 'Data request', value: request.dataRequest }] : []),
    ...(request.dataRecipients?.length
      ? [
          {
            key: 'Who will have access to, or receive, the data?',
            value: request.dataRecipients.map(value => answerLabel(DATA_RECIPIENTS, value)).join(', '),
          },
        ]
      : []),
    ...(request.dataRecipientsExplanation
      ? [{ key: 'Who will receive the data and why', value: request.dataRecipientsExplanation }]
      : []),
    ...(request.dataCombined
      ? [
          {
            key: 'Will you combine or link the API data with other data?',
            value: answerLabel(DATA_COMBINED, request.dataCombined),
          },
        ]
      : []),
    ...(request.dataCombinedDescription
      ? [{ key: 'Other data and what the combined data will be used for', value: request.dataCombinedDescription }]
      : []),
    ...(request.proposedOutputs ? [{ key: 'Proposed outputs', value: request.proposedOutputs }] : []),
  ];
}

// Formatted in UTC so a go-live date never shifts by a day.
function formatDay(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    date
  );
}
