import { track } from '@/lib/analytics';
import type { VehicleStop } from '@/lib/api/vehicleStops';
import { useCompleteVehicleStop, useNotifyVehicleStopDriver, useUncompleteVehicleStop } from '@/lib/hooks';
import { showErrorToast, showSuccessToast } from '@/lib/utils/toast';

import { stopConfirmWords } from '../../ShipmentsPage/shared/vehicleStopConfirm';
import { isDone } from '../stops';

function errorCode(error: unknown) {
  return (error as { response?: { data?: { errorCode?: string } } })?.response?.data?.errorCode;
}

/**
 * „Potvrdi utovar / istovar” / „Poništi potvrdu” and „Obavijesti” for one stop, in the same words as the shipment's
 * route and the driver's page.
 */
export function useStopActions(stop: VehicleStop, driverName: string | undefined) {
  const words = stopConfirmWords([
    ...(stop.loadingCargos.length ? (['loading'] as const) : []),
    ...(stop.unloadingCargos.length ? (['unloading'] as const) : []),
  ]);
  const { mutateAsync: complete, isPending: isCompleting } = useCompleteVehicleStop(stop.id);
  const { mutateAsync: uncomplete, isPending: isUncompleting } = useUncompleteVehicleStop(stop.id);
  const { mutateAsync: notify, isPending: isNotifying } = useNotifyVehicleStopDriver(stop.id);

  async function toggleDone() {
    const done = isDone(stop);
    try {
      if (done) {
        await uncomplete();
        track('stop confirmed', { entry: 'route', undo: true });
        showSuccessToast({ title: words.undone });
      } else {
        await complete();
        track('stop confirmed', { entry: 'route', undo: false });
        showSuccessToast({ title: words.confirmed });
      }
    } catch (error) {
      const code = errorCode(error);
      if (code === 'CARGO_NOT_YET_LOADED') {
        showErrorToast({
          title: 'Istovar nije potvrđen: teret još nije utovaren',
          description: 'Prvo potvrdi utovar.',
        });
      } else if (code === 'CARGO_STATUS_CHANGED_BY_LATER_STOP') {
        showErrorToast({
          title: 'Ne može se poništiti: teret je već promijenjen na kasnijem utovaru / istovaru',
          description: 'Prvo poništi kasniji.',
        });
      } else {
        showErrorToast({ title: 'Promjena nije spremljena', description: 'Pokušaj ponovno.' });
      }
    }
  }

  async function notifyDriver() {
    try {
      await notify();
      showSuccessToast({ title: driverName ? `${driverName} obaviješten` : 'Vozač obaviješten' });
    } catch {
      showErrorToast({ title: 'Obavijest nije poslana', description: 'Pokušaj ponovno.' });
    }
  }

  return { words, toggleDone, notifyDriver, isToggling: isCompleting || isUncompleting, isNotifying };
}
