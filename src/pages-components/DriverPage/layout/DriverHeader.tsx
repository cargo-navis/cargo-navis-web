import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PRIVACY_POLICY_URL } from '@/lib/links';
import { Icon } from '@/ui';

interface DriverHeaderProps {
  /** Short name on the bar („I. Horvat”). */
  driverName: string | undefined;
  /** Full name at the top of the menu. */
  driverFullName: string | undefined;
}

export const DriverHeader: React.FC<DriverHeaderProps> = ({ driverName, driverFullName }) => {
  return (
    // Fixed, full-width and solid: iOS Safari samples such a bar at the top edge for the installed app's status
    // bar area instead of blurring the content under it. Fixed rather than sticky, which iOS drops while scrolling.
    // No backdrop-filter here (Safari ignores such elements when sampling). 52px high: the page is padded by it and
    // the pinned next stop sticks right below it (see StopsTab).
    <header className="fixed inset-x-0 top-0 z-20 h-[52px] bg-muted">
      <div className="mx-auto flex h-full max-w-[480px] items-center justify-between gap-3 px-4">
        <div className="flex items-center gap-2">
          <img alt="" className="size-7" src="/logomark.svg" />
          <span className="font-medium">Cargo Navis</span>
        </div>
        {driverName && <DriverMenu driverFullName={driverFullName} driverName={driverName} />}
      </div>
    </header>
  );
};

/** Tapping the name: the full name and the privacy policy (drivers reach the app by link, never the login page). */
function DriverMenu({ driverName, driverFullName }: { driverName: string; driverFullName: string | undefined }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="-mr-2 flex h-10 min-w-0 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground data-popup-open:bg-background">
        <span className="truncate">{driverName}</span>
        <Icon icon="IconChevronDown" size="s" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {driverFullName && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="truncate">{driverFullName}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem render={<a href={PRIVACY_POLICY_URL} rel="noopener" target="_blank" />}>
          <Icon icon="IconShieldLock" size="s" /> Politika privatnosti
          <Icon className="ml-auto" icon="IconArrowUpRight" size="s" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
