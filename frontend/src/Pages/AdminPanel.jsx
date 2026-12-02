import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { FiArrowLeft, FiBox, FiCheckCircle, FiClipboard, FiEye, FiEyeOff, FiLogOut, FiMoreHorizontal, FiRefreshCw, FiShield, FiTruck, FiUserPlus, FiUsers } from 'react-icons/fi';
import { startRegistration } from '@simplewebauthn/browser';
import api, { clearSession, getSessionValue } from '../services/api';

const statuses = {
  confirmed: 'Confirmed', preparing: 'Preparing', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled'
};
const nextStatuses = {
  confirmed: ['preparing', 'cancelled'], preparing: ['cancelled'], out_for_delivery: [], delivered: [], cancelled: []
};
const tabs = [
  { id: 'overview', label: 'Overview', icon: FiBox },
  { id: 'kyc', label: 'KYC approvals', icon: FiShield },
  { id: 'bookings', label: 'Bookings', icon: FiClipboard },
  { id: 'customers', label: 'Customers', icon: FiUsers },
  { id: 'delivery', label: 'Delivery team', icon: FiTruck },
  { id: 'resets', label: 'Password resets', icon: FiShield },
  { id: 'accounts', label: 'Admin accounts', icon: FiUserPlus },
  { id: 'inventory', label: 'Cylinder stock', icon: FiBox }
];

