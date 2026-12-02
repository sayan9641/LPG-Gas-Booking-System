import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { FiArrowRight, FiLock, FiMail, FiPhone, FiUser } from 'react-icons/fi';
import api, { storeSession } from '../services/api';

const Signup = () => {
  const [formData, setFormData] = useState({ firstName: '', mobile: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const change = (event) => {
    setError('');
    setFormData({ ...formData, [event.target.name]: event.target.value });
  };

  const handleSignup = async (event) => {
    event.preventDefault();
    if (formData.password.length < 8 || !/\d/.test(formData.password) || !/[!@#$%^&*]/.test(formData.password)) {
      setError('Use 8 or more characters with a number and special character.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/signup', formData);
      storeSession(res.data);
      navigate('/complete-profile');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to create your account. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page signup-page">
      <section className="auth-aside">
        <div className="brand"><span className="brand-mark">G</span>GasEase</div>
        <div className="aside-copy"><span className="eyebrow">EASY LPG MANAGEMENT</span><h1>Your home, always ready to cook.</h1><p>Set up your account and take control of your next refill.</p></div>
        <div className="trust-note"><FiLock /> Your account details are protected.</div>
      </section>
      <section className="auth-panel"><div className="auth-card signup-card">
        <span className="eyebrow">GET STARTED</span><h2>Create your account</h2>
        <p className="muted">Enter your details to get started with GasEase.</p>
        {error && <p className="form-alert" role="alert">{error}</p>}
        <form className="auth-form" onSubmit={handleSignup}>
          <label>Full name<span className="input-wrap"><FiUser /><input name="firstName" placeholder="Your name" value={formData.firstName} onChange={change} autoComplete="name" required /></span></label>
          <label>Mobile number<span className="input-wrap"><FiPhone /><input type="tel" name="mobile" placeholder="10-digit mobile number" value={formData.mobile} onChange={change} autoComplete="tel" required /></span></label>
          <label>Email address<span className="input-wrap"><FiMail /><input type="email" name="email" placeholder="you@example.com" value={formData.email} onChange={change} autoComplete="email" required /></span></label>
          <label>Create password<span className="input-wrap"><FiLock /><input type="password" name="password" placeholder="Create a secure password" value={formData.password} onChange={change} autoComplete="new-password" required /></span></label>
          <p className="password-help">At least 8 characters, including a number and special character.</p>
          <button className="primary-button" type="submit" disabled={loading}>{loading ? 'Creating account…' : <>Create account <FiArrowRight /></>}</button>
        </form>
        <p className="account-switch">Already have an account? <Link to="/login">Sign in</Link></p>
      </div></section>
    </main>
  );
};
export default Signup;
