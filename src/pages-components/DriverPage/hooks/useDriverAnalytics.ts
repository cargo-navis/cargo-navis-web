import { useEffect } from 'react';

import { syncAnalyticsUser } from '@/lib/analytics';
import type { User } from '@/lib/api/user.d';

/**
 * Product analytics in the driver portal: starts PostHog as the driver once their account loaded, as the dashboard
 * shell does for dispatchers, grouped by the company that comes with the account (/api/tenant needs MANAGE_TENANT,
 * which drivers don't have). An API without it yet sends no company.
 */
export function useDriverAnalytics(account: User | undefined) {
  useEffect(() => {
    if (account) syncAnalyticsUser(account, account.tenant, 'driver');
  }, [account]);
}
