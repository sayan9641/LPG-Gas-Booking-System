import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import Booking from '../models/Booking.js';
import Inventory from '../models/Inventory.js';
import User from '../models/User.js';
import OTP from '../models/OTP.js';
import { decryptDeliveryOtp } from '../utils/deliveryOtp.js';

const getOverview = async (req, res, next) => {
  try {
    const [customers, bookings, pendingKyc, inventory] = await Promise.all([
      User.countDocuments({ role: 'customer' }),
      Booking.countDocuments(),
      User.countDocuments({ 'kyc.status': 'pending' }),
      Inventory.find().select('product name available lowStockThreshold updatedAt').lean()
    ]);
    res.json({
      success: true,
      summary: {
        customers,
        bookings,
        pendingKyc,
        totalCylindersInStock: inventory.reduce((sum, item) => sum + item.available, 0)
      },
      inventory
    });
  } catch (error) { next(error); }
};

const listCustomers = async (req, res, next) => {
  try {
    const customers = await User.find({ role: 'customer' })
      .select('firstName email mobile customerProfile.fatherName customerProfile.gender customerProfile.dateOfBirth customerProfile.address customerProfile.aadhaarLastFour customerProfile.completedAt kyc.status kyc.documentType kyc.documentLastFour kyc.submittedAt createdAt')
      .sort({ createdAt: -1 }).lean();
    res.json({ success: true, customers });
  } catch (error) { next(error); }
};

const listAdminAccounts = async (req, res, next) => {
  try {
    const admins = await User.find({ role: { $in: ['admin', 'delivery'] } })
      .select('firstName email mobile role passkeys createdAt')
      .sort({ createdAt: -1 }).lean();
    res.json({ success: true, admins: admins.map(({ _id, firstName, email, mobile, role, passkeys, createdAt }) => ({
      id: _id, firstName, email, mobile, role, hasPasskey: (passkeys?.length || 0) > 0, createdAt
    })) });
  } catch (error) { next(error); }
};

const listDeliveryPasswordResets = async (req, res, next) => {
  try {
    const requests = await OTP.find({
      type: 'email',
      purpose: 'password-reset',
      otpEncrypted: { $exists: true },
      expiry: { $gt: new Date() }
    }).sort({ createdAt: -1 }).lean();
    const emails = requests.map(({ identifier }) => identifier);
    const deliveryAccounts = await User.find({ role: 'delivery', email: { $in: emails } }).select('firstName email mobile').lean();
    const accountsByEmail = new Map(deliveryAccounts.map((account) => [account.email, account]));
    const resets = requests.flatMap((request) => {
      const account = accountsByEmail.get(request.identifier);
      if (!account) return [];
      try {
        return [{ id: request._id, firstName: account.firstName, email: account.email, mobile: account.mobile, code: decryptDeliveryOtp(request.otpEncrypted), expiresAt: request.expiry, requestedAt: request.createdAt }];
      } catch {
        return [];
      }
    });
    res.json({ success: true, requests: resets });
  } catch (error) { next(error); }
};

const createAdminAccount = async (req, res, next) => {
  try {
    const firstName = String(req.body.firstName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const mobile = String(req.body.mobile || '').trim();
    const password = String(req.body.password || '');
    const role = String(req.body.role || 'admin');
    if (!['admin', 'delivery'].includes(role)) return res.status(400).json({ success: false, message: 'Choose an admin or delivery account.' });
    if (!firstName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !mobile || password.length < 8) {
      return res.status(400).json({ success: false, message: 'Provide a name, valid email, mobile number, and password with at least 8 characters.' });
    }
    if (await User.exists({ $or: [{ email }, { mobile }] })) {
      return res.status(409).json({ success: false, message: 'An account with this email or mobile already exists.' });
    }
    const admin = await User.create({
      firstName,
      email,
      mobile,
      password: await bcrypt.hash(password, 12),
      role,
      isEmailVerified: true
    });
    res.status(201).json({ success: true, admin: {
      id: admin._id, firstName: admin.firstName, email: admin.email, mobile: admin.mobile,
      role: admin.role, hasPasskey: false, createdAt: admin.createdAt
    } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: 'An account with this email or mobile already exists.' });
    next(error);
  }
};

const listKycQueue = async (req, res, next) => {
  try {
    const requests = await User.find({ 'kyc.status': 'pending' })
      .select('firstName email mobile kyc.status kyc.documentType kyc.documentLastFour kyc.dateOfBirth kyc.address kyc.submittedAt')
      .sort({ 'kyc.submittedAt': 1 }).lean();
    res.json({ success: true, requests });
  } catch (error) { next(error); }
};

const reviewKyc = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const status = String(req.body.status || '');
    const rejectionReason = String(req.body.rejectionReason || '').trim();
    if (!mongoose.isValidObjectId(userId)) return res.status(400).json({ success: false, message: 'Invalid customer account.' });
    if (!['verified', 'rejected'].includes(status)) return res.status(400).json({ success: false, message: 'Choose approve or reject.' });
    if (status === 'rejected' && !rejectionReason) return res.status(400).json({ success: false, message: 'Add a reason when rejecting a KYC request.' });
    const user = await User.findOne({ _id: userId, 'kyc.status': 'pending' });
    if (!user) return res.status(404).json({ success: false, message: 'Pending KYC request not found.' });
    user.kyc.status = status;
    user.kyc.rejectionReason = status === 'rejected' ? rejectionReason.slice(0, 300) : undefined;
    user.kyc.reviewedAt = new Date();
    user.kyc.reviewedBy = req.user.id;
    await user.save();
    res.json({ success: true, user: { id: user._id, firstName: user.firstName, email: user.email, kyc: { status: user.kyc.status, documentType: user.kyc.documentType, documentLastFour: user.kyc.documentLastFour, rejectionReason: user.kyc.rejectionReason } } });
  } catch (error) { next(error); }
};

const updateInventory = async (req, res, next) => {
  try {
    const product = req.params.product;
    const available = Number(req.body.available);
    const lowStockThreshold = Number(req.body.lowStockThreshold ?? 5);
    if (product !== 'domestic_14_2') return res.status(404).json({ success: false, message: 'Inventory item not found.' });
    if (!Number.isInteger(available) || available < 0 || !Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) {
      return res.status(400).json({ success: false, message: 'Stock and low-stock threshold must be whole numbers zero or greater.' });
    }
    const item = await Inventory.findOneAndUpdate(
      { product },
      { $set: { available, lowStockThreshold, updatedBy: req.user.id, name: 'Domestic LPG cylinder, 14.2 kg' } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.json({ success: true, inventory: item });
  } catch (error) { next(error); }
};

export { getOverview, listCustomers, listAdminAccounts, listDeliveryPasswordResets, createAdminAccount, listKycQueue, reviewKyc, updateInventory };
