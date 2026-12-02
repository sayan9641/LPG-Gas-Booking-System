import crypto from 'crypto';
import fs from 'node:fs/promises';
import Booking from '../models/Booking.js';
import Inventory from '../models/Inventory.js';
import User from '../models/User.js';
import { decryptDeliveryOtp, encryptDeliveryOtp, hashDeliveryOtp } from '../utils/deliveryOtp.js';

const activeStatuses = ['confirmed', 'preparing', 'out_for_delivery'];
const statusNotes = {
  confirmed: 'Refill request confirmed.',
  preparing: 'The distributor is preparing your refill.',
  out_for_delivery: 'Your cylinder is out for delivery.',
  delivered: 'Your cylinder was delivered.',
  cancelled: 'This refill request was cancelled.'
};
const restoreCylinder = async () => {
  const result = await Inventory.updateOne({ product: 'domestic_14_2' }, { $inc: { available: 1 } });
  if (result.matchedCount === 0) {
    try { await Inventory.create({ product: 'domestic_14_2', available: 1 }); }
    catch (error) {
      if (error.code !== 11000) throw error;
      await Inventory.updateOne({ product: 'domestic_14_2' }, { $inc: { available: 1 } });
    }
  }
};

const serializeBooking = (booking, includeDeliveryOtp = false) => {
  const result = booking.toObject ? booking.toObject() : { ...booking };
  result.hasDeliveryProof = Boolean(result.deliveryProofPath);
  delete result.deliveryProofPath;
  delete result.deliveryOtpHash;
  delete result.deliveryOtpEncrypted;
  delete result.deliveryOtpAttempts;
  if (includeDeliveryOtp && ['confirmed', 'preparing', 'out_for_delivery'].includes(result.status)) {
    result.deliveryOtp = decryptDeliveryOtp(booking.deliveryOtpEncrypted || result.deliveryOtpEncrypted);
  }
  return result;
};

const createBooking = async (req, res, next) => {
  try {
    const profileIsComplete = await User.exists({ _id: req.user.id, role: 'customer', 'customerProfile.completedAt': { $exists: true } });
    if (!profileIsComplete) return res.status(403).json({ success: false, message: 'Complete your customer profile before booking a refill.' });
    const consumerNumber = String(req.body.consumerNumber || '').trim().toUpperCase();
    const sapCode = String(req.body.distributor?.sapCode || '').trim().toUpperCase();
    const distributorName = String(req.body.distributor?.name || '').trim();
    const registeredMobile = String(req.body.registeredMobile || '').trim();
    const line1 = String(req.body.address?.line1 || '').trim();
    const city = String(req.body.address?.city || '').trim();
    const state = String(req.body.address?.state || '').trim();
    const postalCode = String(req.body.address?.postalCode || '').trim();

    if (!/^[A-Z0-9-]{5,20}$/.test(consumerNumber)) return res.status(400).json({ success: false, message: 'Enter the consumer number from your Bharatgas connection.' });
    if (!/^[A-Z0-9]{3,12}$/.test(sapCode) || !distributorName) return res.status(400).json({ success: false, message: 'Enter your distributor name and SAP code.' });
    if (!/^\+?[0-9\s()-]{10,16}$/.test(registeredMobile)) return res.status(400).json({ success: false, message: 'Enter the mobile number registered to this LPG connection.' });
    if (!line1 || !city || !state || !/^\d{6}$/.test(postalCode)) return res.status(400).json({ success: false, message: 'Enter a complete delivery address with a 6-digit PIN code.' });

    const existing = await Booking.exists({ user: req.user.id, status: { $in: activeStatuses } });
    if (existing) return res.status(409).json({ success: false, message: 'You already have a refill request in progress.' });

    const stock = await Inventory.findOneAndUpdate(
      { product: 'domestic_14_2', available: { $gte: 1 } },
      { $inc: { available: -1 } },
      { new: true }
    );
    if (!stock) return res.status(409).json({ success: false, message: 'This refill is currently out of stock. Please contact your distributor.' });

    const reference = `BG${Date.now().toString(36).toUpperCase()}${crypto.randomInt(0x1000, 0x10000).toString(16).toUpperCase()}`;
    const deliveryOtp = crypto.randomInt(100000, 1000000).toString();
    let booking;
    try {
      booking = await Booking.create({
        reference,
        user: req.user.id,
        consumerNumber,
        distributor: { sapCode, name: distributorName },
        registeredMobile,
        product: 'domestic_14_2',
        quantity: 1,
        paymentMethod: 'cash_on_delivery',
        status: 'confirmed',
        deliveryOtpHash: hashDeliveryOtp(deliveryOtp),
        deliveryOtpEncrypted: encryptDeliveryOtp(deliveryOtp),
        address: { line1, city, state, postalCode },
        events: [{ status: 'confirmed', note: statusNotes.confirmed }]
      });
    } catch (error) {
      await Inventory.updateOne({ product: 'domestic_14_2' }, { $inc: { available: 1 } });
      throw error;
    }
    res.status(201).json({ success: true, booking: serializeBooking(booking, true) });
  } catch (error) {
    next(error);
  }
};

