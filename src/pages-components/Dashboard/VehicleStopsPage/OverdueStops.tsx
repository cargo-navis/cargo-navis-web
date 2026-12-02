import * as React from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { track } from '@/lib/analytics';
import { useConfirmPastVehicleStops } from '@/lib/hooks/api/vehicleStops';
import { cn } from '@/lib/utils';
import { pluralCount, type PluralForms } from '@/lib/utils/plural';
import { showErrorToast, showSuccessToast } from '@/lib/utils/toast';
import { Icon } from '@/ui';

import { STATUS_TEXT } from '../ShipmentsPage/shared/tones';

/** Unfinished stops dated before today: „1 nepotvrđen utovar ili istovar”, „175 nepotvrđenih utovara i istovara”. */
const UNCONFIRMED: PluralForms = [
  'nepotvrđen utovar ili istovar',
  'nepotvrđena utovara i istovara',
  'nepotvrđenih utovara i istovara',
];

/** „Potvrditi 175 prošlih utovara i istovara?”. */
const PAST: PluralForms = ['prošli utovar ili istovar', 'prošla utovara i istovara', 'prošlih utovara i istovara'];

/** „175 utovara i istovara potvrđeno”. */
const CONFIRMED: PluralForms = [
  'utovar ili istovar potvrđen',
  'utovara i istovara potvrđena',
  'utovara i istovara potvrđeno',
];

/** „175 nepotvrđenih utovara i istovara s prošlim datumom”. */
export function overdueStopsLabel(count: number) {
  return `${pluralCount(count, UNCONFIRMED)} s prošlim datumom`;
}

/**
 * How many of the vehicle's loadings and unloadings are dated before today and still unconfirmed (nothing when none):
 * they are left out of the route, which starts from today. With `vehicle`, „Potvrdi prošle utovare i istovare”
 * confirms them all at once (after a confirm dialog), without notifying the client or the driver.
 */
export function OverdueStops({
  count,
  vehicle,
  className,
}: {
  count: number;
  vehicle?: { id: string; registration: string };
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const { mutateAsync: confirmPast, isPending } = useConfirmPastVehicleStops();
  if (count <= 0) return null;

  async function handleConfirm() {
    if (!vehicle) return;
    try {
      const { confirmedCount } = await confirmPast(vehicle.id);
      track('past stops confirmed', { stop_count: confirmedCount });
      showSuccessToast({ title: pluralCount(confirmedCount, CONFIRMED), description: vehicle.registration });
      setOpen(false);
    } catch {
      showErrorToast({ title: 'Utovari i istovari nisu potvrđeni', description: 'Pokušaj ponovno.' });
    }
  }

  return (
    <span className={cn('flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1', className)}>
      <Tooltip>
        <TooltipTrigger render={<span className={cn('w-fit text-xs', STATUS_TEXT.warning)} />}>
          {overdueStopsLabel(count)}
        </TooltipTrigger>
        <TooltipContent>Utovari i istovari s datumom prije danas koje nitko nije potvrdio.</TooltipContent>
      </Tooltip>
      {vehicle && (
        <>
          {/* Wraps instead of widening the row: on a phone the label is wider than the timeline column. */}
          <Button
            className="h-auto min-h-6 max-w-full py-1 text-left whitespace-normal"
            size="xs"
            variant="outline"
            onClick={() => setOpen(true)}
          >
            <Icon data-icon="inline-start" icon="IconChecks" size="xs" /> Potvrdi prošle utovare i istovare ({count})
          </Button>
          <AlertDialog open={open} onOpenChange={setOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogMedia>
                  <Icon icon="IconChecks" size="m" />
                </AlertDialogMedia>
                <AlertDialogTitle>Potvrditi {pluralCount(count, PAST)}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Svi utovari i istovari vozila {vehicle.registration} s datumom prije danas bit će potvrđeni, redom po
                  datumu. Klijent i vozač neće dobiti obavijest. Svaku potvrdu možeš kasnije poništiti zasebno.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Odustani</AlertDialogCancel>
                <AlertDialogAction loading={isPending} onClick={() => void handleConfirm()}>
                  <Icon data-icon="inline-start" icon="IconCheck" size="s" /> Potvrdi {count}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </span>
  );
}
