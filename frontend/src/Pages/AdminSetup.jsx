import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { FiShield } from 'react-icons/fi';
import api, { storeSession } from '../services/api';

export default function AdminSetup() {
  const [available, setAvailable] = useState(null);
  const [form, setForm] = useState({ firstName: '', email: '', mobile: '', password: '', setupKey: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/auth/admin-setup-status')
      .then(({ data }) => setAvailable(data.available))
      .catch(() => { setAvailable(false); setError('Could not check setup status. Make sure the backend is running.'); });
  }, []);

  const update = (event) => setForm(current => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/setup-admin', form);
      storeSession(data);
      navigate('/admin');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not create the administrator account.');
      if (err.response?.status === 409) setAvailable(false);
    } finally { setLoading(false); }
  };

  return (
    <main className="profile-setup-page">
      <section className="profile-setup-card admin-setup-card">
        <span className="eyebrow">GASEASE ADMINISTRATION</span>
        <h1>Create your first admin</h1>
        {available === null ? <p className="muted">Checking whether first time setup is available…</p> : available ? <>
          <p className="muted">Set up the first administrator account for this GasEase database.</p>
          <form className="profile-setup-form" onSubmit={submit}>
            {error && <p className="form-alert" role="alert">{error}</p>}
            <label>Full name<input name="firstName" value={form.firstName} onChange={update} autoComplete="name" required /></label>
            <div className="profile-setup-grid">
              <label>Email address<input name="email" type="email" value={form.email} onChange={update} autoComplete="email" required /></label>
              <label>Mobile number<input name="mobile" type="tel" value={form.mobile} onChange={update} autoComplete="tel" required /></label>
            </div>
            <label>Password<input name="password" type="password" value={form.password} onChange={update} autoComplete="new-password" minLength="8" required /></label>
            <label>Setup key<input name="setupKey" type="password" value={form.setupKey} onChange={update} autoComplete="off" required /></label>
            <button className="primary-button" type="submit" disabled={loading}>{loading ? 'Creating account…' : <><FiShield /> Create admin account</>}</button>
          </form>
        </> : <>
          <p className="muted">First administrator setup is unavailable. An admin may already exist, or the setup key has not been configured.</p>
          {error && <p className="form-alert" role="alert">{error}</p>}
          <Link className="primary-button admin-setup-signin" to="/admin/login">Go to admin sign in</Link>
        </>}
      </section>
    </main>
  );
}