const AdminPanel = () => {
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  const [sectionsMenuOpen, setSectionsMenuOpen] = useState(false);
  const sectionsMenuRef = useRef(null);
  const [summary, setSummary] = useState({ customers: 0, bookings: 0, pendingKyc: 0, totalCylindersInStock: 0 });
  const [inventory, setInventory] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [adminAccounts, setAdminAccounts] = useState([]);
  const [deliveryPasswordResets, setDeliveryPasswordResets] = useState([]);
  const [adminForm, setAdminForm] = useState({ firstName: '', email: '', mobile: '', password: '' });
  const [deliveryForm, setDeliveryForm] = useState({ firstName: '', email: '', mobile: '', password: '' });
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [kycQueue, setKycQueue] = useState([]);
  const [passkeys, setPasskeys] = useState([]);
  const [deliveryPhotoUrls, setDeliveryPhotoUrls] = useState({});
  const [stockForm, setStockForm] = useState({ available: 0, lowStockThreshold: 5 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [overviewResponse, bookingResponse, customerResponse, accountsResponse, kycResponse, passkeyResponse, resetResponse] = await Promise.all([
        api.get('/admin/overview'), api.get('/bookings'), api.get('/admin/customers'), api.get('/admin/accounts'), api.get('/admin/kyc'), api.get('/passkeys'), api.get('/admin/delivery-password-resets')
      ]);
      const nextInventory = overviewResponse.data.inventory || [];
      setSummary(overviewResponse.data.summary);
      setInventory(nextInventory);
      setBookings(bookingResponse.data.bookings);
      setCustomers(customerResponse.data.customers);
      setAdminAccounts(accountsResponse.data.admins);
      setKycQueue(kycResponse.data.requests);
      setPasskeys(passkeyResponse.data.passkeys);
      setDeliveryPasswordResets(resetResponse.data.requests || []);
      const stock = nextInventory.find((item) => item.product === 'domestic_14_2');
      setStockForm({ available: stock?.available || 0, lowStockThreshold: stock?.lowStockThreshold ?? 5 });
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        clearSession();
        navigate('/admin/login', { replace: true });
        return;
      }
      setError(requestError.response?.status === 403
        ? 'This signed-in account is not an admin in the database used by the backend. Promote the same sign-in email from the Backend folder with: npm.cmd run make-admin -- your-email@example.com. If you already did, check that Backend/.env points to the database used by the running server, then refresh.'
        : requestError.response?.data?.message || 'Could not load the admin panel.');
    } finally { setLoading(false); }
  }, [navigate]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    if (!sectionsMenuOpen) return undefined;
    const closeMenu = (event) => {
      if (!sectionsMenuRef.current?.contains(event.target)) setSectionsMenuOpen(false);
    };
    document.addEventListener('mousedown', closeMenu);
    return () => document.removeEventListener('mousedown', closeMenu);
  }, [sectionsMenuOpen]);

  const reviewKyc = async (request, status) => {
    const rejectionReason = status === 'rejected' ? window.prompt('Enter a reason for rejecting this KYC request:') : '';
    if (status === 'rejected' && !rejectionReason?.trim()) return;
    setSaving(true);
    setError('');
    try {
      await api.patch(`/admin/kyc/${request._id}`, { status, rejectionReason });
      setKycQueue((current) => current.filter((item) => item._id !== request._id));
      setSummary((current) => ({ ...current, pendingKyc: Math.max(0, current.pendingKyc - 1) }));
      setCustomers((current) => current.map((item) => item._id === request._id ? { ...item, kyc: { ...item.kyc, status } } : item));
      setNotice(`KYC request ${status === 'verified' ? 'approved' : 'rejected'}.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update this KYC request.');
    } finally { setSaving(false); }
  };

  const updateBooking = async (booking, status) => {
    setSaving(true);
    setError('');
    try {
      const { data } = await api.patch(`/bookings/${booking._id}/status`, { status });
      setBookings((current) => current.map((item) => item._id === booking._id ? data.booking : item));
      if (status === 'cancelled') await loadData();
      else setNotice(`Booking ${booking.reference} updated to ${statuses[status]}.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update this booking.');
    } finally { setSaving(false); }
  };

  const dispatchBooking = async (booking) => {
    setSaving(true);
    setError('');
    try {
      const { data } = await api.patch(`/bookings/${booking._id}/dispatch`);
      setBookings((current) => current.map((item) => item._id === booking._id ? data.booking : item));
      setNotice(`Booking ${booking.reference} dispatched to ${data.booking.deliveryAgent?.firstName || 'delivery staff'}.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not dispatch this booking.');
    } finally { setSaving(false); }
  };

  const resetDeliveryCode = async (booking) => {
    if (!window.confirm(`Create a new delivery code for ${booking.reference}? The customer will see it in their dashboard.`)) return;
    setSaving(true);
    setError('');
    try {
      await api.post(`/bookings/${booking._id}/reset-delivery-code`);
      setNotice(`A new delivery code is ready for ${booking.reference}. Ask the customer to refresh their dashboard.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not reset this delivery code.');
    } finally { setSaving(false); }
  };

  const viewDeliveryPhoto = async (booking) => {
    setError('');
    try {
      const { data } = await api.get(`/bookings/${booking._id}/proof`, { responseType: 'blob' });
      setDeliveryPhotoUrls((current) => ({ ...current, [booking._id]: URL.createObjectURL(data) }));
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load the delivery photo.');
    }
  };

  const saveStock = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { data } = await api.patch('/admin/inventory/domestic_14_2', stockForm);
      const nextInventory = [...inventory.filter((item) => item.product !== data.inventory.product), data.inventory];
      setInventory(nextInventory);
      setSummary((current) => ({ ...current, totalCylindersInStock: nextInventory.reduce((sum, item) => sum + item.available, 0) }));
      setNotice('Cylinder stock updated.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update cylinder stock.');
    } finally { setSaving(false); }
  };

  const createAdmin = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post('/admin/accounts', adminForm);
      setAdminAccounts((current) => [data.admin, ...current]);
      setAdminForm({ firstName: '', email: '', mobile: '', password: '' });
      setNotice('Admin account created. Its owner can sign in and enroll this device passkey separately.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not create this admin account.');
    } finally { setSaving(false); }
  };

  const createDeliveryAccount = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post('/admin/accounts', { ...deliveryForm, role: 'delivery' });
      setAdminAccounts((current) => [data.admin, ...current]);
      setDeliveryForm({ firstName: '', email: '', mobile: '', password: '' });
      setNotice('Delivery account created. Share its sign-in details privately.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not create this delivery account.');
    } finally { setSaving(false); }
  };

  const registerPasskey = async () => {
    setSaving(true);
    setError('');
    try {
      const { data: registration } = await api.post('/passkeys/registration-options');
      const response = await startRegistration({ optionsJSON: registration.options });
      await api.post('/passkeys/verify-registration', { challengeId: registration.challengeId, response });
      const { data } = await api.get('/passkeys');
      setPasskeys(data.passkeys);
      setNotice('This device is ready for administrator verification at sign-in.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || 'Could not register device verification.');
    } finally { setSaving(false); }
  };

  const removePasskey = async (passkeyId) => {
    setSaving(true);
    setError('');
    try {
      await api.delete(`/passkeys/${passkeyId}`);
      setPasskeys((current) => current.filter((passkey) => passkey.id !== passkeyId));
      setNotice('Device passkey removed.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not remove this device passkey.');
    } finally { setSaving(false); }
  };

  const activeInventory = inventory.find((item) => item.product === 'domestic_14_2');
  const signOut = async () => {
    try { await api.post('/auth/logout', { refreshToken: getSessionValue('refreshToken') }); }
    finally { clearSession(); navigate('/admin/login'); }
  };

  return <main className="admin-panel-shell">
    <header className="admin-panel-header"><div><Link className="admin-back" to="/dashboard"><FiArrowLeft /> Customer dashboard</Link><p className="eyebrow">GASEASE OPERATIONS</p><h1>Admin panel</h1><p className="muted">Manage refill operations, customer requests, and local stock.</p></div><div className="admin-header-actions"><button className="secondary-button" onClick={loadData} disabled={loading}><FiRefreshCw /> Refresh</button><button className="secondary-button" onClick={signOut}><FiLogOut /> Sign out</button></div></header>
    {error && <p className="form-alert" role="alert">{error}</p>}{notice && <p className="admin-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notice">×</button></p>}
    <section className="admin-kpi-grid"><article><FiUsers /><span>Total customers</span><strong>{summary.customers}</strong></article><article><FiClipboard /><span>All bookings</span><strong>{summary.bookings}</strong></article><article><FiShield /><span>KYC awaiting review</span><strong>{summary.pendingKyc}</strong></article><article><FiBox /><span>Cylinders in stock</span><strong>{summary.totalCylindersInStock}</strong></article></section>
    <nav className="admin-tabs admin-tabs-menu" aria-label="Admin sections"><div className="admin-section-menu" ref={sectionsMenuRef}><button className="admin-section-menu-trigger" type="button" aria-label="Open admin sections" aria-expanded={sectionsMenuOpen} aria-haspopup="menu" onClick={() => setSectionsMenuOpen((open) => !open)}><FiMoreHorizontal /></button>{sectionsMenuOpen && <div className="admin-section-menu-popover" role="menu">{tabs.map(({ id, label, icon: Icon }) => <button key={id} role="menuitem" className={tab === id ? 'admin-tab active' : 'admin-tab'} onClick={() => { setTab(id); setSectionsMenuOpen(false); }}><Icon />{label}{id === 'kyc' && summary.pendingKyc > 0 && <span>{summary.pendingKyc}</span>}</button>)}</div>}</div><span className="admin-current-section">{tabs.find((item) => item.id === tab)?.label}</span></nav>
    {loading ? <div className="admin-loading">Loading admin data…</div> : <>
      {tab === 'overview' && <><section className="admin-overview-grid"><article className="admin-overview-card"><p className="eyebrow">INVENTORY STATUS</p><h2>{activeInventory?.name || 'Domestic LPG cylinder, 14.2 kg'}</h2><strong>{activeInventory?.available ?? 0} available</strong><span>{!activeInventory ? 'Set the starting stock in Cylinder stock.' : activeInventory.available <= activeInventory.lowStockThreshold ? 'Low stock: replenish soon.' : 'Stock is above the low-stock threshold.'}</span><button className="text-button" onClick={() => setTab('inventory')}>Manage stock <FiBox /></button></article><article className="admin-overview-card"><p className="eyebrow">KYC REVIEW</p><h2>{summary.pendingKyc ? `${summary.pendingKyc} request${summary.pendingKyc === 1 ? '' : 's'} need attention` : 'No pending KYC requests'}</h2><span>Review submitted account details and record an internal decision.</span><button className="text-button" onClick={() => setTab('kyc')}>Open KYC queue <FiShield /></button></article><article className="admin-overview-card"><p className="eyebrow">BOOKING OPERATIONS</p><h2>{bookings.filter((item) => ['confirmed', 'preparing', 'out_for_delivery'].includes(item.status)).length} active refill requests</h2><span>Update booking status to publish progress in the customer dashboard.</span><button className="text-button" onClick={() => setTab('bookings')}>View bookings <FiClipboard /></button></article></section><section className="admin-section admin-passkey-section"><div className="admin-section-heading"><div><p className="eyebrow">ADMIN SIGN-IN SECURITY</p><h2>Device verification</h2><p className="muted">Register Windows Hello or your device biometrics. Your face or fingerprint stays on your device; GasEase stores only a public key.</p></div><button className="primary-button" type="button" onClick={registerPasskey} disabled={saving}><FiShield /> Register this device</button></div>{passkeys.length ? <ul className="admin-passkey-list">{passkeys.map((passkey) => <li key={passkey.id}><span><FiShield /><span><strong>{passkey.name}</strong><small>Added {new Date(passkey.createdAt).toLocaleDateString('en-IN')}</small></span></span><button className="admin-reject" type="button" onClick={() => removePasskey(passkey.id)} disabled={saving}>Remove</button></li>)}</ul> : <p className="admin-passkey-empty">No device is registered yet. Register this device, then use the device verification button on the admin sign-in page.</p>}</section></>}
      {tab === 'kyc' && <section className="admin-section"><div className="admin-section-heading"><div><p className="eyebrow">IDENTITY REQUESTS</p><h2>KYC approvals</h2><p className="muted">Aadhaar checksum validation is not UIDAI identity authentication.</p></div></div>{kycQueue.length === 0 ? <div className="empty-bookings"><FiShield /><strong>No KYC requests pending</strong><span>New customer submissions will appear here.</span></div> : <div className="admin-record-list">{kycQueue.map((request) => <article className="admin-record-card" key={request._id}><div className="admin-record-heading"><div><h3>{request.firstName}</h3><span>{request.email} · {request.mobile}</span></div><span className="admin-status">Pending review</span></div><dl className="admin-record-fields"><div><dt>Document</dt><dd>{request.kyc.documentType?.replaceAll('_', ' ') || 'Identity document'}</dd></div><div><dt>Number ending</dt><dd>{request.kyc.documentLastFour ? `**** ${request.kyc.documentLastFour}` : 'Not available'}</dd></div><div><dt>Date of birth</dt><dd>{request.kyc.dateOfBirth ? new Date(request.kyc.dateOfBirth).toLocaleDateString('en-IN') : 'Not provided'}</dd></div><div><dt>Submitted</dt><dd>{request.kyc.submittedAt ? new Date(request.kyc.submittedAt).toLocaleDateString('en-IN') : 'N/A'}</dd></div><div><dt>Address</dt><dd>{[request.kyc.address?.line1, request.kyc.address?.city, request.kyc.address?.state, request.kyc.address?.postalCode].filter(Boolean).join(', ') || 'Not provided'}</dd></div></dl><div className="admin-record-actions"><button className="admin-approve" onClick={() => reviewKyc(request, 'verified')} disabled={saving}><FiCheckCircle /> Approve</button><button className="admin-reject" onClick={() => reviewKyc(request, 'rejected')} disabled={saving}>Reject</button></div></article>)}</div>}</section>}
      {tab === 'bookings' && <section className="admin-section"><div className="admin-section-heading"><div><p className="eyebrow">REFILL OPERATIONS</p><h2>Dispatch and delivery</h2><p className="muted">Move a booking to Preparing, then dispatch it. The system assigns it to the delivery partner with the fewest active deliveries. Delivery staff confirm completion with the customer code and a photo.</p></div></div>{bookings.length === 0 ? <div className="empty-bookings"><FiClipboard /><strong>No bookings recorded</strong></div> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Reference</th><th>Customer</th><th>Consumer no.</th><th>Distributor</th><th>Delivery address</th><th>Dispatch to</th><th>Status</th><th>Delivery proof</th><th>Update</th></tr></thead><tbody>{bookings.map((booking) => <tr key={booking._id}><td><strong>{booking.reference}</strong><small>{new Date(booking.createdAt).toLocaleDateString('en-IN')}</small></td><td>{booking.user?.firstName || 'Customer'}<small>{booking.user?.email || ''}</small></td><td>{booking.consumerNumber}</td><td>{booking.distributor.name}<small>{booking.distributor.sapCode}</small></td><td>{booking.address.line1}, {booking.address.city} {booking.address.postalCode}</td><td>{booking.deliveryAgent?.firstName || (booking.status === 'preparing' ? <button className="secondary-button" type="button" onClick={() => dispatchBooking(booking)} disabled={saving || !adminAccounts.some((account) => account.role === 'delivery')}>{adminAccounts.some((account) => account.role === 'delivery') ? 'Auto assign & dispatch' : 'Create delivery account'}</button> : '—')}{booking.status === 'out_for_delivery' && <button className="text-button" type="button" onClick={() => resetDeliveryCode(booking)} disabled={saving}>Reset code</button>}</td><td><span className={`admin-status status-${booking.status}`}>{statuses[booking.status]}</span></td><td>{booking.hasDeliveryProof ? (deliveryPhotoUrls[booking._id] ? <a href={deliveryPhotoUrls[booking._id]} target="_blank" rel="noreferrer"><img className="admin-delivery-proof-thumb" src={deliveryPhotoUrls[booking._id]} alt={`Delivery proof for ${booking.reference}`} /></a> : <button className="text-button" type="button" onClick={() => viewDeliveryPhoto(booking)}>View photo</button>) : '—'}</td><td><select aria-label={`Update ${booking.reference}`} value="" onChange={(event) => event.target.value && updateBooking(booking, event.target.value)} disabled={saving || nextStatuses[booking.status].length === 0}><option value="">{nextStatuses[booking.status].length ? 'Choose status' : 'No action'}</option>{nextStatuses[booking.status].map((status) => <option key={status} value={status}>{statuses[status]}</option>)}</select></td></tr>)}</tbody></table></div>}</section>}
      {tab === 'customers' && <section className="admin-section"><div className="admin-section-heading"><div><p className="eyebrow">CUSTOMER DIRECTORY</p><h2>All customers <small>({customers.length})</small></h2><p className="muted">Aadhaar is masked; this app does not verify identity with UIDAI.</p></div></div>{customers.length === 0 ? <div className="empty-bookings"><FiUsers /><strong>No customers registered</strong></div> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Name</th><th>Father’s name</th><th>Email</th><th>Mobile</th><th>Gender</th><th>Date of birth</th><th>Address</th><th>Aadhaar</th><th>KYC status</th><th>Joined</th></tr></thead><tbody>{customers.map((customer) => <tr key={customer._id}><td>{customer.firstName}</td><td>{customer.customerProfile?.fatherName || 'Not completed'}</td><td>{customer.email}</td><td>{customer.mobile}</td><td>{customer.customerProfile?.gender?.replaceAll('_', ' ') || 'Not provided'}</td><td>{customer.customerProfile?.dateOfBirth ? new Date(customer.customerProfile.dateOfBirth).toLocaleDateString('en-IN') : 'Not provided'}</td><td>{[customer.customerProfile?.address?.line1, customer.customerProfile?.address?.city, customer.customerProfile?.address?.state, customer.customerProfile?.address?.postalCode].filter(Boolean).join(', ') || 'Not provided'}</td><td>{customer.customerProfile?.aadhaarLastFour ? `•••• ${customer.customerProfile.aadhaarLastFour}` : 'Not provided'}</td><td><span className={`admin-status status-${customer.kyc?.status || 'not_started'}`}>{(customer.kyc?.status || 'not_started').replaceAll('_', ' ')}</span></td><td>{new Date(customer.createdAt).toLocaleDateString('en-IN')}</td></tr>)}</tbody></table></div>}</section>}
      {tab === 'delivery' && <section className="admin-section"><div className="admin-section-heading"><div><p className="eyebrow">DELIVERY STAFF</p><h2>Create a delivery account</h2><p className="muted">Delivery staff can see only bookings dispatched to their account.</p></div></div><form className="admin-account-form" onSubmit={createDeliveryAccount}><label>Full name<input value={deliveryForm.firstName} onChange={(event) => setDeliveryForm({ ...deliveryForm, firstName: event.target.value })} autoComplete="name" required /></label><label>Email address<input type="email" value={deliveryForm.email} onChange={(event) => setDeliveryForm({ ...deliveryForm, email: event.target.value })} autoComplete="email" required /></label><label>Mobile number<input type="tel" value={deliveryForm.mobile} onChange={(event) => setDeliveryForm({ ...deliveryForm, mobile: event.target.value })} autoComplete="tel" required /></label><label>Initial password<input type="password" minLength={8} value={deliveryForm.password} onChange={(event) => setDeliveryForm({ ...deliveryForm, password: event.target.value })} autoComplete="new-password" required /><small>At least 8 characters.</small></label><button className="primary-button" type="submit" disabled={saving}><FiUserPlus /> Create delivery account</button></form><p className="inventory-help">Delivery staff sign in at <strong>/delivery/login</strong>. Assign them to a booking from the Bookings tab.</p><div className="admin-section-heading admin-account-list-heading"><div><p className="eyebrow">DELIVERY STAFF DIRECTORY</p><h2>Delivery accounts <small>({adminAccounts.filter((account) => account.role === 'delivery').length})</small></h2></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Mobile</th><th>Joined</th></tr></thead><tbody>{adminAccounts.filter((account) => account.role === 'delivery').map((account) => <tr key={account.id}><td>{account.firstName}</td><td>{account.email}</td><td>{account.mobile}</td><td>{new Date(account.createdAt).toLocaleDateString('en-IN')}</td></tr>)}</tbody></table></div></section>}
      {tab === 'accounts' && <section className="admin-section"><div className="admin-section-heading"><div><p className="eyebrow">ADMINISTRATOR ACCESS</p><h2>Create an admin account</h2><p className="muted">Only trusted staff should receive admin access. Every account uses a separate password and passkey enrollment.</p></div></div><form className="admin-account-form" onSubmit={createAdmin}><label>Full name<input value={adminForm.firstName} onChange={(event) => setAdminForm({ ...adminForm, firstName: event.target.value })} autoComplete="name" required /></label><label>Email address<input type="email" value={adminForm.email} onChange={(event) => setAdminForm({ ...adminForm, email: event.target.value })} autoComplete="email" required /></label><label>Mobile number<input type="tel" value={adminForm.mobile} onChange={(event) => setAdminForm({ ...adminForm, mobile: event.target.value })} autoComplete="tel" required /></label><label>Initial password<span className="input-wrap admin-password-input"><input type={showAdminPassword ? 'text' : 'password'} minLength={8} value={adminForm.password} onChange={(event) => setAdminForm({ ...adminForm, password: event.target.value })} autoComplete="new-password" required /><button className="password-reveal-button" type="button" onClick={() => setShowAdminPassword((shown) => !shown)} aria-label={showAdminPassword ? 'Hide password' : 'Show password'} title={showAdminPassword ? 'Hide password' : 'Show password'}>{showAdminPassword ? <FiEyeOff /> : <FiEye />}<span>{showAdminPassword ? 'Hide' : 'Show'}</span></button></span><small>Use at least 8 characters. Share the password privately.</small></label><button className="primary-button" type="submit" disabled={saving}><FiUserPlus /> Create admin account</button></form><p className="inventory-help">The new admin can sign in at <strong>/admin/login</strong>, then enroll a passkey on their own account. Windows Hello can use the same device, but each account must enroll separately.</p><div className="admin-section-heading admin-account-list-heading"><div><p className="eyebrow">CURRENT ADMINS</p><h2>Admin accounts <small>({adminAccounts.filter((account) => account.role === 'admin').length})</small></h2></div></div>{adminAccounts.filter((account) => account.role === 'admin').length === 0 ? <p className="admin-passkey-empty">No admin accounts found.</p> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Mobile</th><th>Device passkey</th><th>Created</th></tr></thead><tbody>{adminAccounts.filter((account) => account.role === 'admin').map((admin) => <tr key={admin.id}><td>{admin.firstName}</td><td>{admin.email}</td><td>{admin.mobile}</td><td>{admin.hasPasskey ? 'Enrolled' : 'Not enrolled'}</td><td>{new Date(admin.createdAt).toLocaleDateString('en-IN')}</td></tr>)}</tbody></table></div>}</section>}
      {tab === 'resets' && <section className="admin-section"><div className="admin-section-heading"><div><p className="eyebrow">DELIVERY ACCOUNT SUPPORT</p><h2>Delivery partner password resets</h2><p className="muted">Reset codes requested by delivery partners appear here for five minutes. Share the code with the matching partner so they can finish resetting their password.</p></div><button className="secondary-button" type="button" onClick={loadData} disabled={loading}><FiRefreshCw /> Refresh codes</button></div>{deliveryPasswordResets.length === 0 ? <div className="empty-bookings"><FiShield /><strong>No pending reset requests</strong><span>New delivery partner requests will appear here until their code expires.</span></div> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Delivery partner</th><th>Email</th><th>Mobile</th><th>Reset code</th><th>Expires</th></tr></thead><tbody>{deliveryPasswordResets.map((request) => <tr key={request.id}><td>{request.firstName}</td><td>{request.email}</td><td>{request.mobile}</td><td><strong className="delivery-reset-code">{request.code}</strong></td><td>{new Date(request.expiresAt).toLocaleTimeString('en-IN')}</td></tr>)}</tbody></table></div>}</section>}      {tab === 'inventory' && <section className="admin-section inventory-section"><div className="admin-section-heading"><div><p className="eyebrow">STOCK CONTROL</p><h2>Cylinder inventory</h2><p className="muted">Set the physical stock available for customer bookings.</p></div></div><article className="inventory-item-card"><div className="inventory-item-icon"><FiBox /></div><div className="inventory-item-copy"><h3>{activeInventory?.name || 'Domestic LPG cylinder, 14.2 kg'}</h3><span>Available: <strong>{activeInventory?.available ?? 0} cylinders</strong></span></div><span className={(activeInventory?.available ?? 0) <= (activeInventory?.lowStockThreshold ?? 5) ? 'admin-status status-cancelled' : 'admin-status status-delivered'}>{(activeInventory?.available ?? 0) <= (activeInventory?.lowStockThreshold ?? 5) ? 'Low stock' : 'In stock'}</span></article><form className="inventory-form" onSubmit={saveStock}><label>Available cylinders<input type="number" min="0" step="1" value={stockForm.available} onChange={(event) => setStockForm({ ...stockForm, available: event.target.value === '' ? '' : Number(event.target.value) })} required /></label><label>Low-stock alert threshold<input type="number" min="0" step="1" value={stockForm.lowStockThreshold} onChange={(event) => setStockForm({ ...stockForm, lowStockThreshold: event.target.value === '' ? '' : Number(event.target.value) })} required /></label><button className="primary-button" type="submit" disabled={saving}>Save stock</button></form><p className="inventory-help">New bookings reduce this count by one. Cancelling an eligible booking returns one cylinder to stock.</p></section>}
    </>}
  </main>;
};

export default AdminPanel;
