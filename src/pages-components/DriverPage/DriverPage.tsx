import NextHead from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';

import { track } from '@/lib/analytics';
import { useDriverAccount, useDriverShipments, useDriverStops, useRefreshDriverStops } from '@/lib/hooks/api/driver';

import { getDriverPageState } from './getDriverPageState';
import { useDriverAnalytics } from './hooks/useDriverAnalytics';
import { useDriverSession } from './hooks/useDriverSession';
import { InstallGate } from './install/InstallGate';
import { isIos } from './install/installHint';
import { InstallHintCard } from './install/InstallHintCard';
import { registerDriverServiceWorker } from './install/registerDriverServiceWorker';
import { isInstalledApp, useInstallPrompt } from './install/useInstallPrompt';
import { DriverHeader } from './layout/DriverHeader';
import { DriverStatusScreen } from './layout/DriverStatusScreen';
import { type DriverTab, DriverTabs } from './layout/DriverTabs';
import { NotificationsCard } from './notifications/NotificationsCard';
import { useDriverPushNotifications } from './notifications/useDriverPushNotifications';
import { useServiceWorkerMessages } from './notifications/useServiceWorkerMessages';
import { ShipmentsTab } from './shipments/ShipmentsTab';
import { StopsTab } from './stops/StopsTab';
import { getShortName } from './utils';

function getQueryValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export const DriverPage = () => {
  const router = useRouter();
  // `/driver/{token}` is the link the driver got from their superior; `/driver` (installed app start page) has none.
  const linkToken = router.isReady ? (getQueryValue(router.query.token) ?? null) : undefined;
  const focusedStopId = getQueryValue(router.query.vehicleStopId) ?? null;
  // Set when a notification opened the app (see public/driver-sw.js).
  const linkedShipmentId = getQueryValue(router.query.shipmentId) ?? null;

  const { status, retry } = useDriverSession(linkToken);
  const isSessionReady = status === 'ready';
  const { data: account, error: accountError } = useDriverAccount({ enabled: isSessionReady });
  // Before any effect that tracks, so PostHog is started by then.
  useDriverAnalytics(account);
  const stopsQuery = useDriverStops({ enabled: isSessionReady });
  const { data: stops, error: stopsError, refetch: refetchStops } = stopsQuery;
  // Loaded with the route, so the shipments („Nalozi”) tab is ready when the driver switches to it.
  const shipmentsQuery = useDriverShipments({ enabled: isSessionReady });
  const refreshStops = useRefreshDriverStops();

  const [activeTab, setActiveTab] = useState<DriverTab>('stops');
  const [openShipmentId, setOpenShipmentId] = useState<string | null>(null);

  function showShipment(shipmentId: string) {
    setActiveTab('shipments');
    setOpenShipmentId(shipmentId);
  }

  useEffect(() => {
    if (linkedShipmentId) showShipment(linkedShipmentId);
  }, [linkedShipmentId]);

  // Counted once the account loaded (analytics starts with it), not when the link is read.
  const hasAccount = !!account;
  useEffect(() => {
    if (linkedShipmentId && hasAccount) track('driver shipment opened', { entry: 'notification' });
  }, [linkedShipmentId, hasAccount]);

  function changeTab(tab: DriverTab) {
    if (tab !== activeTab) track('driver tab opened', { tab });
    setActiveTab(tab);
  }

  const pushNotifications = useDriverPushNotifications({ enabled: isSessionReady });

  // The app is open while a push arrives or its notification is tapped; reload what shows stops once there's a session.
  useServiceWorkerMessages({
    onStopsChanged: () => {
      if (isSessionReady) void refreshStops();
    },
    onOpenShipment: (shipmentId) => {
      if (isSessionReady) void refreshStops();
      track('driver shipment opened', { entry: 'notification' });
      showShipment(shipmentId);
    },
  });

  const installPrompt = useInstallPrompt();
  const [installedOn, setInstalledOn] = useState<'ios' | 'android' | null>(null);

  useEffect(() => {
    registerDriverServiceWorker();
    if (isInstalledApp()) {
      setInstalledOn(isIos(navigator.userAgent) ? 'ios' : 'android');
    }
  }, []);

  const pageState = getDriverPageState({ sessionStatus: status, hasStops: !!stops, accountError, stopsError });

  function renderContent() {
    if (pageState === 'expired') {
      return <DriverStatusScreen installedOn={installedOn} variant={linkToken ? 'expired' : 'signed-out'} />;
    }
    if (pageState === 'session-error') return <DriverStatusScreen variant="error" onRetry={retry} />;
    if (pageState === 'stops-error') return <DriverStatusScreen variant="error" onRetry={() => void refetchStops()} />;
    if (!stops) return <DriverStatusScreen variant="loading" />;

    // Phone browser: install first (the session already exists, so iOS copies the cookie into the app).
    if (installPrompt.mode === 'gate') {
      return (
        <InstallGate
          platform={installPrompt.platform}
          onContinueInBrowser={() => {
            track('driver continued in browser');
            installPrompt.continueInBrowser();
          }}
          onInstall={() => {
            track('driver install tapped', { entry: 'gate' });
            void installPrompt.install();
          }}
        />
      );
    }

    return (
      <>
        {installPrompt.mode === 'card' && (
          <InstallHintCard
            platform={installPrompt.platform}
            onInstall={() => {
              track('driver install tapped', { entry: 'card' });
              void installPrompt.install();
            }}
          />
        )}
        {activeTab === 'stops' && (
          <NotificationsCard status={pushNotifications.status} onEnable={pushNotifications.enable} />
        )}
        {activeTab === 'stops' ? (
          <StopsTab focusedStopId={focusedStopId} pagination={stopsQuery} stops={stops} />
        ) : (
          <ShipmentsTab
            isError={shipmentsQuery.isError}
            openShipmentId={openShipmentId}
            pagination={shipmentsQuery}
            shipments={shipmentsQuery.data}
            onOpenShipmentChange={(shipmentId) => {
              if (shipmentId) track('driver shipment opened', { entry: 'list' });
              setOpenShipmentId(shipmentId);
            }}
            onRetry={() => void shipmentsQuery.refetch()}
          />
        )}
        <DriverTabs activeTab={activeTab} onChange={changeTab} />
      </>
    );
  }

  return (
    <>
      <NextHead>
        <title>Moji nalozi · Cargo Navis</title>
        <meta content="no-referrer" name="referrer" />
        {/* Installable as "Cargo Navis"; the manifest and service worker are scoped to /driver. */}
        <link href="/driver.webmanifest" rel="manifest" />
        {/* The header's bg-muted (light / dark); iOS 26+ ignores it, Android colours its status bar with it. */}
        <meta content="#F5F5F5" media="(prefers-color-scheme: light)" name="theme-color" />
        <meta content="#262626" media="(prefers-color-scheme: dark)" name="theme-color" />
        <meta content="yes" name="mobile-web-app-capable" />
        <meta content="yes" name="apple-mobile-web-app-capable" />
        <meta content="Cargo Navis" name="apple-mobile-web-app-title" />
        <meta content="default" name="apple-mobile-web-app-status-bar-style" />
      </NextHead>
      <div className="min-h-dvh bg-muted text-foreground">
        {/* Padding keeps content clear of the fixed header (top) and tab bar (bottom). */}
        <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col pt-[52px] pb-[calc(76px+env(safe-area-inset-bottom))]">
          <DriverHeader driverFullName={account?.fullName} driverName={account && getShortName(account)} />
          {renderContent()}
        </div>
      </div>
    </>
  );
};
