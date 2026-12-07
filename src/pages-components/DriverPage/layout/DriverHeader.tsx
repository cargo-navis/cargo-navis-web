import { Logo } from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui/button';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import type { User } from '@/lib/api/user.d';
import { PRIVACY_POLICY_URL } from '@/lib/links';
import { Icon } from '@/ui';

import { getShortName } from '../utils';

export const DriverHeader: React.FC<{ account: User | undefined }> = ({ account }) => {
  const shortName = account && getShortName(account);
  return (
    // Fixed, full-width and solid: iOS Safari samples such a bar at the top edge for the installed app's status
    // bar area instead of blurring the content under it. Fixed rather than sticky, which iOS drops while scrolling.
    // No backdrop-filter here (Safari ignores such elements when sampling). 52px high: the page is padded by it and
    // the pinned next stop sticks right below it (see StopsTab).
    <header className="fixed inset-x-0 top-0 z-20 h-[52px] bg-muted">
      <div className="mx-auto flex h-full max-w-[480px] items-center justify-between gap-3 px-4">
        {/* The primary logo (brand kit: cube on a white tile + Sora 700), as on the login page. */}
        <Logo />
        {account && shortName && <AccountDrawer account={account} shortName={shortName} />}
      </div>
    </header>
  );
};

/**
 * Tapping the name: a sheet like the stop and order ones, with who is signed in and the privacy policy (drivers reach
 * the app by link and never see the login page, so this is where they find it).
 */
function AccountDrawer({ account, shortName }: { account: User; shortName: string }) {
  const description = ['Vozač', account.tenant?.name].filter(Boolean).join(' · ');
  return (
    <Drawer>
      <DrawerTrigger className="-mr-2 flex h-10 min-w-0 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground active:bg-background">
        <span className="truncate">{shortName}</span>
        <Icon icon="IconChevronDown" size="s" />
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader className="gap-1 p-4 not-last:border-b-0">
          <DrawerTitle className="text-2xl [overflow-wrap:anywhere]">{account.fullName}</DrawerTitle>
          <DrawerDescription>{description}</DrawerDescription>
        </DrawerHeader>
        <div className="flex flex-col px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <Button
            nativeButton={false}
            render={<a href={PRIVACY_POLICY_URL} rel="noopener" target="_blank" />}
            size="xl"
            variant="outline"
          >
            <Icon data-icon="inline-start" icon="IconShieldLock" size="m" />
            Politika privatnosti
            <Icon className="ml-auto" data-icon="inline-end" icon="IconArrowUpRight" size="m" />
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
