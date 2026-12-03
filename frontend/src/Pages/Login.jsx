import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { FiArrowRight, FiEye, FiEyeOff, FiLock, FiMail, FiShield } from 'react-icons/fi';
import { startAuthentication } from '@simplewebauthn/browser';
import api, { clearSession, storeSession } from '../services/api';

const Login = ({ adminMode = false, deliveryMode = false }) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    clearSession();
    try {
      const res = await api.post('/auth/login', { identifier, password });
      if ((adminMode && res.data.user?.role !== 'admin') || (deliveryMode && res.data.user?.role !== 'delivery')) {
        clearSession();
        setError(deliveryMode ? 'This account does not have delivery staff access.' : 'This account does not have administrator access.');
        return;
      }
      storeSession(res.data);
      navigate(res.data.user?.role === 'admin' ? '/admin' : res.data.user?.role === 'delivery' ? '/delivery' : res.data.user?.profileComplete ? '/dashboard' : '/complete-profile');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not reach the server. Make sure the backend is running, then try again.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasskeyLogin = async () => {
    const email = identifier.trim().toLowerCase();
    if (!email.includes('@')) {
      setError('Enter your administrator email first, then use device verification.');
      return;
    }
    setError('');
    setPasskeyLoading(true);
    clearSession();
    try {
      const { data: authOptions } = await api.post('/passkeys/authentication-options', { email });
      const response = await startAuthentication({ optionsJSON: authOptions.options });
      const { data } = await api.post('/passkeys/authenticate', { challengeId: authOptions.challengeId, response });
      if (data.user?.role !== 'admin') throw new Error('Administrator access is required.');
      storeSession(data);
      navigate('/admin');
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Device verification failed. Use your password or try again.');
    } finally { setPasskeyLoading(false); }
  };

  return (
    <main className="auth-page">
      <section className="auth-aside">
        <div className="brand"><span className="brand-mark">G</span>GasEase</div>
        <div className="aside-copy">
          <span className="eyebrow">SMART LPG DELIVERY</span>
          <h1>Gas booking, made delightfully simple.</h1>
          <p>Manage your LPG deliveries, payments and refill history in one dependable place.</p>
        </div>
        <div className="trust-note"><FiShield /> Secure account access, every time.</div>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <span className="eyebrow">{adminMode ? 'GASEASE ADMINISTRATION' : deliveryMode ? 'GASEASE DELIVERY TEAM' : 'WELCOME BACK'}</span>
          <h2>{adminMode ? 'Administrator sign in' : deliveryMode ? 'Delivery staff sign in' : 'Sign in to your account'}</h2>
          <p className="muted">{adminMode ? 'Use your administrator account to manage bookings, KYC, customers, and stock.' : deliveryMode ? 'Sign in to view your assigned deliveries.' : 'Enter your details to continue to GasEase.'}</p>
          <form className="auth-form" onSubmit={handleLogin}>
            {error && <p className="form-alert" role="alert">{error}</p>}
            <label>Email address or mobile number
              <span className="input-wrap"><FiMail /><input type="text" placeholder="you@example.com" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required /></span>
            </label>
            <label>Password
              <span className="input-wrap"><FiLock /><input type={showPassword ? 'text' : 'password'} placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /><button className="password-reveal-button" type="button" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <FiEyeOff /> : <FiEye />}<span>{showPassword ? 'Hide' : 'Show'}</span></button></span>
            </label>
            <div className="login-forgot-link"><Link to={`/forgot-password${adminMode ? '?mode=admin' : deliveryMode ? '?mode=delivery' : ''}`}>Forgot password?</Link></div>
            <button className="primary-button" type="submit" disabled={loading}>{loading ? 'Signing in…' : <>Sign in <FiArrowRight /></>}</button>
          </form>
          {adminMode && <div className="admin-passkey-login"><p className="password-help">First sign in with your password and register this device from the Admin panel. After that, use Windows Hello or Face ID here.</p><button className="secondary-button passkey-login-button" type="button" onClick={handlePasskeyLogin} disabled={passkeyLoading || loading}>{passkeyLoading ? 'Waiting for device verification…' : 'Sign in with Face ID / Windows Hello'}</button></div>}
          {!adminMode && !deliveryMode ? <p className="account-switch">New to GasEase? <Link to="/">Create an account</Link><span className="login-role-switch">Administrator? <Link to="/admin/login">Admin sign in</Link></span><span className="login-role-switch">Delivery staff? <Link to="/delivery/login">Delivery sign in</Link></span></p> : <p className="account-switch">{deliveryMode ? 'Administrator?' : 'Customer account?'} <Link to={deliveryMode ? '/admin/login' : '/login'}>{deliveryMode ? 'Admin sign in' : 'Customer sign in'}</Link>{adminMode && <span className="login-role-switch">First-time setup? <Link to="/admin/setup">Create the first admin</Link></span>}</p>}
        </div>
      </section>
    </main>
  );
};

export default Login;
