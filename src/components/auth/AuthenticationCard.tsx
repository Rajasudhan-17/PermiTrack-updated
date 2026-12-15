import React, { useState } from 'react';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  Mail,
  KeyRound,
  CheckCircle2,
  RefreshCw,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { SecurityFooter } from './SecurityFooter';

export type AuthMode = 'login' | 'forgot' | 'verify';

interface UsernameInputProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

export const UsernameInput: React.FC<UsernameInputProps> = ({ value, onChange, error }) => {
  return (
    <div className="pt-enter-stagger-1 space-y-1.5">
      <label
        htmlFor="login-identifier"
        className="block text-xs font-semibold tracking-wide text-[#211F26]"
      >
        Register Number / Email / Username
      </label>
      <div
        className={`group relative flex items-center rounded-xl border bg-[#FAF9FC] transition-all duration-200 focus-within:bg-white focus-within:ring-4 ${
          error
            ? 'border-danger/70 focus-within:border-danger focus-within:ring-danger/15'
            : 'border-[#211F26]/12 hover:border-[#9871E8]/50 focus-within:border-[#9871E8] focus-within:ring-[#CDB5FA]/35'
        }`}
      >
        <User
          className={`pointer-events-none ml-3.5 h-4 w-4 shrink-0 transition-colors duration-200 ${
            error ? 'text-danger' : 'text-[#777386] group-focus-within:text-[#9871E8]'
          }`}
        />
        <input
          id="login-identifier"
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="e.g. 310624205188 or email@domain.com"
          autoComplete="username"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'login-identifier-error' : undefined}
          required
          className="w-full min-h-[46px] bg-transparent px-3 py-2.5 text-sm font-medium text-[#17151D] placeholder:text-[#777386]/75 outline-none"
        />
      </div>
      {error && (
        <p id="login-identifier-error" className="text-[11px] font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
};

interface ForgotPasswordLinkProps {
  onClick: () => void;
}

export const ForgotPasswordLink: React.FC<ForgotPasswordLinkProps> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="text-xs font-semibold text-[#7A52D4] transition-colors hover:text-[#5B35B2] hover:underline focus:outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[#9871E8]/60"
  >
    Forgot Password?
  </button>
);

interface PasswordInputProps {
  value: string;
  onChange: (value: string) => void;
  showPassword: boolean;
  onToggleVisibility: () => void;
  onForgotClick: () => void;
  error?: string;
}

export const PasswordInput: React.FC<PasswordInputProps> = ({
  value,
  onChange,
  showPassword,
  onToggleVisibility,
  onForgotClick,
  error,
}) => {
  return (
    <div className="pt-enter-stagger-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="login-password"
          className="block text-xs font-semibold tracking-wide text-[#211F26]"
        >
          Password
        </label>
        <ForgotPasswordLink onClick={onForgotClick} />
      </div>
      <div
        className={`group relative flex items-center rounded-xl border bg-[#FAF9FC] transition-all duration-200 focus-within:bg-white focus-within:ring-4 ${
          error
            ? 'border-danger/70 focus-within:border-danger focus-within:ring-danger/15'
            : 'border-[#211F26]/12 hover:border-[#9871E8]/50 focus-within:border-[#9871E8] focus-within:ring-[#CDB5FA]/35'
        }`}
      >
        <Lock
          className={`pointer-events-none ml-3.5 h-4 w-4 shrink-0 transition-colors duration-200 ${
            error ? 'text-danger' : 'text-[#777386] group-focus-within:text-[#9871E8]'
          }`}
        />
        <input
          id="login-password"
          type={showPassword ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="••••••••"
          autoComplete="current-password"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'login-password-error' : undefined}
          required
          className="w-full min-h-[46px] bg-transparent pl-3 pr-11 py-2.5 text-sm font-medium text-[#17151D] placeholder:text-[#777386]/75 outline-none"
        />
        <button
          type="button"
          onClick={onToggleVisibility}
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          aria-pressed={showPassword}
          className="absolute right-2.5 flex h-8 w-8 items-center justify-center rounded-lg text-[#777386] transition-all duration-200 hover:bg-[#E8DCFF]/60 hover:text-[#211F26] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9871E8]"
        >
          <span className="transition-transform duration-200">
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </span>
        </button>
      </div>
      {error && (
        <p id="login-password-error" className="text-[11px] font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
};

interface LoginButtonProps {
  isLoading: boolean;
  label?: string;
  loadingLabel?: string;
  icon?: 'arrow' | 'check';
}

export const LoginButton: React.FC<LoginButtonProps> = ({
  isLoading,
  label = 'Sign In to Permitrack',
  loadingLabel = 'Signing In...',
  icon = 'arrow',
}) => {
  return (
    <button
      type="submit"
      disabled={isLoading}
      className="pt-enter-stagger-3 group relative flex w-full min-h-[48px] items-center justify-center overflow-hidden rounded-full px-6 py-3 text-sm font-bold text-[#17151D] shadow-[0_12px_28px_-8px_rgba(152,113,232,0.55)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_34px_-6px_rgba(152,113,232,0.65)] active:translate-y-0 active:scale-[0.985] disabled:pointer-events-none disabled:opacity-65 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#9871E8]/45"
      style={{
        backgroundImage: 'linear-gradient(135deg, #9871E8 0%, #CDB5FA 52%, #E8DCFF 100%)',
        backgroundSize: '140% 140%',
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background: 'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, transparent 60%)',
        }}
      />
      <span className="relative inline-flex items-center justify-center gap-2 whitespace-nowrap">
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>{loadingLabel}</span>
          </>
        ) : (
          <>
            <span>{label}</span>
            {icon === 'check' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <ArrowRight className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
            )}
          </>
        )}
      </span>
    </button>
  );
};

export interface AuthenticationCardProps {
  mode: AuthMode;
  username: string;
  password: string;
  resetIdentifier: string;
  maskedEmail: string;
  otp: string;
  newPassword: string;
  confirmPassword: string;
  isLoading: boolean;
  errorMsg: string | null;
  successMsg: string | null;
  errorShakeKey: number;
  onUsernameChange: (val: string) => void;
  onPasswordChange: (val: string) => void;
  onResetIdentifierChange: (val: string) => void;
  onOtpChange: (val: string) => void;
  onNewPasswordChange: (val: string) => void;
  onConfirmPasswordChange: (val: string) => void;
  onModeChange: (nextMode: AuthMode) => void;
  onLoginSubmit: (e: React.FormEvent) => void;
  onRequestOtp: (e: React.FormEvent) => void;
  onVerifyOtp: (e: React.FormEvent) => void;
}

export const AuthenticationCard: React.FC<AuthenticationCardProps> = ({
  mode,
  username,
  password,
  resetIdentifier,
  maskedEmail,
  otp,
  newPassword,
  confirmPassword,
  isLoading,
  errorMsg,
  successMsg,
  errorShakeKey,
  onUsernameChange,
  onPasswordChange,
  onResetIdentifierChange,
  onOtpChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onModeChange,
  onLoginSubmit,
  onRequestOtp,
  onVerifyOtp,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [touchedEmpty, setTouchedEmpty] = useState(false);

  const handleLoginIntercept = (e: React.FormEvent) => {
    if (!username.trim() || !password) {
      setTouchedEmpty(true);
    } else {
      setTouchedEmpty(false);
    }
    onLoginSubmit(e);
  };

  const usernameFieldError =
    touchedEmpty && !username.trim() ? 'Register number, email, or username is required.' : undefined;
  const passwordFieldError =
    touchedEmpty && !password ? 'Password is required.' : undefined;

  return (
    <div className="pt-enter-card relative w-full max-w-[440px]">
      {/* Subtle Ambient Lavender Halo Behind White Card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-[34px] opacity-65 blur-2xl"
        style={{
          background:
            'radial-gradient(circle at 70% 20%, rgba(205, 181, 250, 0.34), rgba(152, 113, 232, 0.14) 55%, transparent 80%)',
        }}
      />

      <div
        key={errorShakeKey > 0 ? `shake-${errorShakeKey}` : 'card-rest'}
        className={`pt-card-parallax relative rounded-[24px] border border-[#211F26]/[0.07] bg-white p-7 shadow-[0_24px_60px_-15px_rgba(33,31,38,0.12),0_4px_18px_rgba(152,113,232,0.08)] sm:p-9 ${
          errorShakeKey > 0 ? 'pt-error-shake' : ''
        }`}
      >
        {/* Top Card Branding */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-full bg-[#E8DCFF]/60 p-2 ring-1 ring-[#9871E8]/25 shadow-sm">
            <img
              src="/static/logo.png"
              alt="Permitrack Logo"
              className="h-full w-full object-contain"
            />
          </div>

          <h2 className="pt-font-sora text-2xl font-bold tracking-tight text-[#17151D]">
            {mode === 'login'
              ? 'Welcome Back'
              : mode === 'forgot'
              ? 'Reset Password'
              : 'Verify & Reset'}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#777386] sm:text-[13px]">
            {mode === 'login'
              ? 'Sign in to continue to your Permitrack workspace.'
              : mode === 'forgot'
              ? 'Enter your registered email, username, or roll number to receive a 6-digit OTP.'
              : `Enter the 6-digit OTP sent to ${maskedEmail || 'your registered email'}.`}
          </p>
        </div>

        {/* Status Alerts */}
        {errorMsg && (
          <div
            role="alert"
            aria-live="assertive"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-danger/25 bg-[#FCE9E8] px-3.5 py-3 text-xs text-[#9C1D1A] animate-fadeIn"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
            <div className="min-w-0 leading-relaxed font-medium">{errorMsg}</div>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#1F6F3A]/20 bg-[#E5F2E2] px-3.5 py-3 text-xs text-[#1F6F3A] animate-fadeIn"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 leading-relaxed font-medium">{successMsg}</div>
          </div>
        )}

        {/* MODE 1: SIGN IN */}
        {mode === 'login' && (
          <form key="mode-login" className="space-y-4" onSubmit={handleLoginIntercept} noValidate>
            <UsernameInput
              value={username}
              onChange={(val) => {
                onUsernameChange(val);
                if (touchedEmpty && val.trim()) setTouchedEmpty(false);
              }}
              error={usernameFieldError}
            />

            <PasswordInput
              value={password}
              onChange={(val) => {
                onPasswordChange(val);
                if (touchedEmpty && val) setTouchedEmpty(false);
              }}
              showPassword={showPassword}
              onToggleVisibility={() => setShowPassword((prev) => !prev)}
              onForgotClick={() => onModeChange('forgot')}
              error={passwordFieldError}
            />

            <div className="pt-2">
              <LoginButton isLoading={isLoading} label="Sign In to Permitrack" loadingLabel="Signing In..." />
            </div>
          </form>
        )}

        {/* MODE 2: FORGOT PASSWORD */}
        {mode === 'forgot' && (
          <form key="mode-forgot" className="space-y-4 animate-fadeIn" onSubmit={onRequestOtp} noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="forgot-identifier"
                className="block text-xs font-semibold tracking-wide text-[#211F26]"
              >
                Email / Username / Roll Number
              </label>
              <div className="group relative flex items-center rounded-xl border border-[#211F26]/12 bg-[#FAF9FC] transition-all duration-200 hover:border-[#9871E8]/50 focus-within:border-[#9871E8] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#CDB5FA]/35">
                <Mail className="pointer-events-none ml-3.5 h-4 w-4 shrink-0 text-[#777386] transition-colors group-focus-within:text-[#9871E8]" />
                <input
                  id="forgot-identifier"
                  type="text"
                  value={resetIdentifier}
                  onChange={(e) => onResetIdentifierChange(e.target.value)}
                  placeholder="Enter email, username, or register number..."
                  required
                  className="w-full min-h-[46px] bg-transparent px-3 py-2.5 text-sm font-medium text-[#17151D] placeholder:text-[#777386]/75 outline-none"
                />
              </div>
            </div>

            <div className="pt-1">
              <LoginButton
                isLoading={isLoading}
                label="Send Verification OTP"
                loadingLabel="Sending OTP..."
              />
            </div>

            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => onModeChange('login')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#777386] transition-colors hover:text-[#17151D] focus:outline-none focus-visible:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Sign In</span>
              </button>
            </div>
          </form>
        )}

        {/* MODE 3: VERIFY OTP & RESET PASSWORD */}
        {mode === 'verify' && (
          <form key="mode-verify" className="space-y-4 animate-fadeIn" onSubmit={onVerifyOtp} noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="otp-code"
                className="block text-xs font-semibold tracking-wide text-[#211F26]"
              >
                6-Digit OTP Code
              </label>
              <div className="group relative flex items-center rounded-xl border border-[#211F26]/12 bg-[#FAF9FC] transition-all duration-200 hover:border-[#9871E8]/50 focus-within:border-[#9871E8] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#CDB5FA]/35">
                <KeyRound className="pointer-events-none ml-3.5 h-4 w-4 shrink-0 text-[#777386] transition-colors group-focus-within:text-[#9871E8]" />
                <input
                  id="otp-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => onOtpChange(e.target.value)}
                  placeholder="123456"
                  required
                  className="w-full min-h-[46px] bg-transparent px-3 py-2.5 font-mono text-center text-sm font-bold tracking-[0.28em] text-[#17151D] placeholder:text-[#777386]/65 outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-password"
                className="block text-xs font-semibold tracking-wide text-[#211F26]"
              >
                New Password
              </label>
              <div className="group relative flex items-center rounded-xl border border-[#211F26]/12 bg-[#FAF9FC] transition-all duration-200 hover:border-[#9871E8]/50 focus-within:border-[#9871E8] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#CDB5FA]/35">
                <Lock className="pointer-events-none ml-3.5 h-4 w-4 shrink-0 text-[#777386] transition-colors group-focus-within:text-[#9871E8]" />
                <input
                  id="new-password"
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => onNewPasswordChange(e.target.value)}
                  placeholder="Minimum 6 characters"
                  required
                  className="w-full min-h-[46px] bg-transparent pl-3 pr-11 py-2.5 text-sm font-medium text-[#17151D] placeholder:text-[#777386]/75 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  aria-pressed={showNewPassword}
                  className="absolute right-2.5 flex h-8 w-8 items-center justify-center rounded-lg text-[#777386] transition-colors hover:bg-[#E8DCFF]/60 hover:text-[#211F26] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9871E8]"
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="confirm-password"
                className="block text-xs font-semibold tracking-wide text-[#211F26]"
              >
                Confirm New Password
              </label>
              <div className="group relative flex items-center rounded-xl border border-[#211F26]/12 bg-[#FAF9FC] transition-all duration-200 hover:border-[#9871E8]/50 focus-within:border-[#9871E8] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#CDB5FA]/35">
                <Lock className="pointer-events-none ml-3.5 h-4 w-4 shrink-0 text-[#777386] transition-colors group-focus-within:text-[#9871E8]" />
                <input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => onConfirmPasswordChange(e.target.value)}
                  placeholder="Re-enter new password"
                  required
                  className="w-full min-h-[46px] bg-transparent px-3 py-2.5 text-sm font-medium text-[#17151D] placeholder:text-[#777386]/75 outline-none"
                />
              </div>
            </div>

            <div className="pt-1">
              <LoginButton
                isLoading={isLoading}
                label="Reset Password"
                loadingLabel="Resetting Password..."
                icon="check"
              />
            </div>

            <div className="flex items-center justify-between pt-2 text-xs">
              <button
                type="button"
                onClick={() => onModeChange('login')}
                className="inline-flex items-center gap-1 font-semibold text-[#777386] transition-colors hover:text-[#17151D]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Sign In</span>
              </button>

              <button
                type="button"
                onClick={onRequestOtp}
                disabled={isLoading}
                className="inline-flex items-center gap-1 font-semibold text-[#7A52D4] transition-colors hover:text-[#5B35B2] hover:underline disabled:opacity-50"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Resend OTP</span>
              </button>
            </div>
          </form>
        )}

        <SecurityFooter />
      </div>
    </div>
  );
};
