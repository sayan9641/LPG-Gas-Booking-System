import nodemailer from 'nodemailer';
import twilio from 'twilio';
import Notification from '../models/Notification.js';

const mailer = process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASS
  ? nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: Number(process.env.EMAIL_PORT || 587),
      secure: process.env.EMAIL_SECURE === 'true',
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
    })
  : null;

const toE164 = (mobile) => {
  const value = String(mobile).trim();
  if (value.startsWith('+')) return value;
  const digits = value.replace(/\D/g, '');
  const countryCode = String(process.env.SMS_DEFAULT_COUNTRY_CODE || '91').replace(/\D/g, '');
  return `+${countryCode}${digits}`;
};

function getTwilioClient() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) {
    throw new Error('Twilio requires TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN');
  }
  return twilio(accountSid, authToken);
}

const hasTwilioCredentials = () => Boolean(
  process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN
);

const whatsappAddress = (value) => value.startsWith('whatsapp:') ? value : `whatsapp:${value}`;

async function sendTwilioSms(recipient, message) {
  const from = process.env.TWILIO_PHONE_NUMBER;
  if (!from) throw new Error('TWILIO_PHONE_NUMBER is required for SMS');
  return getTwilioClient().messages.create({ to: toE164(recipient), from, body: message });
}

async function sendTwilioWhatsapp(recipient, message) {
  const from = process.env.TWILIO_WHATSAPP_FROM;
  if (!from) throw new Error('TWILIO_WHATSAPP_FROM is required for WhatsApp');

  const contentSid = process.env.TWILIO_WHATSAPP_CONTENT_SID;
  const body = { to: whatsappAddress(toE164(recipient)), from: whatsappAddress(from) };
  if (contentSid) {
    const otp = message.match(/\b\d{6}\b/)?.[0] || message;
    body.contentSid = contentSid;
    body.contentVariables = JSON.stringify({ 1: otp });
  } else {
    if (process.env.NODE_ENV === 'production') throw new Error('A Twilio WhatsApp content template is required in production');
    body.body = message;
  }
  return getTwilioClient().messages.create(body);
}

async function recordAndSend({ user, recipient, channel, subject, message }) {
  const notification = await Notification.create({ user, recipient, channel, subject, message, status: 'queued' });
  try {
    if (channel === 'email') {
      if (!mailer) {
        if (process.env.NODE_ENV === 'production') throw new Error('Email provider is not configured');
        console.log(`[DEV EMAIL to ${recipient}] ${subject}: ${message}`);
      } else {
        const sent = await mailer.sendMail({ from: process.env.EMAIL_FROM || process.env.EMAIL_USER, to: recipient, subject, text: message });
        notification.providerId = sent.messageId;
      }
    } else {
      const usesTwilio = ['twilio', 'twilio-whatsapp'].includes(process.env.SMS_PROVIDER);
      if (usesTwilio && !hasTwilioCredentials()) {
        if (process.env.NODE_ENV === 'production') {
          throw new Error('Twilio requires TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN');
        }
        // Local development fallback: no SMS is sent; use EXPOSE_DEV_OTP=true to return the code in the API response.
        console.log(`[DEV SMS to ${recipient}] ${message}`);
      } else if (process.env.SMS_PROVIDER === 'twilio') {
        const sent = await sendTwilioSms(recipient, message);
        notification.providerId = sent.sid;
      } else if (process.env.SMS_PROVIDER === 'twilio-whatsapp') {
        const sent = await sendTwilioWhatsapp(recipient, message);
        notification.providerId = sent.sid;
      } else if (process.env.SMS_WEBHOOK_URL) {
        const response = await fetch(process.env.SMS_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(process.env.SMS_API_KEY ? { Authorization: `Bearer ${process.env.SMS_API_KEY}` } : {}) }, body: JSON.stringify({ to: recipient, message }) });
        if (!response.ok) throw new Error(`SMS provider rejected request (${response.status})`);
      } else {
        if (process.env.NODE_ENV === 'production') throw new Error('SMS provider is not configured');
        console.log(`[DEV SMS to ${recipient}] ${message}`);
      }
    }
    notification.status = 'sent';
  } catch (error) {
    notification.status = 'failed';
    notification.error = error.message;
    throw error;
  } finally { await notification.save(); }
  return notification;
}

export { recordAndSend };
