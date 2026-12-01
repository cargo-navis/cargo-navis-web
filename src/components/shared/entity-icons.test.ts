import { describe, expect, it } from 'vitest';

import { ENTITY_ICON } from './entity-icons';

describe('ENTITY_ICON', () => {
  it('never gives a client and a contractor the same icon', () => {
    expect(ENTITY_ICON.client).not.toBe(ENTITY_ICON.contractor);
    expect(ENTITY_ICON.company).not.toBe(ENTITY_ICON.client);
  });

  it('shows the contractor icon on agency shipments', () => {
    expect(ENTITY_ICON.agency).toBe(ENTITY_ICON.contractor);
  });
});
