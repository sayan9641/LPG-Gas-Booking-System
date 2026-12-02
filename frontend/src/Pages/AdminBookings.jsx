import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { FiArrowLeft, FiRefreshCw, FiTruck } from 'react-icons/fi';
import api from '../services/api';
import '../App.css';

const statusLabels = {
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled'
};
const nextStatuses = {
  confirmed: ['preparing', 'cancelled'],
  preparing: ['cancelled'],
  out_for_delivery: [],
  delivered: [],
  cancelled: []
};

const AdminBookings = () => {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState('');
  const [error, setError] = useState('');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/bookings');
      setBookings(data.bookings);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load bookings. Sign in with an administrator account.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { loadBookings(); }, [loadBookings]);

  const updateStatus = async (booking, status) => {
    setUpdating(booking._id);
    setError('');
    try {
      const { data } = await api.patch(`/bookings/${booking._id}/status`, { status });
      setBookings((current) => current.map((item) => item._id === booking._id ? data.booking : item));
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update this booking.');
    } finally { setUpdating(''); }
  };

  return <main className="admin-shell"><header className="admin-header"><div><Link className="admin-back" to="/admin"><FiArrowLeft /> Admin panel</Link><p className="eyebrow">GASEASE OPERATIONS</p><h1>Refill bookings</h1><p className="muted">Prepare bookings here; dispatch and final delivery confirmation are managed in the Admin panel.</p></div><button className="secondary-button" onClick={loadBookings} disabled={loading}><FiRefreshCw /> Refresh</button></header>
    {error && <p className="form-alert" role="alert">{error}</p>}
    {loading ? <p className="muted">Loading bookings…</p> : bookings.length === 0 ? <div className="empty-bookings"><FiTruck /><strong>No bookings yet</strong><span>New refill requests will appear here.</span></div> : <div className="admin-booking-list">{bookings.map((booking) => <article className="admin-booking-card" key={booking._id}><div className="admin-booking-top"><div><span className="eyebrow">{booking.reference}</span><h2>{booking.user?.firstName || 'Customer'} · {booking.consumerNumber}</h2></div><span className={`admin-status status-${booking.status}`}>{statusLabels[booking.status]}</span></div><div className="admin-booking-details"><span><strong>Distributor</strong>{booking.distributor.name} ({booking.distributor.sapCode})</span><span><strong>Registered mobile</strong>{booking.registeredMobile}</span><span><strong>Delivery address</strong>{booking.address.line1}, {booking.address.city}, {booking.address.state} {booking.address.postalCode}</span><span><strong>Payment</strong>Cash on delivery</span><span><strong>Customer</strong>{booking.user?.email || 'Account unavailable'}</span><span><strong>Requested</strong>{new Date(booking.createdAt).toLocaleString('en-IN')}</span></div><label className="admin-status-control">Update status<select value="" onChange={(event) => event.target.value && updateStatus(booking, event.target.value)} disabled={updating === booking._id || nextStatuses[booking.status].length === 0}><option value="">{nextStatuses[booking.status].length ? 'Choose next status' : 'No further updates'}</option>{nextStatuses[booking.status].map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}</select></label></article>)}</div>}
  </main>;
};

export default AdminBookings;