const listBookings = async (req, res, next) => {
  try {
    const query = req.user.role === 'admin' ? {} : req.user.role === 'delivery' ? { deliveryAgent: req.user.id } : { user: req.user.id };
    const bookings = await Booking.find(query).sort({ createdAt: -1 }).populate('user', 'firstName email mobile').populate('deliveryAgent', 'firstName mobile');
    res.json({ success: true, bookings: bookings.map((booking) => serializeBooking(booking, req.user.role === 'customer' && booking.user?._id?.toString() === req.user.id)) });
  } catch (error) { next(error); }
};

const getBooking = async (req, res, next) => {
  try {
    const booking = await Booking.findById(req.params.id).populate('user', 'firstName email mobile');
    const isOwner = booking?.user?._id?.toString() === req.user.id;
    const isAssignedDelivery = booking?.deliveryAgent?.toString() === req.user.id;
    if (!booking || (req.user.role !== 'admin' && !isOwner && !(req.user.role === 'delivery' && isAssignedDelivery))) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }
    res.json({ success: true, booking: serializeBooking(booking, req.user.role === 'customer' && isOwner) });
  } catch (error) { next(error); }
};

const updateStatus = async (req, res, next) => {
  try {
    const allowed = ['preparing', 'cancelled'];
    const status = String(req.body.status || '');
    if (!allowed.includes(status)) return res.status(400).json({ success: false, message: 'Choose a valid booking status.' });
    const transitions = {
      confirmed: ['preparing', 'cancelled'],
      preparing: ['cancelled'],
      out_for_delivery: [],
      delivered: [],
      cancelled: []
    };
    const sourceStatuses = Object.entries(transitions).filter(([, targets]) => targets.includes(status)).map(([source]) => source);
    const booking = await Booking.findOneAndUpdate(
      { _id: req.params.id, status: { $in: sourceStatuses } },
      { $set: { status }, ...(status === 'cancelled' ? { $unset: { deliveryOtpHash: 1, deliveryOtpEncrypted: 1 } } : {}), $push: { events: { status, note: statusNotes[status] } } },
      { new: true, runValidators: true }
    );
    if (!booking) {
      const exists = await Booking.exists({ _id: req.params.id });
      return res.status(exists ? 409 : 404).json({ success: false, message: exists ? `This booking can no longer be changed to ${status}.` : 'Booking not found.' });
    }
    if (status === 'cancelled') await restoreCylinder();
    await booking.populate('user', 'firstName email mobile');
    res.json({ success: true, booking: serializeBooking(booking) });
  } catch (error) { next(error); }
};

const dispatchBooking = async (req, res, next) => {
  try {
    const agents = await User.find({ role: 'delivery' }).select('_id firstName').sort({ createdAt: 1 }).lean();
    if (!agents.length) return res.status(409).json({ success: false, message: 'Create a delivery staff account before dispatching bookings.' });

    const workload = await Booking.aggregate([
      { $match: { status: 'out_for_delivery', deliveryAgent: { $in: agents.map(({ _id }) => _id) } } },
      { $group: { _id: '$deliveryAgent', activeDeliveries: { $sum: 1 } } }
    ]);
    const workloadByAgent = new Map(workload.map(({ _id, activeDeliveries }) => [_id.toString(), activeDeliveries]));
    agents.sort((a, b) => (workloadByAgent.get(a._id.toString()) || 0) - (workloadByAgent.get(b._id.toString()) || 0));
    const agent = agents[0];
    const booking = await Booking.findOneAndUpdate(
      { _id: req.params.id, status: 'preparing', deliveryAgent: { $exists: false } },
      { $set: { status: 'out_for_delivery', deliveryAgent: agent._id }, $push: { events: { status: 'out_for_delivery', note: `Automatically assigned to ${agent.firstName} based on active delivery workload.` } } },
      { new: true, runValidators: true }
    ).populate('user', 'firstName email mobile').populate('deliveryAgent', 'firstName mobile');
    if (!booking) {
      const exists = await Booking.exists({ _id: req.params.id });
      return res.status(exists ? 409 : 404).json({ success: false, message: exists ? 'Only a booking being prepared can be dispatched.' : 'Booking not found.' });
    }
    res.json({ success: true, booking: serializeBooking(booking) });
  } catch (error) { next(error); }
};

