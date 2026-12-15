import { expect } from 'chai';
import config from 'config';
import request from 'supertest';

import { app } from '../../main/app';

// The address is configuration, so moving the site needs no code change or release.
describe('The link back to the marketplace site', () => {
  const configured = config.get<string>('marketplaceSite.url');

  const serviceNameHref = (html: string) =>
    html
      .slice(html.indexOf('govuk-service-navigation__service-name'))
      .match(/<a href="([^"]*)" class="govuk-service-navigation__link"/)?.[1];

  const crownHref = (html: string) =>
    html.match(/<a href="([^"]*)" class="govuk-header__link govuk-header__link--homepage"/)?.[1];

  test('the_service_name_on_a_real_page_should_point_at_the_configured_site', async () => {
    await request(app)
      .get('/')
      .expect(res => {
        expect(res.status).to.equal(200);
        expect(serviceNameHref(res.text), 'service name should link to the configured site').to.equal(configured);
      });
  });

  test('the_govuk_crown_should_be_left_pointing_at_this_service', async () => {
    await request(app)
      .get('/')
      .expect(res => {
        expect(crownHref(res.text), 'crown should be untouched').to.equal('/');
      });
  });

  test('the_configured_site_should_default_to_this_service_now_the_pages_have_moved_here', () => {
    expect(configured).to.equal('/');
  });

  test('every_page_should_carry_the_link_not_just_the_home_page', async () => {
    const paths = ['/help', '/cookies', '/accessibility-statement'];
    const pages = await Promise.all(paths.map(path => request(app).get(path)));

    pages.forEach((res, index) => {
      expect(serviceNameHref(res.text), `service name on ${paths[index]}`).to.equal(configured);
    });
  });
});
