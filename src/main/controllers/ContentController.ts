import { GET, route } from 'awilix-express';
import { Request, Response } from 'express';

// Only the listed paths are routed, so no URL can choose which template is rendered.
export const CONTENT_PAGES: Record<string, string> = {
  '/get-started': 'content/get-started/index',
  '/documentation': 'content/documentation/index',
  '/documentation/consumer-guidance': 'content/documentation/consumer-guidance',
  '/documentation/producer-onboarding': 'content/documentation/producer-onboarding',
  '/help': 'content/help/index',
  '/privacy': 'content/privacy',
};

export default class ContentController {
  public get(req: Request, res: Response): void {
    // req.path, not req.route.path: every page shares one route whose path is the whole list.
    res.render(CONTENT_PAGES[req.path.replace(/(.)\/$/, '$1')]);
  }
}

// Applied by hand so the table stays the only list of pages.
for (const path of Object.keys(CONTENT_PAGES)) {
  route(path)(ContentController.prototype, 'get');
}
GET()(ContentController.prototype, 'get');
