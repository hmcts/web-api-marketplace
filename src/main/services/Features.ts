import config = require('config');

// Unfinished work is switched on per environment in config, so enabling it is a deploy.
export function recordDecisionEnabled(): boolean {
  return config.get<boolean>('features.recordDecision') === true;
}
