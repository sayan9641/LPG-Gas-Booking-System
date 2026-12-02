import express from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import deliveryPhotoUpload from '../middleware/deliveryUpload.js';
import { cancelBooking, completeDelivery, createBooking, dispatchBooking, getBooking, getDeliveryProof, listBookings, resetDeliveryCode, updateStatus } from '../controllers/bookingController.js';

const router = express.Router();
router.use(authenticate);
router.post('/', authorize('customer'), createBooking);
router.get('/', listBookings);
router.post('/:id/cancel', authorize('customer'), cancelBooking);
router.get('/:id/proof', getDeliveryProof);
router.post('/:id/deliver', authorize('delivery'), deliveryPhotoUpload, completeDelivery);
router.patch('/:id/dispatch', authorize('admin'), dispatchBooking);
router.post('/:id/reset-delivery-code', authorize('admin'), resetDeliveryCode);
router.get('/:id', getBooking);
router.patch('/:id/status', authorize('admin'), updateStatus);

export default router;
