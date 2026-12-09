/**
 * Shipment form (DECISIONS §5 „Nalog form”, lab /nalog-form): new, copy, from draft (✦ AI marks, file banner, suggested
 * client banner) and edit. Left card: shipment (client + „Novi klijent”, price, external reference, KAN-112 recipients,
 * „Tko vozi?” radio cards → contractor, its price, live margin + margin %) and notes; right: cargos, each with its
 * loading / unloading in a dialog (the parked „per teret” entry; „Ruta pa tereti” is not built). Validation on blur and
 * on save; the primary action is always enabled and jumps to the first problem; actions in a sticky bottom bar.
 *
 * Behaviour and API calls are the pre-redesign ShipmentForm's: the same yup schema and payload transforms, create /
 * update / agency create / update / convert to and from agency, draftId on create. After creating an own shipment: the
 * Assign vehicle page („Korak 2”).
 */

import { useRouter } from 'next/router';
import * as React from 'react';
import * as Yup from 'yup';

import { useDiscardGuard } from '@/components/shared/discard-changes';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { track } from '@/lib/analytics';
import { getShipmentDraftDocumentUrl, type Shipment, type ShipmentDraft } from '@/lib/api';
import type { Tenant } from '@/lib/api/tenant.d';
import {
  useClients,
  useContractors,
  useConvertShipmentToAgency,
  useConvertShipmentToRegular,
  useCreateAgencyShipment,
  useCreateShipment,
  useEmployees,
  useNotifyShipmentDrivers,
  useUpdateAgencyShipment,
  useUpdateShipment,
} from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { NOTIFICATION_EMAIL_LIMIT } from '@/lib/utils/notificationEmails';
import { plural } from '@/lib/utils/plural';
import { closeToast, showErrorToast, showSuccessToast } from '@/lib/utils/toast';
import { isStopCompleted } from '@/lib/utils/vehicleStops';
import { Icon } from '@/ui';

import type { SavedPartner } from '../../Partners/hooks';
import { PartnerForm } from '../../Partners/PartnerForm';
import { getAddedStops, getAddedStopsToast, getDriversNotifiedToast, getStopDriverIds } from '../driverNotifications';
import { assignVehicleHref } from '../shared/actions';
import { formatEuro, formatKg, formatNumber } from '../shared/format';
import { CargoList } from './CargoCard';
import { Section, type ShipmentFormApi, ShipmentFormProvider } from './form-context';
import { useSuggestedClient, useSuggestedClientAddress } from './hooks';
import { getShipmentSchema } from './schema';
import { NoteFields, ShipmentFormFields } from './ShipmentFormFields';
import type { ShipmentFields } from './types.d';
import { transformFormDataToAgencyPayload, transformFormDataToPayload } from './utils';
import {
  aiFieldsOf,
  autoLdm,
  fieldDomId,
  fieldKeyOf,
  fieldOrder,
  parseNumber,
  patchCargo,
  type ShipmentFormValues,
  toShipmentFields,
} from './values';

export type ShipmentFormMode = 'new' | 'copy' | 'draft' | 'edit';

/** Every problem, keyed by the form's field keys (first message per field). */
function validate(schema: Yup.AnyObjectSchema, values: ShipmentFormValues): Record<string, string> {
  try {
    schema.validateSync(toShipmentFields(values), { abortEarly: false });
    return {};
  } catch (error) {
    if (!(error instanceof Yup.ValidationError)) throw error;
    const errors: Record<string, string> = {};
    for (const item of error.inner.length ? error.inner : [error]) {
      const key = fieldKeyOf(item.path, values.cargo);
      if (key && !errors[key]) errors[key] = item.message;
    }
    return errors;
  }
}

