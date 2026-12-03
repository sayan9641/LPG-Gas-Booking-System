import express from 'express';
import * as auth from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import User from '../models/User.js';

const router = express.Router();
const withUser = async (req, res, next) => { try { req.dbUser = await User.findById(req.user.id); if (!req.dbUser) return res.status(401).json({ success: false, message: 'User no longer exists' }); next(); } catch (error) { next(error); } };

router.post('/register', auth.register);
router.get('/admin-setup-status', auth.adminSetupStatus);
router.post('/setup-admin', auth.setupFirstAdmin);
router.post('/login', auth.login);
router.post('/logout', authenticate, withUser, auth.logout);
router.post('/refresh-token', auth.refresh);
router.post('/send-otp', auth.sendOtp);
router.post('/verify-otp', auth.verifyOtp);
router.post('/resend-otp', auth.resendOtp);
router.post('/forgot-password', auth.forgotPassword);
router.post('/reset-password', auth.resetPassword);
router.get('/me', authenticate, withUser, auth.me);
router.put('/me', authenticate, withUser, auth.updateMe);
router.post('/complete-profile', authenticate, withUser, auth.completeCustomerProfile);
router.post('/kyc', authenticate, withUser, auth.submitKyc);
router.post('/send-mobile-otp', (req, res, next) => { req.body.type = 'mobile'; auth.sendOtp(req, res, next); });
router.post('/send-email-otp', (req, res, next) => { req.body.type = 'email'; auth.sendOtp(req, res, next); });
router.post('/signup', auth.register);

export default router;