const resetDeliveryCode = async (req, res, next) => {
  try {
    const deliveryOtp = crypto.randomInt(100000, 1000000).toString();
    const booking = await Booking.findOneAndUpdate(
      { _id: req.params.id, status: 'out_for_delivery' },
      { $set: { deliveryOtpHash: hashDeliveryOtp(deliveryOtp), deliveryOtpEncrypted: encryptDeliveryOtp(deliveryOtp), deliveryOtpAttempts: 0 }, $push: { events: { status: 'out_for_delivery', note: 'Delivery code reset by an administrator.' } } },
      { new: true }
    );
    if (!booking) return res.status(404).json({ success: false, message: 'Only an active dispatched booking can have its code reset.' });
    res.json({ success: true, message: 'A new delivery code is ready for the customer.' });
  } catch (error) { next(error); }
};

const completeDelivery = async (req, res, next) => {
  try {
    const booking = await Booking.findOne({ _id: req.params.id, deliveryAgent: req.user.id, status: 'out_for_delivery' });
    if (!booking) {
      if (req.file) await fs.unlink(req.file.path).catch(() => {});
      return res.status(404).json({ success: false, message: 'Assigned delivery booking not found.' });
    }
    if ((booking.deliveryOtpAttempts || 0) >= 5) {
      if (req.file) await fs.unlink(req.file.path).catch(() => {});
      return res.status(429).json({ success: false, message: 'Too many incorrect codes. Ask the administrator to review this delivery.' });
    }
    const suppliedOtp = String(req.body.otp || '').trim();
    const suppliedHash = Buffer.from(hashDeliveryOtp(suppliedOtp), 'hex');
    const expectedHash = Buffer.from(booking.deliveryOtpHash || '', 'hex');
    const otpValid = /^\d{6}$/.test(suppliedOtp) && expectedHash.length === suppliedHash.length && crypto.timingSafeEqual(suppliedHash, expectedHash);
    if (!otpValid) {
      booking.deliveryOtpAttempts = (booking.deliveryOtpAttempts || 0) + 1;
      await booking.save();
      if (req.file) await fs.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ success: false, message: 'The customer delivery code is incorrect.' });
    }
    if (!req.file) return res.status(400).json({ success: false, message: 'Take or upload a delivery photo before completing delivery.' });
    booking.status = 'delivered';
    booking.deliveryProofPath = req.file.path;
    booking.deliveryProofMimeType = req.file.mimetype;
    booking.deliveredAt = new Date();
    booking.deliveryOtpHash = undefined;
    booking.deliveryOtpEncrypted = undefined;
    booking.events.push({ status: 'delivered', note: 'Delivery completed after customer code and photo were recorded.' });
    await booking.save();
    await booking.populate('user', 'firstName email mobile');
    res.json({ success: true, booking: serializeBooking(booking) });
  } catch (error) {
    if (req.file) await fs.unlink(req.file.path).catch(() => {});
    next(error);
  }
};

const getDeliveryProof = async (req, res, next) => {
  try {
    const booking = await Booking.findById(req.params.id).select('user deliveryAgent deliveryProofPath');
    const allowed = booking && (req.user.role === 'admin' || booking.user.toString() === req.user.id || booking.deliveryAgent?.toString() === req.user.id);
    if (!allowed || !booking.deliveryProofPath) return res.status(404).json({ success: false, message: 'Delivery photo not found.' });
    res.sendFile(booking.deliveryProofPath, (error) => { if (error && !res.headersSent) next(error); });
  } catch (error) { next(error); }
};

const cancelBooking = async (req, res, next) => {
  try {
    const booking = await Booking.findOneAndUpdate(
      { _id: req.params.id, user: req.user.id, status: { $in: ['confirmed', 'preparing'] } },
      { $set: { status: 'cancelled' }, $unset: { deliveryOtpHash: 1, deliveryOtpEncrypted: 1 }, $push: { events: { status: 'cancelled', note: statusNotes.cancelled } } },
      { new: true, runValidators: true }
    );
    if (!booking) {
      const exists = await Booking.exists({ _id: req.params.id, user: req.user.id });
      return res.status(exists ? 409 : 404).json({ success: false, message: exists ? 'This booking can no longer be cancelled online.' : 'Booking not found.' });
    }
    await restoreCylinder();
    res.json({ success: true, booking: serializeBooking(booking) });
  } catch (error) { next(error); }
};

export { createBooking, listBookings, getBooking, updateStatus, dispatchBooking, resetDeliveryCode, completeDelivery, getDeliveryProof, cancelBooking };
