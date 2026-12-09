import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { type Client, type ShipmentDraft, updateClient } from '@/lib/api';
import type { CompanyAddressInput } from '@/lib/api/clients.d';
import type { SuggestedNewClientAddress } from '@/lib/api/shipment-drafts.d';
import { showErrorToast, showSuccessToast } from '@/lib/utils/toast';

interface UseSuggestedClientAddressArgs {
  draft?: ShipmentDraft;
  /** The client currently selected on the shipment form; the banner only shows when one is picked. */
  clientId: string;
  /** Called with the id of the newly added address after the client was patched. */
  onAddressAdded(addressId: string): void;
}

function getSuggestion(draft?: ShipmentDraft): SuggestedNewClientAddress | undefined {
  const suggestion = draft?.suggestedNewClientAddress ?? draft?.aiExtractedData?.suggestedNewClientAddress;
  // Without a street and a postal code there is nothing the client form would accept.
  return suggestion?.streetName && suggestion.postalCodeId ? suggestion : undefined;
}

/**
 * Drives the banner offering to add an AI-recognised address to the already picked client. Reads the suggestion from
 * the draft, patches the client via `updateClient` when the user accepts, and hands the new address id back so the
 * shipment form can pre-select it.
 */
export function useSuggestedClientAddress({ draft, clientId, onAddressAdded }: UseSuggestedClientAddressArgs) {
  const [isHandled, setIsHandled] = useState(false);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const suggested = getSuggestion(draft);

  async function addToClient() {
    if (!suggested || !clientId || saving) return;
    const client = queryClient.getQueryData<Client[]>(['clients'])?.find((item) => item.id === clientId);
    if (!client) {
      showErrorToast({ title: 'Klijent nije pronađen', description: 'Osvježi stranicu i pokušaj ponovno.' });
      return;
    }
    const existingIds = new Set(client.addresses.map((address) => address.id));
    const addresses: CompanyAddressInput[] = [
      ...client.addresses.map((address) => ({
        id: address.id,
        label: address.label,
        streetName: address.streetName,
        postalCodeId: address.postalCodeId,
      })),
      { label: null, streetName: suggested.streetName!, postalCodeId: suggested.postalCodeId! },
    ];
    setSaving(true);
    try {
      const saved = await updateClient(client.id, {
        name: client.name,
        addresses,
        taxId: client.taxId,
        termsOfPayment: client.termsOfPayment,
      });
      const added = saved?.addresses.find((address) => !existingIds.has(address.id));
      if (added) onAddressAdded(added.id);
      await queryClient.invalidateQueries({ queryKey: ['clients'], type: 'all' });
      showSuccessToast({ title: 'Adresa dodana klijentu' });
      setIsHandled(true);
    } catch {
      showErrorToast({ title: 'Adresa nije dodana', description: 'Pokušaj ponovno.' });
    } finally {
      setSaving(false);
    }
  }

  function hideSuggestion() {
    setIsHandled(true);
  }

  return {
    suggested,
    isBannerVisible: !!suggested && !isHandled && !!clientId,
    saving,
    addToClient,
    hideSuggestion,
  };
}
