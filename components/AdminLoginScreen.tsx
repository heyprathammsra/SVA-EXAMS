'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { AlertCircle, Check, Eye, EyeOff } from 'lucide-react';
import { PersistedErpState } from '@/lib/erp-persistence';
import {
  clearManualLogoutForTab,
  getAdminAuthHeaders,
  getRememberMePreference,
  getSavedBrowserPasswordCredential,
  savePasswordCredentialInBrowser,
  setRememberMePreference,
  setStoredAdminSession,
} from '@/lib/auth-client';
import { TeacherProfile } from '@/lib/teacher-permissions';

interface AdminLoginScreenProps {
  onAuthenticated: (
    role: 'admin' | 'teacher',
    username: string,
    teacherProfile: TeacherProfile | null,
    initialErpState?: PersistedErpState | null
  ) => void;
  onLoginIntent?: () => void;
}

const LOGIN_TIMEOUT_MS = 12_000;

function isTransientHttpStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504 || status === 408;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export default function AdminLoginScreen({
  onAuthenticated,
  onLoginIntent,
}: AdminLoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAutoSigningIn, setIsAutoSigningIn] = useState(false);
  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const intentNotifiedRef = useRef(false);
  const autoLoginAttemptedRef = useRef(false);
  const userTypedRef = useRef(false);

  const notifyLoginIntent = useCallback(() => {
    if (!intentNotifiedRef.current) {
      intentNotifiedRef.current = true;
      onLoginIntent?.();
    }
  }, [onLoginIntent]);

  const completeLogin = useCallback(
    (
      payload: {
        role?: string;
        username?: string;
        teacherProfile?: TeacherProfile | null;
        erpState?: PersistedErpState | null;
        token?: string;
      },
      fallbackUsername: string
    ) => {
      const resolvedRole: 'admin' | 'teacher' =
        payload.role === 'teacher' ? 'teacher' : 'admin';
      const resolvedUsername: string =
        typeof payload.username === 'string' && payload.username
          ? payload.username
          : fallbackUsername.toLowerCase();
      const resolvedTeacherProfile: TeacherProfile | null =
        resolvedRole === 'teacher' && payload.teacherProfile ? payload.teacherProfile : null;
      const resolvedErpState: PersistedErpState | null =
        payload.erpState && payload.erpState.initialized ? payload.erpState : null;

      if (typeof payload.token === 'string' && payload.token.length > 0) {
        setStoredAdminSession(
          payload.token,
          resolvedRole,
          resolvedUsername,
          resolvedTeacherProfile
        );
      }

      clearManualLogoutForTab();
      onAuthenticated(resolvedRole, resolvedUsername, resolvedTeacherProfile, resolvedErpState);
    },
    [onAuthenticated]
  );

  const checkEstablishedSession = useCallback(
    async (fallbackUsername: string): Promise<boolean> => {
      try {
        const sessionRes = await fetchWithTimeout(
          '/api/auth/session',
          {
            method: 'GET',
            headers: getAdminAuthHeaders(),
            credentials: 'same-origin',
            cache: 'no-store',
          },
          6000
        );
        if (!sessionRes.ok) return false;
        const sessionData = await sessionRes.json().catch(() => null);
        if (sessionData?.authenticated) {
          completeLogin(sessionData, fallbackUsername);
          return true;
        }
      } catch {
        // Ignore probe errors
      }
      return false;
    },
    [completeLogin]
  );

  const submitCredentials = useCallback(
    async (params: {
      cleanUsername: string;
      rawPassword: string;
      persistInBrowser: boolean;
      isSilentAutoLogin?: boolean;
    }) => {
      const { cleanUsername, rawPassword, persistInBrowser, isSilentAutoLogin = false } = params;

      notifyLoginIntent();
      setIsSubmitting(true);
      setIsAutoSigningIn(isSilentAutoLogin);
      setError(null);

      const requestBody = JSON.stringify({
        username: cleanUsername,
        password: rawPassword,
        rememberMe: persistInBrowser,
      });

      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const res = await fetchWithTimeout(
            '/api/auth/login',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
              },
              credentials: 'same-origin',
              cache: 'no-store',
              body: requestBody,
            },
            LOGIN_TIMEOUT_MS
          );

          const contentType = res.headers.get('content-type') || '';
          const payload = contentType.includes('application/json')
            ? await res.json().catch(() => null)
            : null;

          if (res.ok && payload?.authenticated) {
            setRememberMePreference(persistInBrowser);
            if (persistInBrowser && !isSilentAutoLogin) {
              void savePasswordCredentialInBrowser(
                typeof payload.username === 'string' && payload.username
                  ? payload.username
                  : cleanUsername,
                rawPassword
              );
            }
            completeLogin(payload, cleanUsername);
            return;
          }

          if (res.status === 400 || res.status === 401 || res.status === 429) {
            setError(
              isSilentAutoLogin
                ? 'Saved browser password changed — please enter your current password.'
                : payload?.error || 'Invalid username or password.'
            );
            setIsSubmitting(false);
            setIsAutoSigningIn(false);
            return;
          }

          if (attempt === 0 && (isTransientHttpStatus(res.status) || !payload)) {
            if (await checkEstablishedSession(cleanUsername)) {
              return;
            }
            await new Promise((resolve) => setTimeout(resolve, 450));
            continue;
          }

          setError(
            payload?.error ||
              'Server is waking up or temporarily busy. Please tap Sign In again.'
          );
          setIsSubmitting(false);
          setIsAutoSigningIn(false);
          return;
        } catch {
          if (await checkEstablishedSession(cleanUsername)) {
            return;
          }
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 450));
            continue;
          }
          setError('Connection timed out while signing in. Please try again.');
          setIsSubmitting(false);
          setIsAutoSigningIn(false);
          return;
        }
      }
    },
    [checkEstablishedSession, completeLogin, notifyLoginIntent]
  );

  // Sync any text typed before React hydrated / autofilled, and attempt silent sign-in
  // via the browser's encrypted Credential Manager when Remember Me is enabled.
  useEffect(() => {
    const domUser = usernameInputRef.current?.value;
    const domPass = passwordInputRef.current?.value;
    if (domUser) setUsername((prev) => prev || domUser);
    if (domPass) setPassword((prev) => prev || domPass);

    const rememberPref = getRememberMePreference();
    setRememberMe(rememberPref);

    if (autoLoginAttemptedRef.current || !rememberPref) return;
    autoLoginAttemptedRef.current = true;

    let cancelled = false;
    (async () => {
      const saved = await getSavedBrowserPasswordCredential();
      if (cancelled || !saved || userTypedRef.current) return;
      setUsername((prev) => prev || saved.username);
      setPassword((prev) => prev || saved.password);
      await submitCredentials({
        cleanUsername: saved.username.trim(),
        rawPassword: saved.password,
        persistInBrowser: true,
        isSilentAutoLogin: true,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [submitCredentials]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    const rawUsername = usernameInputRef.current?.value ?? username;
    const rawPassword = passwordInputRef.current?.value ?? password;
    const cleanUsername = rawUsername.trim();

    if (rawUsername !== username) setUsername(rawUsername);
    if (rawPassword !== password) setPassword(rawPassword);

    if (!cleanUsername || !rawPassword) {
      setError('Please enter your username and password.');
      return;
    }

    await submitCredentials({
      cleanUsername,
      rawPassword,
      persistInBrowser: rememberMe,
    });
  };

  return (
    <main className="min-h-screen w-full bg-white text-[#111315] flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-[360px] erp-view-enter">
        {/* Centered School Crest & Portal Title */}
        <div className="flex flex-col items-center text-center">
          <Image
            src="/school_logo.png"
            alt="Saraswati Vidya Academy Crest"
            width={88}
            height={88}
            referrerPolicy="no-referrer"
            className="w-[78px] h-[78px] object-contain"
            priority
          />
          <h1 className="mt-4 text-[20px] font-semibold tracking-[-0.02em] text-[#111315] leading-tight">
            Saraswati Vidya Academy
          </h1>
          <p className="mt-1 text-[13px] text-neutral-500">
            School ERP Portal
          </p>
        </div>

        {/* Minimalist Sign-In Form */}
        <form
          onSubmit={handleSubmit}
          className="mt-8 space-y-4"
          autoComplete="on"
          noValidate
        >
          <div>
            <label
              htmlFor="login-username"
              className="block text-[12.5px] font-medium text-neutral-700 mb-1.5"
            >
              Username
            </label>
            <input
              ref={usernameInputRef}
              id="login-username"
              name="username"
              type="text"
              value={username}
              onChange={(e) => {
                userTypedRef.current = true;
                setUsername(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Enter username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              className="w-full h-11 px-3.5 text-[14px] text-[#111315] placeholder:text-neutral-400 bg-white border border-neutral-200 hover:border-neutral-300 rounded-[10px] focus:outline-none focus:border-[#111315] focus:ring-1 focus:ring-[#111315]/80 transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-[12.5px] font-medium text-neutral-700 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                ref={passwordInputRef}
                id="admin-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onFocus={notifyLoginIntent}
                onChange={(e) => {
                  userTypedRef.current = true;
                  notifyLoginIntent();
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter password"
                autoComplete="current-password"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'admin-login-error' : undefined}
                className={`w-full h-11 pl-3.5 pr-11 text-[14px] text-[#111315] placeholder:text-neutral-400 bg-white border rounded-[10px] focus:outline-none focus:ring-1 transition-colors ${
                  error
                    ? 'border-rose-400 focus:border-rose-600 focus:ring-rose-500/40'
                    : 'border-neutral-200 hover:border-neutral-300 focus:border-[#111315] focus:ring-[#111315]/80'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-lg text-neutral-400 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/25 transition-colors cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-[17px] h-[17px]" />
                ) : (
                  <Eye className="w-[17px] h-[17px]" />
                )}
              </button>
            </div>
          </div>

          <label
            htmlFor="remember-me-toggle"
            className="inline-flex items-center gap-2 select-none cursor-pointer group pt-0.5"
          >
            <input
              id="remember-me-toggle"
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => {
                const next = e.target.checked;
                setRememberMe(next);
                setRememberMePreference(next);
              }}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={`w-[15px] h-[15px] rounded-[4px] border flex items-center justify-center shrink-0 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-neutral-900/30 peer-focus-visible:ring-offset-1 ${
                rememberMe
                  ? 'bg-[#141517] border-[#141517] text-white'
                  : 'bg-white border-neutral-300 group-hover:border-neutral-400'
              }`}
            >
              {rememberMe && <Check className="w-2.5 h-2.5 stroke-[3]" />}
            </span>
            <span className="text-[12.5px] text-neutral-500 group-hover:text-neutral-700 transition-colors">
              Keep me signed in
            </span>
          </label>

          {error && (
            <div
              id="admin-login-error"
              role="alert"
              aria-live="polite"
              className="flex items-start gap-2 rounded-[10px] bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-700 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 w-full h-11 px-4 bg-[#141517] hover:bg-[#232528] active:scale-[0.99] disabled:bg-neutral-400 text-white text-[14px] font-medium rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/35 focus-visible:ring-offset-2 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            {isSubmitting && (
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin"
              />
            )}
            <span>
              {isAutoSigningIn
                ? 'Signing in...'
                : isSubmitting
                  ? 'Signing in...'
                  : 'Sign in'}
            </span>
          </button>
        </form>
      </div>
    </main>
  );
}