export function ShipmentForm({
  mode,
  initial,
  tenant,
  shipment,
  draft,
  cancelHref,
}: {
  mode: ShipmentFormMode;
  initial: ShipmentFormValues;
  tenant: Tenant;
  /** Edit: the saved shipment. */
  shipment?: Shipment;
  draft?: ShipmentDraft;
  /** Where „Odustani” goes. */
  cancelHref: string;
}) {
  const router = useRouter();
  const isEdit = mode === 'edit';
  const { data: clients = [] } = useClients();
  const { data: contractors = [] } = useContractors();
  const { data: employees } = useEmployees({ includeDeleted: true });
  const { mutateAsync: createShipment } = useCreateShipment();
  const { mutateAsync: updateShipment } = useUpdateShipment();
  const { mutateAsync: createAgencyShipment } = useCreateAgencyShipment();
  const { mutateAsync: updateAgencyShipment } = useUpdateAgencyShipment();
  const { mutateAsync: notifyShipmentDrivers } = useNotifyShipmentDrivers();
  const { mutateAsync: convertToAgency } = useConvertShipmentToAgency();
  const { mutateAsync: convertToRegular } = useConvertShipmentToRegular();

  const [values, setValues] = React.useState<ShipmentFormValues>(initial);
  const [baseline, setBaseline] = React.useState<ShipmentFormValues>(initial);
  const [touched, setTouched] = React.useState<Set<string>>(() => new Set());
  const [triedToSave, setTriedToSave] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [ai, setAi] = React.useState<Set<string>>(() => (mode === 'draft' ? aiFieldsOf(initial) : new Set()));
  const [partnerDialog, setPartnerDialog] = React.useState<'client' | 'contractor' | null>(null);
  const [partnerDirty, setPartnerDirty] = React.useState(false);

  const schema = React.useMemo(() => getShipmentSchema(tenant.id), [tenant.id]);
  const errors = React.useMemo(() => validate(schema, values), [schema, values]);
  const order = fieldOrder(values);
  const problems = [
    ...order.filter((key) => errors[key]),
    ...Object.keys(errors).filter((key) => !order.includes(key)),
  ];
  const errorCount = problems.length;
  const dirty = JSON.stringify(values) !== JSON.stringify(baseline);

  const suggested = useSuggestedClient({ draft, onOpenClientForm: () => setPartnerDialog('client') });
  const suggestedAddress = useSuggestedClientAddress({
    draft,
    clientId: values.clientId,
    onAddressAdded: (addressId) => setValues((current) => ({ ...current, clientAddressId: addressId })),
  });

  // KAN-112: a new shipment starts from the client's automatic contacts, filled in whenever a client is picked (today's
  // NotificationEmailsField); a saved shipment keeps its own list. Filling for the starting client isn't a change.
  const autofilledClient = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (isEdit) return;
    const client = clients.find((item) => item.id === values.clientId);
    if (!client || autofilledClient.current === client.id) return;
    const isStart = autofilledClient.current === undefined && values.clientId === initial.clientId;
    autofilledClient.current = client.id;
    const notificationEmails = (client.notificationEmails ?? [])
      .filter((contact) => contact.alwaysNotify)
      .map((contact) => contact.email)
      .slice(0, NOTIFICATION_EMAIL_LIMIT);
    setValues((current) => ({ ...current, notificationEmails }));
    if (isStart) setBaseline((current) => ({ ...current, notificationEmails }));
  }, [isEdit, clients, values.clientId, initial.clientId]);

  const clearAi = (field?: string) => {
    if (!field) return;
    setAi((current) => {
      if (!current.has(field)) return current;
      const next = new Set(current);
      next.delete(field);
      return next;
    });
  };

  const api: ShipmentFormApi = {
    values,
    tenantId: tenant.id,
    clients,
    contractors,
    set: (patch, field) => {
      setValues((current) => ({ ...current, ...patch }));
      clearAi(field);
    },
    setCargo: (key, patch, field) => {
      setValues((current) => ({
        ...current,
        cargo: current.cargo.map((cargo) => (cargo.key === key ? patchCargo(cargo, patch) : cargo)),
      }));
      clearAi(field);
    },
    errorOf: (field) => (touched.has(field) || triedToSave ? errors[field] : undefined),
    touch: (field) =>
      setTouched((current) => {
        if (current.has(field)) return current;
        const next = new Set(current);
        next.add(field);
        return next;
      }),
    ai,
    aiSource: draftSourceWord(draft),
  };

  const leave = React.useCallback(() => void router.push(cancelHref), [router, cancelHref]);
  const guard = useDiscardGuard({ dirty: dirty && !saving, onClose: leave });

  async function handleSave() {
    if (errorCount > 0) {
      setTriedToSave(true);
      const element = document.getElementById(fieldDomId(problems[0]));
      element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element?.focus({ preventScroll: true });
      return;
    }

    // Today's handleSubmit: the schema's cast values go through today's transforms.
    const data = schema.validateSync(toShipmentFields(values), { abortEarly: false }) as ShipmentFields;
    setSaving(true);
    try {
      if (isEdit && shipment) {
        let saved: Shipment | undefined;
        const wasAgency = shipment.isAgency;
        if (wasAgency && data.isAgency) {
          await updateAgencyShipment({
            id: shipment.id,
            ...transformFormDataToAgencyPayload(data, { tenantId: tenant.id }),
          });
        } else if (wasAgency && !data.isAgency) {
          // Conversion drops the outgoing order and keeps the cargo on the remaining one, then a plain patch.
          await convertToRegular({ id: shipment.id });
          saved = await updateShipment({
            id: shipment.id,
            ...transformFormDataToPayload(data, { tenantId: tenant.id }),
          });
        } else if (data.isAgency) {
          // Conversion only creates the outgoing order for the carrier; the rest goes through a patch afterwards.
          await convertToAgency({
            id: shipment.id,
            transportContractorId: data.transportContractorId,
            ...(data.transportContractorId !== tenant.id && data.transportContractorAddressId
              ? { transportContractorAddressId: data.transportContractorAddressId }
              : {}),
            contractorPrice: data.agencyPrice ?? 0,
          });
          await updateAgencyShipment({
            id: shipment.id,
            ...transformFormDataToAgencyPayload(data, { tenantId: tenant.id }),
          });
        } else {
          saved = await updateShipment({
            id: shipment.id,
            ...transformFormDataToPayload(data, { tenantId: tenant.id }),
          });
        }
        track('shipment updated', { type: data.isAgency ? 'agency' : 'own' });
        const addedStops = getAddedStops(shipment.vehicleStops, saved?.vehicleStops);
        if (saved && addedStops.length > 0) showAddedStopsToast(saved, addedStops);
        else showSuccessToast({ title: `Nalog #${shipment.orderNumber} ažuriran` });
        setBaseline(values);
        void router.push(cancelHref);
        return;
      }

      const draftId = draft?.id;
      const created = data.isAgency
        ? await createAgencyShipment(transformFormDataToAgencyPayload(data, { draftId, tenantId: tenant.id }))
        : await createShipment(transformFormDataToPayload(data, { draftId, tenantId: tenant.id }));
      track('shipment created', {
        source: mode === 'draft' ? 'pdf' : mode === 'copy' ? 'copy' : 'manual',
        type: data.isAgency ? 'agency' : 'own',
        cargo_count: values.cargo.length,
      });
      showSuccessToast({ title: `Nalog #${created.orderNumber} dodan` });
      setBaseline(values);
      // Own shipment: step 2, the Assign vehicle page. Agency: the contractor drives, back to the list (today).
      void router.push(data.isAgency ? '/dashboard/shipments' : assignVehicleHref(created.id, { created: true }));
    } catch (error) {
      console.error(error);
      const status = (error as { response?: { status?: number } })?.response?.status;
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      if (status === 409 && message) {
        showErrorToast({ title: message });
      } else if ((status === 400 || status === 404) && message && /address/i.test(message)) {
        showErrorToast({
          title: 'Adresa klijenta ili podvozara nije odabrana ili više ne postoji.',
          description: 'Osvježi stranicu i pokušaj ponovno.',
        });
      } else {
        showErrorToast({ title: 'Dogodila se greška s unosom naloga', description: 'Pokušaj ponovno.' });
      }
      setSaving(false);
    }
  }

  // Cargo added on edit gets its stops from the backend without the Assign vehicle step, so the driver hears of
  // them only from „Obavijesti vozača”.
  function showAddedStopsToast(saved: Shipment, addedStops: NonNullable<Shipment['vehicleStops']>) {
    const withDriver = getStopDriverIds(addedStops).length > 0;
    const toastId = showSuccessToast({
      ...getAddedStopsToast({ orderNumber: saved.orderNumber, addedStops, employees }),
      timeout: 10_000,
      ...(withDriver && {
        action: {
          label: 'Obavijesti vozača',
          onClick: () => {
            closeToast(toastId);
            void notifyDriversOf(saved);
          },
        },
      }),
    });
  }

  async function notifyDriversOf(saved: Shipment) {
    // Same rule as the detail button: an unfinished stop already has a message.
    const again = (saved.vehicleStops ?? []).some((stop) => !isStopCompleted(stop) && !!stop.messageSentAt);
    try {
      const notifiedStops = await notifyShipmentDrivers(saved.id);
      if (notifiedStops.length === 0) {
        showErrorToast({ title: 'Obavijest nije poslana', description: 'Nijedan vozač nije primio poruku.' });
        return;
      }
      track('drivers notified', { entry: 'saved', again });
      const clientName = clients.find((client) => client.id.toString() === saved.clientId)?.name;
      showSuccessToast(
        getDriversNotifiedToast({ notifiedStops, employees, clientName, orderNumber: saved.orderNumber })
      );
    } catch (error) {
      console.error(error);
      showErrorToast({ title: 'Obavijest nije poslana', description: 'Pokušaj ponovno.' });
    }
  }

  function handlePartnerSaved(saved: SavedPartner) {
    const kind = partnerDialog;
    setPartnerDialog(null);
    setPartnerDirty(false);
    suggested.clearClientFormValues();
    if (!saved.id) return;
    // A merge into an existing partner (same tax id) reports the address it just added.
    const firstAddressId = saved.addressId ?? saved.partner?.addresses[0]?.id ?? '';
    if (kind === 'client') {
      suggested.hideSuggestion();
      api.set({ clientId: saved.id, clientAddressId: firstAddressId }, 'clientId');
    } else {
      api.set({ transportContractorId: saved.id, transportContractorAddressId: firstAddressId });
    }
  }

  function closePartnerDialog() {
    setPartnerDialog(null);
    setPartnerDirty(false);
    suggested.clearClientFormValues();
  }

  // Outside click / Esc / „Odustani”: close at once when nothing was typed, else ask „Odbaciti promjene?”.
  const partnerGuard = useDiscardGuard({ dirty: partnerDirty, onClose: closePartnerDialog });

  return (
    <ShipmentFormProvider value={api}>
      <div className="flex flex-col gap-6">
        {mode === 'draft' && draft && (
          <DraftBanners
            addressSaving={suggestedAddress.saving}
            addressSuggestion={
              suggestedAddress.isBannerVisible
                ? {
                    placeName: suggestedAddress.suggested?.placeName ?? undefined,
                    streetName: suggestedAddress.suggested?.streetName ?? undefined,
                  }
                : undefined
            }
            draft={draft}
            suggestion={suggested.isBannerVisible ? suggested.suggestedClient : undefined}
            onAddSuggested={suggested.confirmSuggestion}
            onAddSuggestedAddress={() => void suggestedAddress.addToClient()}
            onDismissSuggested={suggested.hideSuggestion}
            onDismissSuggestedAddress={suggestedAddress.hideSuggestion}
          />
        )}

        <div className="grid items-start gap-6 xl:grid-cols-[440px_minmax(0,1fr)]">
          <div className="flex flex-col gap-6 rounded-xl border bg-card p-5">
            <Section title="Nalog">
              <ShipmentFormFields
                onNewClient={() => {
                  suggested.clearClientFormValues();
                  setPartnerDialog('client');
                }}
                onNewContractor={() => setPartnerDialog('contractor')}
              />
            </Section>
            <NoteFields />
          </div>
          <CargoList />
        </div>

        <SubmitBar
          errorCount={triedToSave ? errorCount : 0}
          isEdit={isEdit}
          saving={saving}
          values={values}
          onCancel={guard.requestClose}
          onSave={() => void handleSave()}
        />
      </div>
      {guard.discardDialog}

      {/* „Novi klijent” / „Novi podvozar”: Partners form in a dialog (today's NewClientModal / NewContractorModal). */}
      <Dialog open={!!partnerDialog} onOpenChange={(open) => !open && partnerGuard.requestClose()}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>{partnerDialog === 'contractor' ? 'Novi podvozar' : 'Novi klijent'}</DialogTitle>
            {partnerDialog === 'client' && suggested.clientFormInitialValues?.taxId && (
              <DialogDescription>
                Podaci iz VIES-a za {suggested.clientFormInitialValues.taxId}. Provjeri ih prije spremanja.
              </DialogDescription>
            )}
          </DialogHeader>
          {partnerDialog && (
            <PartnerForm
              inDialog
              initialValues={partnerDialog === 'client' ? suggested.clientFormInitialValues : undefined}
              kind={partnerDialog}
              onCancel={partnerGuard.requestClose}
              onDirtyChange={setPartnerDirty}
              onSaved={handlePartnerSaved}
            />
          )}
        </DialogContent>
      </Dialog>
      {partnerGuard.discardDialog}
    </ShipmentFormProvider>
  );
}

