import express from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import {
  authenticateWithPasskey,
  createPasskeyAuthenticationOptions,
  createPasskeyRegistrationOptions,
  deletePasskey,
  listPasskeys,
  verifyPasskeyRegistration
} from '../controllers/passkeyController.js';

const router = express.Router();
router.post('/authentication-options', createPasskeyAuthenticationOptions);
router.post('/authenticate', authenticateWithPasskey);
router.post('/registration-options', authenticate, authorize('admin'), createPasskeyRegistrationOptions);
router.post('/verify-registration', authenticate, authorize('admin'), verifyPasskeyRegistration);
router.get('/', authenticate, authorize('admin'), listPasskeys);
router.delete('/:passkeyId', authenticate, authorize('admin'), deletePasskey);

export default router;
