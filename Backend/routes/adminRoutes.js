import express from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { getOverview, listCustomers, listAdminAccounts, listDeliveryPasswordResets, createAdminAccount, listKycQueue, reviewKyc, updateInventory } from '../controllers/adminController.js';

const router = express.Router();
router.use(authenticate, authorize('admin'));
router.get('/overview', getOverview);
router.get('/customers', listCustomers);
router.get('/accounts', listAdminAccounts);
router.get('/delivery-password-resets', listDeliveryPasswordResets);
router.post('/accounts', createAdminAccount);
router.get('/kyc', listKycQueue);
router.patch('/kyc/:userId', reviewKyc);
router.patch('/inventory/:product', updateInventory);

export default router;
