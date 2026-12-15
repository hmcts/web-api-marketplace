import { Logger } from '../modules/logging';

const logger = Logger.getLogger('notify');

// Named after the GOV.UK Notify templates they will become.
export type EmailTemplate = 'production-request-received';

export interface Email {
  template: EmailTemplate;
  to: string;
  subject: string;
  paragraphs: string[];
  link?: { text: string; href: string };
}

// Stands in for GOV.UK Notify: nothing is sent, and the link is never logged.
export function sendEmail(email: Email): Email {
  logger.info(`GOV.UK Notify is not connected: "${email.template}" email to ${mask(email.to)} was not sent`);
  return email;
}

// Enough of the address to tell test accounts apart in a log, and no more.
function mask(address: string): string {
  const [local, domain] = address.split('@');
  return domain ? `${local.slice(0, 1)}***@${domain}` : '***';
}
