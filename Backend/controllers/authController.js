import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import OTP from '../models/OTP.js';
import { recordAndSend } from '../services/notificationService.js';
import { isValidAadhaar } from '../utils/aadhaar.js';
import { encryptDeliveryOtp } from '../utils/deliveryOtp.js';

const ACCESS_EXPIRES = process.env.JWT_ACCESS_EXPIRES || '15m';
const REFRESH_DAYS = Number(process.env.JWT_REFRESH_DAYS || 30);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const normalizeEmail = email => String(email || '').trim().toLowerCase();
const normalizeMobile = mobile => String(mobile || '').trim();
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const publicKyc = kyc => ({
  status: kyc?.status || 'not_started',
  documentType: kyc?.documentType || null,
  documentLastFour: kyc?.documentLastFour || null,
  submittedAt: kyc?.submittedAt || null,
  rejectionReason: kyc?.status === 'rejected' ? kyc.rejectionReason : null
});
const publicUser = user => ({ id: user._id, firstName: user.firstName, email: user.email, mobile: user.mobile, role: user.role, isEmailVerified: user.isEmailVerified, isMobileVerified: user.isMobileVerified, profileComplete: Boolean(user.customerProfile?.completedAt), customerProfile: user.customerProfile?.completedAt ? { fatherName: user.customerProfile.fatherName, gender: user.customerProfile.gender, dateOfBirth: user.customerProfile.dateOfBirth, address: user.customerProfile.address, aadhaarLastFour: user.customerProfile.aadhaarLastFour } : null, kyc: publicKyc(user.kyc) });

function issueTokens(user) {
  const accessToken = jwt.sign({ id: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: ACCESS_EXPIRES });
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  user.refreshTokens = (user.refreshTokens || []).filter(item => item.expiresAt > new Date());
  user.refreshTokens.push({ tokenHash: hash(refreshToken), expiresAt: new Date(Date.now() + REFRESH_DAYS * 86400000) });
  return { accessToken, refreshToken };
}

async function sendOtp(identifier, type, purpose, user) {
  const otp = crypto.randomInt(100000, 1000000).toString();
  await OTP.deleteMany({ identifier, type, purpose });
  await OTP.create({ identifier, type, purpose, otpHash: hash(otp), expiry: new Date(Date.now() + 5 * 60 * 1000) });
  const message = purpose === 'password-reset' ? `Your LPG Gas password reset code is ${otp}. It expires in 5 minutes.` : `Your LPG Gas verification code is ${otp}. It expires in 5 minutes.`;
  await recordAndSend({ user: user?._id, recipient: identifier, channel: type === 'mobile' ? 'sms' : 'email', subject: 'Your LPG Gas verification code', message });
  return otp;
}

const register = async (req, res, next) => {
  try {
    const { firstName, password } = req.body;
    const email = normalizeEmail(req.body.email), mobile = normalizeMobile(req.body.mobile);
    if (!firstName || !email || !mobile || !password || password.length < 8) return res.status(400).json({ success: false, message: 'firstName, valid email, mobile, and an 8+ character password are required' });
    if (await User.exists({ $or: [{ email }, { mobile }] })) return res.status(409).json({ success: false, message: 'A user with this email or mobile already exists' });
    const user = await User.create({ firstName: firstName.trim(), email, mobile, password: await bcrypt.hash(password, 12), isEmailVerified: true });
    const tokens = issueTokens(user); await user.save();
    res.status(201).json({ success: true, message: 'Registration successful.', ...tokens, user: publicUser(user) });
  } catch (error) { next(error); }
};

const adminSetupStatus = async (req, res, next) => {
  try {
    const setupKeyConfigured = Boolean(process.env.ADMIN_SETUP_KEY);
    const adminExists = await User.exists({ role: 'admin' });
    res.json({ success: true, available: setupKeyConfigured && !adminExists });
  } catch (error) { next(error); }
};

