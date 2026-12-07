import config = require('config');

/**
 * Work still being built is shown only where it is being built. The environments it is on are
 * chosen in the chart, so turning one on is a deploy and never a code change.
 */
export function recordDecisionEnabled(): boolean {
  return config.get<boolean>('features.recordDecision') === true;
}
