import { describe, expect, it } from 'vitest';

import { scrubDriverLink } from '.';

describe('scrubDriverLink', () => {
  it('replaces the driver link token in every URL property', () => {
    const properties: Record<string, unknown> = {
      $current_url: 'https://app.cargo-navis.com/driver/eyJhbGciOi.secret-token?vehicleStopId=s1',
      $pathname: '/driver/eyJhbGciOi.secret-token',
      $referrer: 'https://app.cargo-navis.com/driver/abc#top',
      $prev_pageview_pathname: '/driver/abc/',
    };
    scrubDriverLink(properties);
    expect(properties).toEqual({
      $current_url: 'https://app.cargo-navis.com/driver/[token]?vehicleStopId=s1',
      $pathname: '/driver/[token]',
      $referrer: 'https://app.cargo-navis.com/driver/[token]#top',
      $prev_pageview_pathname: '/driver/[token]/',
    });
  });

  it('leaves the installed app, the dashboard and other values alone', () => {
    const properties: Record<string, unknown> = {
      $current_url: 'https://app.cargo-navis.com/driver?shipmentId=s1',
      $pathname: '/dashboard/shipments/42',
      count: 3,
    };
    scrubDriverLink(properties);
    expect(properties).toEqual({
      $current_url: 'https://app.cargo-navis.com/driver?shipmentId=s1',
      $pathname: '/dashboard/shipments/42',
      count: 3,
    });
  });
});