const setupFirstAdmin = async (req, res, next) => {
  try {
    const setupKey = String(req.body.setupKey || '');
    const configuredKey = process.env.ADMIN_SETUP_KEY || '';
    const supplied = Buffer.from(setupKey);
    const expected = Buffer.from(configuredKey);
    if (!configuredKey || supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
      return res.status(403).json({ success: false, message: 'Invalid admin setup key.' });
    }
    if (await User.exists({ role: 'admin' })) return res.status(409).json({ success: false, message: 'An administrator account already exists. Sign in instead.' });

    const firstName = String(req.body.firstName || '').trim();
    const email = normalizeEmail(req.body.email);
    const mobile = normalizeMobile(req.body.mobile);
    const password = String(req.body.password || '');
    if (!firstName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+?[0-9\s()-]{10,16}$/.test(mobile) || password.length < 8) {
      return res.status(400).json({ success: false, message: 'Enter your name, valid email, mobile number, and a password with at least 8 characters.' });
    }
    if (await User.exists({ $or: [{ email }, { mobile }] })) return res.status(409).json({ success: false, message: 'A user with this email or mobile already exists.' });

    const user = await User.create({ firstName, email, mobile, password: await bcrypt.hash(password, 12), role: 'admin', isEmailVerified: true });
    const tokens = issueTokens(user);
    await user.save();
    res.status(201).json({ success: true, message: 'Administrator account created.', ...tokens, user: publicUser(user) });
  } catch (error) { next(error); }
};

const login = async (req, res, next) => {
  try {
    const identifier = String(req.body.identifier || req.body.email || '').trim();
    const emailIdentifier = normalizeEmail(identifier);
    const user = await User.findOne({ $or: [{ email: new RegExp(`^${escapeRegex(emailIdentifier)}$`, 'i') }, { mobile: normalizeMobile(identifier) }] });
    if (!user || !(await bcrypt.compare(req.body.password || '', user.password))) return res.status(401).json({ success: false, message: 'Invalid credentials' });
    const tokens = issueTokens(user); await user.save();
    res.json({ success: true, ...tokens, user: publicUser(user) });
  } catch (error) { next(error); }
};

