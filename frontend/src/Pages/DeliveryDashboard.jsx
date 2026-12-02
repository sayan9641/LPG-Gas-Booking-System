import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { FiCamera, FiCheckCircle, FiLogOut, FiMapPin, FiPackage, FiRefreshCw, FiTruck } from 'react-icons/fi';
import api, { clearSession, getSessionValue } from '../services/api';

const DeliveryDashboard = () => {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [codes, setCodes] = useState({});
  const [photos, setPhotos] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [cameraBookingId, setCameraBookingId] = useState('');
  const [notice, setNotice] = useState('');
  const videoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const token = getSessionValue('accessToken');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/bookings');
      setBookings(data.bookings);
    } catch (requestError) {
      if (requestError.response?.status === 401 || requestError.response?.status === 403) {
        clearSession();
        navigate('/delivery/login', { replace: true });
        return;
      }
      setError(requestError.response?.data?.message || 'Could not load assigned deliveries.');
    } finally { setLoading(false); }
  }, [navigate]);

  useEffect(() => {
    if (!token) return;
    api.get('/auth/me').then(({ data }) => {
      if (data.user.role !== 'delivery') {
        navigate(data.user.role === 'admin' ? '/admin' : '/complete-profile', { replace: true });
        return;
      }
      loadBookings();
    }).catch(() => {
      clearSession();
      navigate('/delivery/login', { replace: true });
    });
  }, [loadBookings, navigate, token]);

  useEffect(() => {
    if (cameraBookingId && videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraBookingId]);

  useEffect(() => () => cameraStreamRef.current?.getTracks().forEach((track) => track.stop()), []);

  if (!token) return <Navigate to="/delivery/login" replace />;

  const signOut = async () => {
    try { await api.post('/auth/logout', { refreshToken: getSessionValue('refreshToken') }); }
    finally { clearSession(); navigate('/delivery/login'); }
  };

  const stopCamera = () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraBookingId('');
  };

  const openCamera = async (bookingId) => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is unavailable. Open this page over HTTPS or localhost, or choose a photo file instead.');
      return;
    }
    stopCamera();
    try {
      cameraStreamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      setCameraBookingId(bookingId);
    } catch (cameraRequestError) {
      setCameraError(cameraRequestError.name === 'NotAllowedError'
        ? 'Camera permission was denied. Allow camera access in your browser settings, or choose a photo file instead.'
        : 'Could not open the camera. Choose a photo file instead.');
    }
  };

  const capturePhoto = (bookingId) => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video?.videoHeight) {
      setCameraError('The camera is not ready yet. Wait a moment and try again.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      setCameraError('Could not capture the photo. Please try again.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setCameraError('Could not capture the photo. Please try again.');
        return;
      }
      setPhotos((current) => ({ ...current, [bookingId]: new File([blob], `delivery-${bookingId}.jpg`, { type: 'image/jpeg' }) }));
      setCameraError('');
      setNotice('Delivery photo captured.');
      stopCamera();
    }, 'image/jpeg', 0.9);
  };

  const completeDelivery = async (event, booking) => {
    event.preventDefault();
    const photo = photos[booking._id];
    if (!photo) {
      setError(`Add a delivery photo for ${booking.reference}.`);
      return;
    }
    setSaving(booking._id);
    setError('');
    try {
      const payload = new FormData();
      payload.append('otp', codes[booking._id] || '');
      payload.append('photo', photo);
      const { data } = await api.post(`/bookings/${booking._id}/deliver`, payload, { headers: { 'Content-Type': 'multipart/form-data' } });
      setBookings((current) => current.map((item) => item._id === booking._id ? data.booking : item));
      setNotice(`Delivery ${booking.reference} completed.`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not complete this delivery.');
    } finally { setSaving(''); }
  };

  const activeBookings = bookings.filter((booking) => booking.status === 'out_for_delivery');
  const completedBookings = bookings.filter((booking) => booking.status === 'delivered');

  return <main className="delivery-dashboard">
    <header className="delivery-dashboard-header">
      <div><p className="eyebrow">GASEASE DELIVERY TEAM</p><h1>My deliveries</h1><p className="muted">Confirm delivery with the customer’s code and a photo.</p></div>
      <div><button className="secondary-button" onClick={loadBookings} disabled={loading}><FiRefreshCw /> Refresh</button><button className="secondary-button" onClick={signOut}><FiLogOut /> Sign out</button></div>
    </header>
    {error && <p className="form-alert" role="alert">{error}</p>}
    {cameraError && <p className="form-alert" role="alert">{cameraError}</p>}
    {notice && <p className="admin-notice" role="status">{notice}</p>}
    {loading ? <p className="muted">Loading deliveries…</p> : activeBookings.length === 0 ? <div className="empty-bookings"><FiTruck /><strong>No assigned deliveries</strong><span>New dispatches from the administrator will appear here.</span></div> : <section className="delivery-agent-list">
      {activeBookings.map((booking) => <article className="delivery-agent-card" key={booking._id}>
        <div className="delivery-agent-card-heading"><div><p className="eyebrow">{booking.reference}</p><h2>{booking.user?.firstName || 'Customer'}</h2><span>{booking.user?.mobile || booking.registeredMobile}</span></div><span className="admin-status status-out_for_delivery">Out for delivery</span></div>
        <div className="delivery-agent-address"><FiMapPin /><span>{booking.address.line1}, {booking.address.city}, {booking.address.state} {booking.address.postalCode}</span></div>
        <form className="delivery-complete-form" onSubmit={(event) => completeDelivery(event, booking)}>
          <label>Customer delivery code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codes[booking._id] || ''} onChange={(event) => setCodes({ ...codes, [booking._id]: event.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder="6-digit code" required /></label>
          <div className="delivery-photo-picker"><FiCamera /><div className="delivery-photo-controls">
            <label>Delivery photo<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(event) => { setPhotos((current) => ({ ...current, [booking._id]: event.target.files?.[0] || null })); setCameraError(''); }} /></label>
            <button className="camera-open-button" type="button" onClick={() => openCamera(booking._id)}><FiCamera /> Open camera</button>
            <small>{photos[booking._id]?.name || 'JPG, PNG, WebP · up to 5 MB'}</small>
          </div></div>
          <button className="primary-button" type="submit" disabled={saving === booking._id}><FiCheckCircle />{saving === booking._id ? 'Confirming…' : 'Verify code and mark delivered'}</button>
        </form>
        {cameraBookingId === booking._id && <div className="delivery-camera-panel"><video ref={videoRef} autoPlay playsInline muted aria-label="Live delivery camera preview" /><div><button className="primary-button" type="button" onClick={() => capturePhoto(booking._id)}>Capture photo</button><button className="secondary-button" type="button" onClick={stopCamera}>Close camera</button></div></div>}
      </article>)}
    </section>}
    {completedBookings.length > 0 && <section className="delivery-completed"><div className="section-heading"><div><p className="eyebrow">COMPLETED</p><h2>Recently delivered</h2></div></div>{completedBookings.slice(0, 10).map((booking) => <article key={booking._id}><FiPackage /><span><strong>{booking.reference}</strong><small>{booking.user?.firstName || 'Customer'} · {booking.deliveredAt ? new Date(booking.deliveredAt).toLocaleString('en-IN') : 'Delivered'}</small></span><span className="admin-status status-delivered">Delivered</span></article>)}</section>}
  </main>;
};

export default DeliveryDashboard;
