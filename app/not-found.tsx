import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen studio-login-canvas flex flex-col items-center justify-center text-slate-900 p-4 text-center">
      <div className="max-w-md w-full bg-white/95 backdrop-blur-sm p-7 rounded-3xl border border-slate-200/85 shadow-[0_12px_36px_rgba(15,23,42,0.06)]">
        <h2 className="text-lg font-bold tracking-tight text-slate-900 mb-2">Page Not Found</h2>
        <p className="text-sm text-slate-500 mb-5">Could not find the requested page.</p>
        <Link
          href="/"
          className="inline-flex items-center justify-center h-10 px-5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors shadow-xs"
        >
          Return Home
        </Link>
      </div>
    </div>
  );
}