const logout = async (req, res, next) => { try { const token = req.body.refreshToken; if (token) { req.dbUser.refreshTokens = req.dbUser.refreshTokens.filter(item => item.tokenHash !== hash(token)); await req.dbUser.save(); } res.json({ success: true, message: 'Logged out' }); } catch (error) { next(error); } };
const refresh = async (req, res, next) => { try { const token = req.body.refreshToken; if (!token) return res.status(400).json({ success: false, message: 'refreshToken is required' }); const tokenHash = hash(token); const user = await User.findOne({ 'refreshTokens.tokenHash': tokenHash }); const matching = user?.refreshTokens.find(item => item.tokenHash === tokenHash && item.expiresAt > new Date()); if (!matching) return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' }); user.refreshTokens = user.refreshTokens.filter(item => item.tokenHash !== tokenHash); const tokens = issueTokens(user); await user.save(); res.json({ success: true, ...tokens }); } catch (error) { next(error); } };

const sendOtpHandler = async (req, res, next) => { try { const type = req.body.type || (req.body.email ? 'email' : 'mobile'); const identifier = type === 'email' ? normalizeEmail(req.body.email || req.body.identifier) : normalizeMobile(req.body.mobile || req.body.identifier); if (!identifier || !['email', 'mobile'].includes(type)) return res.status(400).json({ success: false, message: 'Provide an email or mobile and valid type' }); const user = await User.findOne(type === 'email' ? { email: identifier } : { mobile: identifier }); const otp = await sendOtp(identifier, type, 'verification', user); res.json({ success: true, message: 'OTP sent', ...(process.env.NODE_ENV !== 'production' && process.env.EXPOSE_DEV_OTP === 'true' ? { developmentOtp: otp } : {}) }); } catch (error) { next(error); } };
const verifyOtp = async (req, res, next) => { try { const type = req.body.type || (req.body.email ? 'email' : 'mobile'); const identifier = type === 'email' ? normalizeEmail(req.body.email || req.body.identifier) : normalizeMobile(req.body.mobile || req.body.identifier); const record = await OTP.findOne({ identifier, type, purpose: 'verification' }); if (!record || record.attempts >= 5 || record.expiry <= new Date() || record.otpHash !== hash(String(req.body.otp || ''))) { if (record) { record.attempts += 1; await record.save(); } return res.status(400).json({ success: false, message: 'Invalid or expired OTP' }); } const user = await User.findOne(type === 'email' ? { email: identifier } : { mobile: identifier }); if (user) { user[type === 'email' ? 'isEmailVerified' : 'isMobileVerified'] = true; await user.save(); } await record.deleteOne(); res.json({ success: true, message: 'OTP verified' }); } catch (error) { next(error); } };
const forgotPassword = async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const user = await User.findOne({ email });
    if (user?.role === 'delivery') {
      const otp = crypto.randomInt(100000, 1000000).toString();
      await OTP.deleteMany({ identifier: email, type: 'email', purpose: 'password-reset' });
      await OTP.create({ identifier: email, type: 'email', purpose: 'password-reset', otpHash: hash(otp), otpEncrypted: encryptDeliveryOtp(otp), expiry: new Date(Date.now() + 5 * 60 * 1000) });
    } else if (user) {
      await sendOtp(email, 'email', 'password-reset', user);
    }
    res.json({ success: true, message: 'If the account exists, password recovery has been started.' });
  } catch (error) { next(error); }
};
const resetPassword = async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const record = await OTP.findOne({ identifier: email, type: 'email', purpose: 'password-reset' });
    if (record && record.attempts >= 5) return res.status(429).json({ success: false, message: 'Too many incorrect codes. Request a new reset code.' });
    const suppliedHash = hash(String(req.body.otp || ''));
    if (!record || record.expiry <= new Date() || record.otpHash !== suppliedHash) {
      if (record && record.expiry > new Date()) { record.attempts += 1; await record.save(); }
      return res.status(400).json({ success: false, message: 'Invalid or expired reset code' });
    }
    if (!req.body.password || req.body.password.length < 8) return res.status(400).json({ success: false, message: 'Password must have at least 8 characters' });
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ success: false, message: 'Invalid reset request' });
    user.password = await bcrypt.hash(req.body.password, 12);
    user.refreshTokens = [];
    await user.save();
    await record.deleteOne();
    res.json({ success: true, message: 'Password reset successful' });
  } catch (error) { next(error); }
};
const me = (req, res) => res.json({ success: true, user: publicUser(req.dbUser) });
const updateMe = async (req, res, next) => {
  try {
    const firstName = String(req.body.firstName || '').trim();
    const email = normalizeEmail(req.body.email);
    const mobile = normalizeMobile(req.body.mobile);
    if (!firstName || !email || !mobile) return res.status(400).json({ success: false, message: 'Name, email, and mobile number are required' });
    const duplicate = await User.exists({ _id: { $ne: req.dbUser._id }, $or: [{ email }, { mobile }] });
    if (duplicate) return res.status(409).json({ success: false, message: 'That email or mobile number is already in use' });
    req.dbUser.firstName = firstName;
    req.dbUser.email = email;
    req.dbUser.mobile = mobile;
    await req.dbUser.save();
    res.json({ success: true, message: 'Account details updated', user: publicUser(req.dbUser) });
  } catch (error) { next(error); }
};

