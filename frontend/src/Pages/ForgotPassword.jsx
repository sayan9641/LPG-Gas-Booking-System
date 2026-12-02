import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { FiArrowLeft, FiArrowRight, FiLock, FiMail, FiShield } from 'react-icons/fi';
import api from '../services/api';

const ForgotPassword = () => {
  const [searchParams] = useSearchParams();
  const mode = searchParams.get('mode');
  const loginPath = mode === 'admin' ? '/admin/login' : mode === 'delivery' ? '/delivery/login' : '/login';
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [step, setStep] = useState('request');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const requestCode = async (event) => {
    event?.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/forgot-password', { email });
      setNotice(mode === 'delivery'
        ? 'If a delivery account exists for this email, its reset code will appear in the admin panel. Contact an administrator to get the code.'
        : data.message || 'If an account exists for that email, a reset code has been sent.');
      setStep('reset');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not send the reset code. Please try again.');
    } finally { setLoading(false); }
  };

  const resetPassword = async (event) => {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/auth/reset-password', { email, otp, password });
      setNotice(data.message || 'Password updated. Sign in with your new password.');
      setStep('complete');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not reset your password. Check the code and try again.');
    } finally { setLoading(false); }
  };

  return (
    <main className="auth-page">
      <section className="auth-aside">
        <div className="brand"><span className="brand-mark">G</span>GasEase</div>
        <div className="aside-copy">
          <span className="eyebrow">ACCOUNT RECOVERY</span>
          <h1>Get back to your GasEase account.</h1>
          <p>We’ll email you a one-time code so you can choose a new password securely.</p>
        </div>
        <div className="trust-note"><FiShield /> Your reset code expires after 5 minutes.</div>
      </section>
      <section className="auth-panel">
        <div className="auth-card forgot-card">
          <Link className="forgot-back-link" to={loginPath}><FiArrowLeft /> Back to sign in</Link>
          <span className="eyebrow">{step === 'complete' ? 'PASSWORD UPDATED' : 'ACCOUNT RECOVERY'}</span>
          <h2>{step === 'request' ? 'Forgot your password?' : step === 'reset' ? 'Choose a new password' : 'You’re all set'}</h2>
          <p className="muted">{step === 'request' ? mode === 'delivery' ? 'Enter your delivery account email. An administrator will see your reset code in the admin panel.' : 'Enter the email address linked to your account and we’ll send a reset code.' : step === 'reset' ? mode === 'delivery' ? 'Ask an administrator for the 6-digit reset code, then choose a new password.' : `Enter the 6-digit code sent to ${email} and your new password.` : 'Your password has been changed. Sign in to continue.'}</p>
          {error && <p className="form-alert" role="alert">{error}</p>}
          {notice && <p className="forgot-notice" role="status">{notice}</p>}
          {step === 'request' && <form className="auth-form" onSubmit={requestCode}>
            <label>Email address
              <span className="input-wrap"><FiMail /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required /></span>
            </label>
            <button className="primary-button" type="submit" disabled={loading}>{loading ? 'Sending code…' : <>Send reset code <FiArrowRight /></>}</button>
          </form>}
          {step === 'reset' && <form className="auth-form" onSubmit={resetPassword}>
            <label>6-digit reset code
              <span className="input-wrap"><FiLock /><input inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Enter code" minLength={6} maxLength={6} required /></span>
            </label>
            <label>New password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} placeholder="At least 8 characters" required /></label>
            <label>Confirm new password<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} placeholder="Enter password again" required /></label>
            <button className="primary-button" type="submit" disabled={loading}>{loading ? 'Updating password…' : <>Update password <FiArrowRight /></>}</button>
            <button className="forgot-resend-button" type="button" disabled={loading} onClick={requestCode}>Send a new code</button>
          </form>}
          {step === 'complete' && <Link className="primary-button forgot-signin-button" to={loginPath}>Back to sign in <FiArrowRight /></Link>}
          {step !== 'complete' && <p className="account-switch">Remembered your password? <Link to={loginPath}>Sign in</Link></p>}
        </div>
      </section>
    </main>
  );
};

export default ForgotPassword;
