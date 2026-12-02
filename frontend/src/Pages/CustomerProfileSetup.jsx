import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { FiArrowRight, FiMapPin, FiShield, FiUser } from 'react-icons/fi';
import api, { clearSession, getSessionValue, setSessionUser } from '../services/api';
import { isValidAadhaar } from '../utils/aadhaar';

const emptyProfile = {
  firstName: '', mobile: '', fatherName: '', gender: '', dateOfBirth: '', aadhaar: '',
  address: { line1: '', city: '', state: '', postalCode: '' }
};

const CustomerProfileSetup = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyProfile);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const token = getSessionValue('accessToken');

  useEffect(() => {
    if (!token) return;
    api.get('/auth/me').then(({ data }) => {
      if (data.user.role !== 'customer') {
        navigate(data.user.role === 'admin' ? '/admin' : '/delivery', { replace: true });
        return;
      }
      if (data.user.profileComplete) {
        navigate('/dashboard', { replace: true });
        return;
      }
      setForm((current) => ({ ...current, firstName: data.user.firstName || '', mobile: data.user.mobile || '' }));
    }).catch(() => {
      clearSession();
      navigate('/login', { replace: true });
    }).finally(() => setLoading(false));
  }, [navigate, token]);

  if (!token) return <Navigate to="/login" replace />;
  const changeAddress = (key, value) => setForm((current) => ({ ...current, address: { ...current.address, [key]: value } }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!isValidAadhaar(form.aadhaar)) {
      setError('Enter a valid 12-digit Aadhaar number. This checks the number format only.');
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.post('/auth/complete-profile', form);
      setSessionUser(data.user);
      navigate('/dashboard', { replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not save your customer details.');
    } finally { setSaving(false); }
  };

  return <main className="profile-setup-page"><section className="profile-setup-card"><span className="eyebrow">CUSTOMER PROFILE · STEP 1 OF 1</span><h1>Complete your customer details</h1><p className="muted">Add your contact and delivery information to continue to your dashboard.</p>{error && <p className="form-alert" role="alert">{error}</p>}{loading ? <p className="muted">Loading your account…</p> : <form className="profile-setup-form" onSubmit={submit}><label>Full name<span className="input-wrap"><FiUser /><input value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} autoComplete="name" required /></span></label><label>Father’s name<input value={form.fatherName} onChange={(event) => setForm({ ...form, fatherName: event.target.value })} autoComplete="off" required /></label><div className="profile-setup-grid"><label>Mobile number<input type="tel" value={form.mobile} onChange={(event) => setForm({ ...form, mobile: event.target.value })} autoComplete="tel" required /></label><label>Gender<select value={form.gender} onChange={(event) => setForm({ ...form, gender: event.target.value })} required><option value="">Select gender</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option></select></label></div><div className="profile-setup-grid"><label>Date of birth<input type="date" value={form.dateOfBirth} onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })} max={new Date().toISOString().slice(0, 10)} required /></label><label>Aadhaar number<input type="password" inputMode="numeric" value={form.aadhaar} onChange={(event) => setForm({ ...form, aadhaar: event.target.value.replace(/\D/g, '').slice(0, 12) })} autoComplete="off" placeholder="12 digits" minLength={12} maxLength={12} required /></label></div><div className="profile-setup-address"><FiMapPin /><strong>Residential address</strong></div><label>Address line<input value={form.address.line1} onChange={(event) => changeAddress('line1', event.target.value)} autoComplete="street-address" required /></label><div className="profile-setup-grid"><label>City<input value={form.address.city} onChange={(event) => changeAddress('city', event.target.value)} autoComplete="address-level2" required /></label><label>State<input value={form.address.state} onChange={(event) => changeAddress('state', event.target.value)} autoComplete="address-level1" required /></label><label>PIN code<input inputMode="numeric" value={form.address.postalCode} onChange={(event) => changeAddress('postalCode', event.target.value.replace(/\D/g, '').slice(0, 6))} autoComplete="postal-code" pattern="[0-9]{6}" required /></label></div><p className="profile-setup-privacy"><FiShield /> Aadhaar is checked for format only, not verified with UIDAI. We store a one-way hash and last four digits, not the full number.</p><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Saving details…' : <>Continue to dashboard <FiArrowRight /></>}</button></form>}</section></main>;
};

export default CustomerProfileSetup;
