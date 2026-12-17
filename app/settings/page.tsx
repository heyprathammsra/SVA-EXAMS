import React from 'react';
import SettingsRouteShell from '@/components/SettingsRouteShell';
import { getInitialServerSessionProps } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const initialSession = await getInitialServerSessionProps();
  return <SettingsRouteShell initialSession={initialSession} />;
}
