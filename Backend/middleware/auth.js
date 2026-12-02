import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const authenticate = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ success: false, message: 'Authentication required' });
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (_) {
    return res.status(401).json({ success: false, message: 'Invalid or expired access token' });
  }

  try {
    const user = await User.findById(payload.id).select('role');
    if (!user) return res.status(401).json({ success: false, message: 'User account no longer exists' });
    // The database is authoritative so role changes take effect without a stale JWT role.
    req.user = { ...payload, role: user.role };
    next();
  } catch (error) {
    next(error);
  }
};

const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ success: false, message: 'Insufficient permissions' });
  next();
};

export { authenticate, authorize };
