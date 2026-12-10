import { getCatalogueApi } from './ApiCatalogue';
import { ApiSubscription, Application } from './Applications';

export interface TokenInstructions {
  url: string;
  clientId: string;
  // Always a placeholder: the full secret is only returned on create.
  clientSecret: string;
  publisherId: string;
  scope: string;
}

export interface Instructions {
  shortCode: string;
  apiTitle: string;
  token: TokenInstructions;
  // Absent where the API has no developer portal page.
  portalUrl?: string;
}

// Used when no resource app is known, rather than another API's ID.
const PUBLISHER_PLACEHOLDER = '{publisher_id}';

export async function instructionsFor(application: Application): Promise<Record<string, Instructions>> {
  const all: Record<string, Instructions> = {};
  for (const api of application.apis) {
    all[api.shortCode] = await instructionsForApi(application, api);
  }
  return all;
}

async function instructionsForApi(application: Application, api: ApiSubscription): Promise<Instructions> {
  const catalogue = await getCatalogueApi(api.shortCode);
  // Tokens are requested on the Entra app the API's roles belong to.
  const resourceAppId = catalogue?.resourceAppId || PUBLISHER_PLACEHOLDER;

  return {
    shortCode: api.shortCode,
    apiTitle: api.apiTitle,
    token: {
      url: `https://login.microsoftonline.com/${application.tenantId || '{tenant_id}'}/oauth2/v2.0/token`,
      clientId: application.clientId,
      clientSecret: '<client_secret>',
      publisherId: resourceAppId,
      scope: `${resourceAppId}/.default`,
    },
    ...(catalogue?.portalUrl ? { portalUrl: catalogue.portalUrl } : {}),
  };
}
