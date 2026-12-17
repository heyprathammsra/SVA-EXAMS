import React, { Suspense } from 'react';
import ReportCardDesignerRouteShell from '@/components/ReportCardDesignerRouteShell';
import { getInitialServerSessionProps } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export default async function DesignerPage() {
  const initialSession = await getInitialServerSessionProps();
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200/85 rounded-2xl shadow-sm px-6 py-4 text-xs font-medium text-slate-600 flex items-center gap-3">
            <span className="w-4 h-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
            Opening Report Card Designer…
          </div>
        </div>
      }
    >
      <ReportCardDesignerRouteShell initialSession={initialSession} />
    </Suspense>
  );
}
