import React from 'react';
import AuthGateShell from '@/components/AuthGateShell';
import { getInitialServerSessionProps } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const initialSession = await getInitialServerSessionProps();
  return (
    <>
      <AuthGateShell initialSession={initialSession} />
      {children}
    </>
  );
}
