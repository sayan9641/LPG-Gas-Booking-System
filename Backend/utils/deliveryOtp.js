import crypto from 'crypto';

const encryptionKey = () => crypto.createHash('sha256').update(process.env.JWT_SECRET || '').digest();

const hashDeliveryOtp = (otp) => crypto.createHmac('sha256', process.env.JWT_SECRET || '').update(String(otp)).digest('hex');

const encryptDeliveryOtp = (otp) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(otp), 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
};

const decryptDeliveryOtp = (value) => {
  const [iv, tag, encrypted] = String(value || '').split('.');
  if (!iv || !tag || !encrypted) return null;
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8');
};

export { hashDeliveryOtp, encryptDeliveryOtp, decryptDeliveryOtp };