/** „iz emaila” for a draft that came by email, „iz dokumenta” for an uploaded one. */
const draftSourceWord = (draft?: ShipmentDraft) => (draft?.source === 'EMAIL' ? 'emaila' : 'dokumenta');

/** „2 tereta · 12,5 LDM · 15.500 kg · 1.850 €”, problems after a save attempt, „Odustani” + the primary action. */
function SubmitBar({
  values,
  errorCount,
  isEdit,
  saving,
  onCancel,
  onSave,
}: {
  values: ShipmentFormValues;
  errorCount: number;
  isEdit: boolean;
  saving: boolean;
  onCancel(): void;
  onSave(): void;
}) {
  const ldm = values.cargo.reduce((sum, cargo) => sum + (parseNumber(cargo.ldm) ?? autoLdm(cargo) ?? 0), 0);
  const weight = values.cargo.reduce((sum, cargo) => sum + (parseNumber(cargo.weight) ?? 0), 0);
  const price = parseNumber(values.price);
  const count = values.cargo.length;

  return (
    <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-popover px-4 py-3 shadow-lg">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="tabular-nums">
          {count} {plural(count, ['teret', 'tereta', 'tereta'])} · {formatNumber(ldm, 2)} LDM · {formatKg(weight)}
        </span>
        {price !== undefined && <span className="font-medium tabular-nums">{formatEuro(price)}</span>}
        {errorCount > 0 && (
          <span className="flex items-center gap-1 text-destructive">
            <Icon icon="IconAlertCircle" size="s" /> {errorCount}{' '}
            {plural(errorCount, ['polje treba', 'polja trebaju', 'polja treba'])} ispraviti
          </span>
        )}
      </span>
      <span className="flex gap-2">
        <Button disabled={saving} variant="ghost" onClick={onCancel}>
          Odustani
        </Button>
        <Button loading={saving} onClick={onSave}>
          {isEdit ? 'Spremi promjene' : 'Kreiraj nalog'}
        </Button>
      </span>
    </div>
  );
}

