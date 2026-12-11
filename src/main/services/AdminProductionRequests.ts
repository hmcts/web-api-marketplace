import { AdminApplicationOwner } from './AdminApplications';
import { BackendError, Owner, callBackend } from './Applications';
import { FieldError } from './answers';

export interface AdminProductionRequestSummary {
  reference: string;
  applicationId?: number | null;
  applicationName: string;
  organisation: string;
  submittedAt: string;
  status: string;
}

export interface AdminProductionRequestDetail {
  reference: string;
  status: string;
  submittedAt: string;
  requester?: AdminApplicationOwner | null;
  organisation: string;
  applicationId?: number | null;
  applicationName: string;
  apis: string[];
  goLiveDate: string;
  callVolume: string;
  dataRequest?: string | null;
  proposedOutputs?: string | null;
  organisationType?: string | null;
  dataRecipients?: string[];
  dataRecipientsExplanation?: string | null;
  dataCombined?: string | null;
  dataCombinedDescription?: string | null;
}

export interface ProductionDecision {
  decision: string;
  message: string;
}

/** The statuses the backend's own decision endpoint accepts, in the order a reviewer meets them. */
export const DECISIONS = ['APPROVED', 'MORE_INFORMATION_NEEDED', 'DECLINED', 'IN_REVIEW'];

const NEEDS_A_MESSAGE = ['MORE_INFORMATION_NEEDED', 'DECLINED'];
const MESSAGE_LIMIT = 2000;
const PATH = '/admin/production-requests';

export async function listAdminProductionRequests(owner: Owner): Promise<AdminProductionRequestSummary[] | undefined> {
  try {
    return await callBackend<AdminProductionRequestSummary[]>(owner, { method: 'GET', url: PATH });
  } catch (error) {
    if (hasStatus(error, 403)) {
      return undefined;
    }
    throw error;
  }
}

export async function getAdminProductionRequest(
  owner: Owner,
  reference: string
): Promise<AdminProductionRequestDetail | undefined> {
  try {
    return await callBackend<AdminProductionRequestDetail>(owner, {
      method: 'GET',
      url: `${PATH}/${encodeURIComponent(reference)}`,
    });
  } catch (error) {
    if (hasStatus(error, 403, 404)) {
      return undefined;
    }
    throw error;
  }
}

export async function recordAdminProductionDecision(
  owner: Owner,
  reference: string,
  decision: ProductionDecision
): Promise<AdminProductionRequestDetail | undefined> {
  const message = decision.message.trim();
  try {
    return await callBackend<AdminProductionRequestDetail>(owner, {
      method: 'POST',
      url: `${PATH}/${encodeURIComponent(reference)}/decision`,
      data: { decision: decision.decision, message: message || null },
    });
  } catch (error) {
    if (hasStatus(error, 403, 404)) {
      return undefined;
    }
    throw error;
  }
}

/** The backend validates this again; checking here is what puts the reason beside the field. */
export function validateDecision(decision: ProductionDecision): FieldError[] {
  if (!DECISIONS.includes(decision.decision)) {
    return [{ name: 'decision', text: 'Select a decision' }];
  }
  const message = decision.message.trim();
  if (NEEDS_A_MESSAGE.includes(decision.decision) && !message) {
    return [{ name: 'decision-message', text: 'Tell the requester what you need or why you turned them down' }];
  }
  if (message.length > MESSAGE_LIMIT) {
    return [{ name: 'decision-message', text: `Message must be ${MESSAGE_LIMIT} characters or fewer` }];
  }
  return [];
}

function hasStatus(error: unknown, ...statuses: number[]): boolean {
  return error instanceof BackendError && error.status !== undefined && statuses.includes(error.status);
}
