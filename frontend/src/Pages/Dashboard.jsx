import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { FiArrowRight, FiCheckCircle, FiCreditCard, FiHome, FiLock, FiLogOut, FiMapPin, FiPackage, FiPhone, FiSettings, FiShield, FiTruck, FiUser, FiX } from 'react-icons/fi';
import api, { clearSession, getSessionValue, setSessionUser } from '../services/api';
import { isValidAadhaar } from '../utils/aadhaar';

const Dashboard = () => {
  const bookingStatusLabels = { confirmed: 'Booking confirmed', preparing: 'Preparing your refill', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' };
  const navigate = useNavigate();
  const token = getSessionValue('accessToken');
  const [user, setUser] = useState(null);
  const [booking, setBooking] = useState(false);
  const [bookings, setBookings] = useState([]);
  const [bookingForm, setBookingForm] = useState({ consumerNumber: '', distributor: { sapCode: '', name: '' }, registeredMobile: '', address: { line1: '', city: '', state: '', postalCode: '' } });
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [cancellingBooking, setCancellingBooking] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const [kycOpen, setKycOpen] = useState(false);
  const [profile, setProfile] = useState({ firstName: '', email: '', mobile: '' });
  const [kyc, setKyc] = useState({ documentType: 'aadhaar', documentNumber: '', dateOfBirth: '', address: { line1: '', city: '', state: '', postalCode: '' } });
  const [savingProfile, setSavingProfile] = useState(false);
  const [submittingKyc, setSubmittingKyc] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const loadCurrentUser = () => {
      if (!getSessionValue('accessToken')) {
        setUser(null);
        navigate('/login', { replace: true });
        return;
      }
      api.get('/auth/me').then(({ data }) => {
        setUser(data.user);
        if (data.user.role === 'admin') { navigate('/admin', { replace: true }); return null; }
        if (data.user.role === 'delivery') { navigate('/delivery', { replace: true }); return null; }
        if (!data.user.profileComplete) { navigate('/complete-profile', { replace: true }); return null; }
        setBookingForm((current) => ({
          ...current,
          registeredMobile: current.registeredMobile || data.user.mobile,
          address: current.address.line1 ? current.address : (data.user.customerProfile?.address || current.address)
        }));
        return api.get('/bookings');
      }).then((response) => { if (response) setBookings(response.data.bookings); }).catch(() => {
        clearSession();
        navigate('/login', { replace: true });
      });
    };
    loadCurrentUser();
  }, [navigate]);

  if (!token) return <Navigate to="/login" replace />;

  const logout = async () => {
    try { await api.post('/auth/logout', { refreshToken: getSessionValue('refreshToken') }); }
    finally { clearSession(); navigate('/login'); }
  };
  const makeBooking = async (event) => {
    event.preventDefault();
    setBookingError('');
    setSubmittingBooking(true);
    try {
      const { data } = await api.post('/bookings', bookingForm);
      setBookings((current) => [data.booking, ...current]);
      setBooking(false);
      setNotice(`Refill request confirmed. Reference: ${data.booking.reference}. Delivery code: ${data.booking.deliveryOtp}.`);
    } catch (error) {
      setBookingError(error.response?.data?.message || 'Unable to place your refill request.');
    } finally {
      setSubmittingBooking(false);
    }
  };
  const cancelRefill = async () => {
    if (!latestBooking || !window.confirm(`Cancel refill ${latestBooking.reference}?`)) return;
    setCancellingBooking(true);
    try {
      const { data } = await api.post(`/bookings/${latestBooking._id}/cancel`);
      setBookings((current) => current.map((item) => item._id === data.booking._id ? data.booking : item));
      setNotice(`Booking ${data.booking.reference} was cancelled.`);
    } catch (error) {
      setNotice(error.response?.data?.message || 'Unable to cancel this booking.');
    } finally { setCancellingBooking(false); }
  };
  const openAccount = () => {
    setProfile({ firstName: user?.firstName || '', email: user?.email || '', mobile: user?.mobile || '' });
    setAccountOpen(true);
  };
  const saveProfile = async (event) => {
    event.preventDefault();
    setSavingProfile(true);
    try {
      const { data } = await api.put('/auth/me', profile);
      setUser(data.user);
      setSessionUser(data.user);
      setAccountOpen(false);
      setNotice('Your account details have been updated.');
    } catch (error) {
      setNotice(error.response?.data?.message || 'Unable to update your account.');
    } finally { setSavingProfile(false); }
  };
  const openKyc = () => {
    setKyc({ documentType: user?.kyc?.documentType || 'aadhaar', documentNumber: '', dateOfBirth: '', address: { line1: '', city: '', state: '', postalCode: '' } });
    setKycOpen(true);
  };
  const saveKyc = async (event) => {
    event.preventDefault();
    if (kyc.documentType === 'aadhaar' && !isValidAadhaar(kyc.documentNumber)) {
      setNotice('Enter a valid 12-digit Aadhaar number before submitting.');
      return;
    }
    setSubmittingKyc(true);
    try {
      const { data } = await api.post('/auth/kyc', kyc);
      setUser(data.user);
      setSessionUser(data.user);
      setKycOpen(false);
      setNotice('Your KYC has been submitted and is awaiting review.');
    } catch (error) {
      setNotice(error.response?.data?.message || 'Unable to submit KYC details.');
    } finally { setSubmittingKyc(false); }
  };
  const kycStatus = user?.kyc?.status || 'not_started';
  const kycLabels = { not_started: 'KYC required', pending: 'KYC under review', verified: 'KYC verified', rejected: 'KYC needs updating' };
  const aadhaarValid = kyc.documentType === 'aadhaar' && isValidAadhaar(kyc.documentNumber);
  const activeBooking = bookings.find((item) => ['confirmed', 'preparing', 'out_for_delivery'].includes(item.status));
  const latestBooking = bookings[0];
  const todayLabel = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  return <main className="dashboard-shell">
    <aside className="side-nav">
      <div className="brand"><span className="brand-mark">G</span>GasEase</div>
      <nav>
        <button className="nav-link nav-button active" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><FiHome />Overview</button>
        <button className="nav-link nav-button" onClick={() => document.getElementById('recent-activity')?.scrollIntoView({ behavior: 'smooth' })}><FiPackage />My bookings</button>
        <button className="nav-link nav-button" onClick={() => document.getElementById('refill-tracking')?.scrollIntoView({ behavior: 'smooth' })}><FiTruck />Track delivery</button>
        <button className="nav-link nav-button" onClick={() => document.getElementById('refill-tracking')?.scrollIntoView({ behavior: 'smooth' })}><FiMapPin />Delivery address</button>
        <button className="nav-link nav-button" onClick={openKyc}><FiShield />KYC verification</button>
        <button className="nav-link nav-button" onClick={openAccount}><FiSettings />Manage account</button>
      </nav>
      <button className="logout-button" onClick={logout}><FiLogOut />Sign out</button>
    </aside>
    <section className="dashboard-content">
      <header className="dashboard-header"><div><p className="eyebrow">{todayLabel}</p><h1>Welcome{user?.firstName ? `, ${user.firstName}` : ''}!</h1><p className="muted">Manage your LPG connection and refill bookings.</p></div><button className="avatar" onClick={openAccount} aria-label="Manage account">{user?.firstName?.slice(0, 2).toUpperCase() || 'GE'}</button></header>
      {notice && <div className="success-banner"><FiCheckCircle />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss"><FiX /></button></div>}
      <section className="hero-booking"><div><span className="status-pill"><span />BHARATGAS-STYLE REFILL SERVICE</span><h2>{activeBooking ? 'Your refill is in progress' : 'Ready to book a refill?'}</h2><p>{activeBooking ? `Booking ${activeBooking.reference} is ${bookingStatusLabels[activeBooking.status].toLowerCase()}.` : 'Place a domestic 14.2 kg refill request and track its status here.'}</p><button className="primary-button compact" onClick={() => { setBookingError(''); setBooking(true); }} disabled={Boolean(activeBooking)}>{activeBooking ? 'Booking in progress' : 'Book a refill'} {!activeBooking && <FiArrowRight />}</button></div><div className="cylinder-illustration"><div className="cylinder-handle" /><div className="cylinder-top" /><div className="cylinder-body"><span>GAS</span></div></div></section>
      <section className={`kyc-banner kyc-${kycStatus}`}><FiShield /><div><strong>{kycLabels[kycStatus]}</strong><span>{kycStatus === 'verified' ? 'Your identity details are verified.' : kycStatus === 'pending' ? 'Your submitted identity details are being reviewed.' : 'Submit identity details if your account requires KYC review.'}</span></div><button className="text-button" onClick={openKyc}>{kycStatus === 'not_started' ? 'Complete KYC' : 'View KYC'} <FiArrowRight /></button></section>
      <section className="dashboard-grid"><div className="info-card"><div className="card-icon orange"><FiPackage /></div><div><p>Latest booking</p><h3>{latestBooking?.reference || 'No bookings yet'}</h3><span>{latestBooking ? bookingStatusLabels[latestBooking.status] : 'Your booking will appear here'}</span></div></div><div className="info-card"><div className="card-icon blue"><FiMapPin /></div><div><p>Bharatgas distributor</p><h3>{latestBooking?.distributor?.name || 'Not added yet'}</h3><span>{latestBooking?.distributor?.sapCode || 'SAP code appears after booking'}</span></div></div><div className="info-card"><div className="card-icon green"><FiCreditCard /></div><div><p>Refill and payment</p><h3>14.2 kg domestic</h3><span>Cash on delivery</span></div></div></section>
      <section className="delivery-section" id="refill-tracking"><div className="section-heading"><div><p className="eyebrow">REFILL TRACKING</p><h2>{latestBooking ? `Booking ${latestBooking.reference}` : 'Your refill bookings'}</h2><p className="muted">Follow status updates recorded by the GasEase distributor team.</p></div></div>{latestBooking ? <><div className="delivery-summary"><div className="delivery-summary-icon"><FiTruck /></div><div><span className="delivery-status">{latestBooking.status.replaceAll('_', ' ').toUpperCase()}</span><h3>{bookingStatusLabels[latestBooking.status]}</h3><p>{latestBooking.address.line1}, {latestBooking.address.city}, {latestBooking.address.state} {latestBooking.address.postalCode}</p></div></div><div className="booking-reference-note">Distributor: {latestBooking.distributor.name} | Consumer no. {latestBooking.consumerNumber}</div>{latestBooking.deliveryOtp && <div className="customer-delivery-otp"><span>Delivery confirmation code</span><strong>{latestBooking.deliveryOtp}</strong><small>Share this code with the delivery person only when your cylinder arrives.</small></div>}{['confirmed', 'preparing'].includes(latestBooking.status) && <button className="cancel-booking-button" onClick={cancelRefill} disabled={cancellingBooking}>{cancellingBooking ? 'Cancelling?' : 'Cancel this booking'}</button>}<div className="delivery-progress">{(latestBooking.status === 'cancelled' ? ['confirmed', 'cancelled'] : ['confirmed', 'preparing', 'out_for_delivery', 'delivered']).map((status, index, steps) => { const currentIndex = steps.indexOf(latestBooking.status); const complete = latestBooking.status === 'cancelled' ? status === 'cancelled' : index <= currentIndex; return <div className={`delivery-step ${complete ? 'complete' : ''} ${latestBooking.status === status ? 'active' : ''}`} key={status}><span>{complete ? <FiCheckCircle /> : index + 1}</span><div><strong>{bookingStatusLabels[status]}</strong><small>{latestBooking.events?.find((event) => event.status === status)?.note || 'Waiting for this update.'}</small></div></div>; })}</div></> : <div className="empty-bookings"><FiPackage /><strong>No refill request yet</strong><span>Your confirmed bookings and delivery updates will appear here.</span><button className="text-button" onClick={() => setBooking(true)}>Book a refill <FiArrowRight /></button></div>}</section>
      <section className="services-section"><div className="section-heading"><div><p className="eyebrow">GASEASE SERVICES</p><h2>Manage your connection</h2><p className="muted">Booking and tracking run inside this GasEase app.</p></div></div><div className="services-grid"><article className="service-card"><div className="card-icon orange"><FiPackage /></div><h3>Book a refill</h3><p>Submit a Bharatgas-style domestic refill request.</p><button className="text-button" onClick={() => setBooking(true)} disabled={Boolean(activeBooking)}>Start booking <FiArrowRight /></button></article><article className="service-card"><div className="card-icon blue"><FiTruck /></div><h3>Track a booking</h3><p>Review your latest booking reference and status history.</p><button className="text-button" onClick={() => document.getElementById('refill-tracking')?.scrollIntoView({ behavior: 'smooth' })}>View tracking <FiArrowRight /></button></article><article className="service-card"><div className="card-icon green"><FiShield /></div><h3>Identity details</h3><p>Submit KYC details for account review.</p><button className="text-button" onClick={openKyc}>Manage KYC <FiArrowRight /></button></article><article className="service-card"><div className="card-icon purple"><FiSettings /></div><h3>Account details</h3><p>Update the name, email, or mobile number on your account.</p><button className="text-button" onClick={openAccount}>Manage account <FiArrowRight /></button></article></div></section>
      <section className="activity-section" id="recent-activity"><div className="section-heading"><div><h2>Refill history</h2><p className="muted">Your recent bookings and their current status.</p></div></div>{bookings.length ? bookings.map((item) => <div className="activity-row" key={item._id}><div className="activity-icon"><FiPackage /></div><div><h3>{item.reference}</h3><p>{item.distributor.name} ? {new Date(item.createdAt).toLocaleDateString('en-IN')}</p></div><span className="activity-status">{bookingStatusLabels[item.status]}</span></div>) : <p className="empty-history">No bookings to show yet.</p>}</section>
    </section>
    {booking && <div className="modal-backdrop" role="presentation"><section className="booking-modal account-modal refill-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title"><button className="modal-close" onClick={() => setBooking(false)} aria-label="Close"><FiX /></button><div className="card-icon orange"><FiPackage /></div><p className="eyebrow">BHARATGAS-STYLE REFILL</p><h2 id="booking-title">Book an LPG refill</h2><p className="muted">Enter the details printed on your Bharatgas connection and choose the delivery address.</p><div className="booking-demo-note">GasEase demo booking: this request is stored in this app and is not sent to BPCL.</div>{bookingError && <p className="form-alert" role="alert">{bookingError}</p>}<form className="auth-form profile-form" onSubmit={makeBooking}><label>Consumer number<input value={bookingForm.consumerNumber} onChange={(event) => setBookingForm({ ...bookingForm, consumerNumber: event.target.value.toUpperCase().slice(0, 20) })} placeholder="From your LPG consumer card" autoComplete="off" required /></label><div className="kyc-address-grid"><label>Distributor SAP code<input value={bookingForm.distributor.sapCode} onChange={(event) => setBookingForm({ ...bookingForm, distributor: { ...bookingForm.distributor, sapCode: event.target.value.toUpperCase().slice(0, 12) } })} placeholder="SAP code" autoComplete="off" required /></label><label>Distributor name<input value={bookingForm.distributor.name} onChange={(event) => setBookingForm({ ...bookingForm, distributor: { ...bookingForm.distributor, name: event.target.value } })} placeholder="Agency name" required /></label></div><label>Registered mobile number<input type="tel" value={bookingForm.registeredMobile} onChange={(event) => setBookingForm({ ...bookingForm, registeredMobile: event.target.value })} autoComplete="tel" required /></label><div className="kyc-form-section"><strong>Delivery address</strong><span>Enter the address for this refill.</span></div><label>Address line<input value={bookingForm.address.line1} onChange={(event) => setBookingForm({ ...bookingForm, address: { ...bookingForm.address, line1: event.target.value } })} placeholder="House number, street, area" required /></label><div className="kyc-address-grid"><label>City<input value={bookingForm.address.city} onChange={(event) => setBookingForm({ ...bookingForm, address: { ...bookingForm.address, city: event.target.value } })} required /></label><label>State<input value={bookingForm.address.state} onChange={(event) => setBookingForm({ ...bookingForm, address: { ...bookingForm.address, state: event.target.value } })} required /></label></div><label>PIN code<input inputMode="numeric" value={bookingForm.address.postalCode} onChange={(event) => setBookingForm({ ...bookingForm, address: { ...bookingForm.address, postalCode: event.target.value.replace(/\D/g, '').slice(0, 6) } })} pattern="[0-9]{6}" placeholder="6-digit PIN code" required /></label><div className="booking-product-row"><span>Domestic LPG refill</span><strong>14.2 kg ? 1 cylinder</strong></div><div className="booking-product-row"><span>Payment</span><strong>Cash on delivery</strong></div><button className="primary-button" type="submit" disabled={submittingBooking}>{submittingBooking ? 'Placing booking?' : 'Confirm refill booking'} <FiArrowRight /></button></form></section></div>}
    {accountOpen && <div className="modal-backdrop" role="presentation"><section className="booking-modal account-modal" role="dialog" aria-modal="true" aria-labelledby="account-title"><button className="modal-close" onClick={() => setAccountOpen(false)} aria-label="Close"><FiX /></button><div className="card-icon blue"><FiUser /></div><p className="eyebrow">MY ACCOUNT</p><h2 id="account-title">Manage account</h2><p className="muted">Keep your contact details up to date.</p><form className="auth-form profile-form" onSubmit={saveProfile}><label>Full name<span className="input-wrap"><FiUser /><input value={profile.firstName} onChange={(event) => setProfile({ ...profile, firstName: event.target.value })} autoComplete="name" required /></span></label><label>Email address<span className="input-wrap"><FiCreditCard /><input type="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} autoComplete="email" required /></span></label><label>Mobile number<span className="input-wrap"><FiPhone /><input type="tel" value={profile.mobile} onChange={(event) => setProfile({ ...profile, mobile: event.target.value })} autoComplete="tel" required /></span></label><button className="primary-button" type="submit" disabled={savingProfile}>{savingProfile ? 'Saving...' : 'Save changes'}</button></form></section></div>}
    {kycOpen && <div className="modal-backdrop" role="presentation"><section className="booking-modal account-modal kyc-modal" role="dialog" aria-modal="true" aria-labelledby="kyc-title"><button className="modal-close" onClick={() => setKycOpen(false)} aria-label="Close"><FiX /></button><div className="card-icon green"><FiShield /></div><p className="eyebrow">IDENTITY VERIFICATION</p><h2 id="kyc-title">Complete your KYC</h2><p className="muted">Add your identity and address details for LPG booking.</p><div className="kyc-privacy-note"><FiLock /><span>Your full document number is never displayed again. We store a one-way digest and display only the last four digits after submission.</span></div>{kycStatus === 'pending' && <div className="kyc-modal-status">Your submission is under review{user?.kyc?.documentLastFour ? ` ? ending ${user.kyc.documentLastFour}` : ''}</div>}{kycStatus === 'verified' ? <div className="kyc-modal-status verified"><FiCheckCircle /> Your KYC is verified.</div> : <form className="auth-form profile-form" onSubmit={saveKyc}><label>Identity document<select value={kyc.documentType} onChange={(event) => setKyc({ ...kyc, documentType: event.target.value, documentNumber: '' })}><option value="aadhaar">Aadhaar</option><option value="pan">PAN</option><option value="voter_id">Voter ID</option><option value="driving_licence">Driving licence</option></select></label><label>{kyc.documentType === 'aadhaar' ? 'Aadhaar number' : 'Document number'}<input className={kyc.documentType === 'aadhaar' ? 'sensitive-input' : ''} type={kyc.documentType === 'aadhaar' ? 'password' : 'text'} inputMode={kyc.documentType === 'aadhaar' ? 'numeric' : undefined} autoComplete="off" value={kyc.documentNumber} onChange={(event) => setKyc({ ...kyc, documentNumber: kyc.documentType === 'aadhaar' ? event.target.value.replace(/\D/g, '').slice(0, 12) : event.target.value.toUpperCase().slice(0, 20) })} placeholder={kyc.documentType === 'aadhaar' ? 'Enter 12-digit Aadhaar number' : 'Enter document number'} minLength={kyc.documentType === 'aadhaar' ? 12 : 6} maxLength={kyc.documentType === 'aadhaar' ? 12 : 20} required />{kyc.documentType === 'aadhaar' && <span className={aadhaarValid ? 'aadhaar-feedback valid' : 'aadhaar-feedback'}>{aadhaarValid ? 'Number format and checksum are valid. This does not verify identity with UIDAI.' : kyc.documentNumber.length === 12 ? 'This number failed the Aadhaar checksum. Check the digits and try again.' : 'Enter 12 digits. Your number is masked while you type.'}</span>}</label><label>Date of birth<input type="date" value={kyc.dateOfBirth} onChange={(event) => setKyc({ ...kyc, dateOfBirth: event.target.value })} required /></label><div className="kyc-form-section"><strong>Residential address</strong><span>Use the address where your LPG connection is registered.</span></div><label>Address line<input value={kyc.address.line1} onChange={(event) => setKyc({ ...kyc, address: { ...kyc.address, line1: event.target.value } })} placeholder="House number, street, area" required /></label><div className="kyc-address-grid"><label>City<input value={kyc.address.city} onChange={(event) => setKyc({ ...kyc, address: { ...kyc.address, city: event.target.value } })} required /></label><label>State<input value={kyc.address.state} onChange={(event) => setKyc({ ...kyc, address: { ...kyc.address, state: event.target.value } })} required /></label></div><label>PIN code<input inputMode="numeric" value={kyc.address.postalCode} onChange={(event) => setKyc({ ...kyc, address: { ...kyc.address, postalCode: event.target.value.replace(/\D/g, '').slice(0, 6) } })} pattern="[0-9]{6}" placeholder="6-digit PIN code" required /></label><button className="primary-button" type="submit" disabled={submittingKyc || (kyc.documentType === 'aadhaar' && !aadhaarValid)}>{submittingKyc ? 'Submitting...' : 'Submit for review'} <FiArrowRight /></button></form>}</section></div>}
  </main>;
};

export default Dashboard;
