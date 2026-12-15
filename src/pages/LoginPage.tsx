import React, { useEffect, useRef, useState } from 'react';
import { authApi } from '../api/auth';
import '../components/auth/auroraLogin.css';
import {
  AuroraBackground,
  BrandHeader,
  HeroContent,
  OrbitalScene,
  HeroSystemFooter,
  AuthenticationCard,
  AuthMode,
} from '../components/auth';

interface LoginPageProps {
  onLoginSuccess: (user: {
    id: number;
    username: string;
    full_name: string;
    role: string;
    email?: string;
  }) => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  // Mode: 'login' | 'forgot' | 'verify'
  const [mode, setMode] = useState<AuthMode>('login');

  // Sign in state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Forgot / OTP reset state
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Common UI state
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorShakeKey, setErrorShakeKey] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);

  // Subtle GPU-friendly pointer parallax using CSS custom properties (no React re-renders)
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === 'undefined') return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    let rafId = 0;
    let nextX = 0;
    let nextY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      nextX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      nextY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;

      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          el.style.setProperty('--mx', nextX.toFixed(4));
          el.style.setProperty('--my', nextY.toFixed(4));
          rafId = 0;
        });
      }
    };

    const handlePointerLeave = () => {
      el.style.setProperty('--mx', '0');
      el.style.setProperty('--my', '0');
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const triggerError = (msg: string) => {
    setErrorMsg(msg);
    setErrorShakeKey((k) => k + 1);
  };

  // Handle Login Submit
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      triggerError('Please enter both username and password.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await authApi.login(username.trim(), password);
      onLoginSuccess(res.user);
    } catch (err: any) {
      triggerError(
        err.message ||
          'Invalid username or password. Please verify your credentials and try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Request OTP
  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetIdentifier.trim()) {
      triggerError('Please enter your email, username, or roll number.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await authApi.forgotPassword(resetIdentifier.trim());
      setMaskedEmail(res.masked_email || res.email || resetIdentifier);
      setSuccessMsg(res.message || 'OTP code sent to your registered email address.');
      setMode('verify');
    } catch (err: any) {
      triggerError(err.message || 'Failed to send OTP code. Please verify your username or email.');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Verify OTP & Password Reset
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp.trim() || !newPassword || !confirmPassword) {
      triggerError('Please fill in all OTP and password fields.');
      return;
    }

    if (newPassword.length < 6) {
      triggerError('New password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      triggerError('New password and confirmation password do not match.');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await authApi.verifyOtp({
        email_or_username: resetIdentifier.trim(),
        otp: otp.trim(),
        new_password: newPassword,
      });
      setSuccessMsg(res.message || 'Password reset successfully! Please sign in with your new password.');
      setMode('login');
      setUsername(resetIdentifier.trim());
      setPassword('');
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      triggerError(err.message || 'Invalid or expired OTP code. Please check and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleModeChange = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setSuccessMsg(null);
    if (nextMode === 'forgot' && username.trim()) {
      setResetIdentifier(username.trim());
    }
  };

  return (
    <div
      ref={rootRef}
      className="pt-login-root min-h-screen w-full overflow-x-hidden bg-[#F5F4F7] lg:grid lg:grid-cols-[58fr_42fr]"
    >
      {/* ===================================================================== */}
      {/* LEFT REGION (58% Desktop / Compact Obsidian Hero Mobile)              */}
      {/* ===================================================================== */}
      <section
        aria-label="Permitrack Institutional Experience"
        className="relative flex flex-col justify-between overflow-hidden bg-[#17151D] px-6 py-7 text-white sm:px-10 sm:py-9 lg:min-h-screen lg:px-12 lg:py-10 xl:px-16"
      >
        <AuroraBackground />

        <div className="relative z-10 flex h-full flex-col justify-between gap-5 lg:gap-8">
          <BrandHeader />

          <div className="my-auto flex flex-col justify-center gap-4 py-1 md:grid md:grid-cols-[1.2fr_0.8fr] md:items-center md:gap-4 lg:flex lg:flex-col lg:items-stretch lg:gap-4 xl:gap-6">
            <HeroContent />
            {/* Full 3D Orbital Visualization on Desktop; compact side-by-side scale on Tablet */}
            <div className="hidden md:flex md:justify-center md:-my-10 md:scale-[0.7] lg:my-0 lg:block lg:scale-100">
              <OrbitalScene />
            </div>
          </div>

          <div className="hidden lg:block">
            <HeroSystemFooter />
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* RIGHT REGION (42% Desktop): Light Lavender-Gray Authentication Surface */}
      {/* ===================================================================== */}
      <main
        aria-label="Sign in workspace"
        className="relative flex flex-1 flex-col items-center justify-center bg-[#F5F4F7] px-4 py-8 sm:px-8 sm:py-12 lg:min-h-screen lg:px-10"
      >
        {/* Subtle decorative light corner wash matching Aurora palette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 h-72 w-72 rounded-full opacity-35 blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(205, 181, 250, 0.45), transparent 72%)',
          }}
        />

        <AuthenticationCard
          mode={mode}
          username={username}
          password={password}
          resetIdentifier={resetIdentifier}
          maskedEmail={maskedEmail}
          otp={otp}
          newPassword={newPassword}
          confirmPassword={confirmPassword}
          isLoading={isLoading}
          errorMsg={errorMsg}
          successMsg={successMsg}
          errorShakeKey={errorShakeKey}
          onUsernameChange={setUsername}
          onPasswordChange={setPassword}
          onResetIdentifierChange={setResetIdentifier}
          onOtpChange={setOtp}
          onNewPasswordChange={setNewPassword}
          onConfirmPasswordChange={setConfirmPassword}
          onModeChange={handleModeChange}
          onLoginSubmit={handleLoginSubmit}
          onRequestOtp={handleRequestOtp}
          onVerifyOtp={handleVerifyOtp}
        />
      </main>
    </div>
  );
}