/** From draft: where the values came from (+ open the file), and the client (or new address) the backend recognised. */
function DraftBanners({
  draft,
  suggestion,
  addressSuggestion,
  addressSaving,
  onAddSuggested,
  onDismissSuggested,
  onAddSuggestedAddress,
  onDismissSuggestedAddress,
}: {
  draft: ShipmentDraft;
  suggestion?: { name?: string | null; taxId: string };
  addressSuggestion?: { placeName?: string; streetName?: string };
  addressSaving: boolean;
  onAddSuggested(): void;
  onDismissSuggested(): void;
  onAddSuggestedAddress(): void;
  onDismissSuggestedAddress(): void;
}) {
  const [opening, setOpening] = React.useState(false);
  const source = draftSourceWord(draft);

  async function openDocument() {
    if (!draft.document) return;
    setOpening(true);
    try {
      const url = await getShipmentDraftDocumentUrl(draft.id, draft.document.id, 'inline');
      window.open(url, '_blank');
    } catch (error) {
      console.error(error);
      showErrorToast({ title: 'Dokument se nije otvorio', description: 'Pokušaj ponovno.' });
    } finally {
      setOpening(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Alert variant="info">
        <AlertTitle className="break-all">
          Popunjeno iz {source} · {draft.fileName}
        </AlertTitle>
        <AlertDescription>
          Provjeri podatke prije kreiranja. Polja označena{' '}
          <Icon
            className={cn('inline-flex! size-3.5! align-[-2px] [&_svg]:size-full!')}
            icon="IconSparkles"
            size="xs"
          />{' '}
          pročitao je AI.
        </AlertDescription>
        {draft.document && (
          <AlertAction>
            <Button loading={opening} size="sm" variant="outline" onClick={() => void openDocument()}>
              <Icon data-icon="inline-start" icon="IconExternalLink" size="s" /> Otvori dokument
            </Button>
          </AlertAction>
        )}
      </Alert>
      {suggestion && (
        <Alert icon="IconUserPlus" variant="warning">
          <AlertTitle>
            Klijent iz {source}: {suggestion.name || suggestion.taxId}
          </AlertTitle>
          <AlertDescription>
            Nije među klijentima{suggestion.name ? ` (porezni broj ${suggestion.taxId})` : ''}. Dodaj ga s podacima iz
            VIES-a.
          </AlertDescription>
          <AlertAction>
            <Button size="sm" onClick={onAddSuggested}>
              Dodaj klijenta
            </Button>
            <Button size="sm" variant="ghost" onClick={onDismissSuggested}>
              Odbaci
            </Button>
          </AlertAction>
        </Alert>
      )}
      {addressSuggestion && (
        <Alert icon="IconMapPin" variant="warning">
          <AlertTitle>Nova adresa klijenta iz {source}</AlertTitle>
          <AlertDescription>
            {[addressSuggestion.streetName, addressSuggestion.placeName].filter(Boolean).join(', ') ||
              'Dodaj je klijentu da bi se mogla odabrati na nalogu.'}
          </AlertDescription>
          <AlertAction>
            <Button loading={addressSaving} size="sm" onClick={onAddSuggestedAddress}>
              Dodaj adresu
            </Button>
            <Button disabled={addressSaving} size="sm" variant="ghost" onClick={onDismissSuggestedAddress}>
              Odbaci
            </Button>
          </AlertAction>
        </Alert>
      )}
    </div>
  );
}
