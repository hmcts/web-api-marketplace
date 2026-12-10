import { lookup } from 'node:dns/promises';

import { test } from '@playwright/test';

export async function gatewayResolves(gateway: string): Promise<boolean> {
  try {
    await lookup(gateway);
    return true;
  } catch {
    test.info().annotations.push({
      type: 'skipped step',
      description: `Try It Now scenarios not checked: ${gateway} does not resolve from this runner`,
    });
    return false;
  }
}