const completeCustomerProfile = async (req, res, next) => {
  try {
    if (req.dbUser.role !== 'customer') return res.status(403).json({ success: false, message: 'Only customer accounts can submit customer profile details.' });
    const firstName = String(req.body.firstName || '').trim();
    const fatherName = String(req.body.fatherName || '').trim();
    const mobile = normalizeMobile(req.body.mobile);
    const gender = String(req.body.gender || '');
    const dateOfBirth = new Date(req.body.dateOfBirth);
    const aadhaar = String(req.body.aadhaar || '').replace(/\D/g, '');
    const address = req.body.address || {};
    const profileAddress = {
      line1: String(address.line1 || '').trim(),
      city: String(address.city || '').trim(),
      state: String(address.state || '').trim(),
      postalCode: String(address.postalCode || '').trim()
    };
    if (!firstName || !fatherName || !/^\+?[0-9\s()-]{10,16}$/.test(mobile) || !['female', 'male', 'other', 'prefer_not_to_say'].includes(gender)) {
      return res.status(400).json({ success: false, message: 'Complete your name, father’s name, mobile number, and gender.' });
    }
    if (Number.isNaN(dateOfBirth.getTime()) || dateOfBirth >= new Date() || !isValidAadhaar(aadhaar)) {
      return res.status(400).json({ success: false, message: 'Enter a valid date of birth and a valid 12-digit Aadhaar checksum.' });
    }
    if (!profileAddress.line1 || !profileAddress.city || !profileAddress.state || !/^\d{6}$/.test(profileAddress.postalCode)) {
      return res.status(400).json({ success: false, message: 'Enter a complete address and 6-digit PIN code.' });
    }
    const duplicateMobile = await User.exists({ _id: { $ne: req.dbUser._id }, mobile });
    if (duplicateMobile) return res.status(409).json({ success: false, message: 'That mobile number is already connected to another account.' });
    req.dbUser.firstName = firstName;
    req.dbUser.mobile = mobile;
    req.dbUser.customerProfile = {
      fatherName,
      gender,
      dateOfBirth,
      address: profileAddress,
      aadhaarHash: crypto.createHmac('sha256', process.env.JWT_SECRET || '').update(aadhaar).digest('hex'),
      aadhaarLastFour: aadhaar.slice(-4),
      completedAt: new Date()
    };
    await req.dbUser.save();
    res.json({ success: true, user: publicUser(req.dbUser) });
  } catch (error) { next(error); }
};

const submitKyc = async (req, res, next) => {
  try {
    const documentType = String(req.body.documentType || '').trim();
    const documentNumber = String(req.body.documentNumber || '').trim().toUpperCase().replace(/\s/g, '');
    const dateOfBirth = new Date(req.body.dateOfBirth);
    const address = req.body.address || {};
    const line1 = String(address.line1 || '').trim();
    const city = String(address.city || '').trim();
    const state = String(address.state || '').trim();
    const postalCode = String(address.postalCode || '').trim();
    const supportedDocuments = ['aadhaar', 'pan', 'voter_id', 'driving_licence'];

    const validDocumentNumber = documentType === 'aadhaar'
      ? isValidAadhaar(documentNumber)
      : /^[A-Z0-9-]{6,20}$/.test(documentNumber);
    if (!supportedDocuments.includes(documentType) || !validDocumentNumber) {
      const message = documentType === 'aadhaar'
        ? 'Enter a valid 12-digit Aadhaar number.'
        : 'Provide a valid identity document type and number';
      return res.status(400).json({ success: false, message });
    }
    if (Number.isNaN(dateOfBirth.getTime()) || dateOfBirth >= new Date() || !line1 || !city || !state || !/^\d{6}$/.test(postalCode)) {
      return res.status(400).json({ success: false, message: 'Provide a valid date of birth and complete Indian address' });
    }

    req.dbUser.kyc = {
      status: 'pending',
      documentType,
      documentNumberHash: hash(documentNumber),
      documentLastFour: documentNumber.slice(-4),
      dateOfBirth,
      address: { line1, city, state, postalCode },
      submittedAt: new Date(),
      reviewedAt: undefined,
      rejectionReason: undefined
    };
    await req.dbUser.save();
    res.json({ success: true, message: 'KYC details submitted for review.', kyc: publicKyc(req.dbUser.kyc), user: publicUser(req.dbUser) });
  } catch (error) { next(error); }
};

export { register, login, logout, refresh, issueTokens, publicUser, adminSetupStatus, setupFirstAdmin, sendOtpHandler as sendOtp, verifyOtp, sendOtpHandler as resendOtp, forgotPassword, resetPassword, me, updateMe, completeCustomerProfile, submitKyc };
