import { BrowserRouter as Router, Routes, Route } from 'react-router';
import Signup from './Pages/Signup';
import Login from './Pages/Login';
import ForgotPassword from './Pages/ForgotPassword';
import Dashboard from './Pages/Dashboard';
import AdminBookings from './Pages/AdminBookings';
import AdminPanel from './Pages/AdminPanel';
import CustomerProfileSetup from './Pages/CustomerProfileSetup';
import DeliveryDashboard from './Pages/DeliveryDashboard';
import AdminSetup from './Pages/AdminSetup';
import './App.css';

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Signup />} />
        <Route path="/login" element={<Login />} />
        <Route path="/admin/login" element={<Login adminMode />} />
        <Route path="/admin/setup" element={<AdminSetup />} />
        <Route path="/delivery/login" element={<Login deliveryMode />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/delivery" element={<DeliveryDashboard />} />
        <Route path="/complete-profile" element={<CustomerProfileSetup />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/admin/bookings" element={<AdminBookings />} />
        <Route path="/admin" element={<AdminPanel />} />
      </Routes>
    </Router>
  );
}

export default App;
