import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { pluralCount, type PluralForms } from '@/lib/utils/plural';

import { STATUS_TEXT } from '../ShipmentsPage/shared/tones';

/** Unfinished stops dated before today: „1 nepotvrđen utovar ili istovar”, „175 nepotvrđenih utovara i istovara”. */
const UNCONFIRMED: PluralForms = [
  'nepotvrđen utovar ili istovar',
  'nepotvrđena utovara i istovara',
  'nepotvrđenih utovara i istovara',
];

/** „175 nepotvrđenih utovara i istovara s prošlim datumom”. */
export function overdueStopsLabel(count: number) {
  return `${pluralCount(count, UNCONFIRMED)} s prošlim datumom`;
}

/**
 * How many of the vehicle's loadings and unloadings are dated before today and still unconfirmed (nothing when none):
 * they are left out of the route, which starts from today.
 */
export function OverdueStops({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className={cn('w-fit text-xs', STATUS_TEXT.warning, className)} />}>
        {overdueStopsLabel(count)}
      </TooltipTrigger>
      <TooltipContent>Utovari i istovari s datumom prije danas koje nitko nije potvrdio.</TooltipContent>
    </Tooltip>
  );
}
