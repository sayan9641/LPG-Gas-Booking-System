import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse
} from '@simplewebauthn/server';
import User from '../models/User.js';
import PasskeyChallenge from '../models/PasskeyChallenge.js';
import { issueTokens, publicUser } from './authController.js';

const rpName = process.env.WEBAUTHN_RP_NAME || 'GasEase';
const rpID = process.env.WEBAUTHN_RP_ID || 'localhost';
const expectedOrigin = process.env.WEBAUTHN_ORIGIN || 'http://localhost:5173';
const challengeExpiry = () => new Date(Date.now() + 5 * 60 * 1000);

const createPasskeyRegistrationOptions = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user || user.role !== 'admin') return res.status(403).json({ success: false, message: 'Administrator access is required.' });
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userID: new Uint8Array(Buffer.from(user._id.toString(), 'hex')),
      userName: user.email,
      userDisplayName: user.firstName,
      attestationType: 'none',
      timeout: 60_000,
      excludeCredentials: user.passkeys.map((passkey) => ({
        id: passkey.credentialId,
        transports: passkey.transports
      })),
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'preferred',
        userVerification: 'required'
      },
      preferredAuthenticatorType: 'localDevice'
    });
    const challenge = await PasskeyChallenge.create({ user: user._id, purpose: 'registration', challenge: options.challenge, expiresAt: challengeExpiry() });
    res.json({ success: true, challengeId: challenge._id, options });
  } catch (error) { next(error); }
};

const verifyPasskeyRegistration = async (req, res, next) => {
  let challenge;
  try {
    challenge = await PasskeyChallenge.findOne({ _id: req.body.challengeId, user: req.user.id, purpose: 'registration', expiresAt: { $gt: new Date() } });
    if (!challenge) return res.status(400).json({ success: false, message: 'Passkey setup expired. Please try again.' });
    const user = await User.findOne({ _id: req.user.id, role: 'admin' });
    if (!user) return res.status(403).json({ success: false, message: 'Administrator access is required.' });
    const verification = await verifyRegistrationResponse({
      response: req.body.response,
      expectedChallenge: challenge.challenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true
    });
    if (!verification.verified || !verification.registrationInfo) return res.status(400).json({ success: false, message: 'The device could not verify this passkey.' });
    const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    if (await User.exists({ 'passkeys.credentialId': credential.id })) return res.status(409).json({ success: false, message: 'This passkey is already registered.' });
    user.passkeys.push({
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      transports: credential.transports || [],
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      name: 'Admin device passkey'
    });
    await user.save();
    res.json({ success: true, message: 'Device passkey registered for administrator sign-in.' });
  } catch (error) { next(error); }
  finally { if (challenge) await challenge.deleteOne().catch(() => {}); }
};

const createPasskeyAuthenticationOptions = async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = await User.findOne({ email, role: 'admin' });
    if (!user?.passkeys?.length) return res.status(401).json({ success: false, message: 'Admin passkey sign-in is unavailable for this account.' });
    const options = await generateAuthenticationOptions({
      rpID,
      timeout: 60_000,
      userVerification: 'required',
      allowCredentials: user.passkeys.map((passkey) => ({ id: passkey.credentialId, transports: passkey.transports }))
    });
    const challenge = await PasskeyChallenge.create({ user: user._id, purpose: 'authentication', challenge: options.challenge, expiresAt: challengeExpiry() });
    res.json({ success: true, challengeId: challenge._id, options });
  } catch (error) { next(error); }
};

const authenticateWithPasskey = async (req, res, next) => {
  let challenge;
  try {
    challenge = await PasskeyChallenge.findOne({ _id: req.body.challengeId, purpose: 'authentication', expiresAt: { $gt: new Date() } });
    if (!challenge) return res.status(401).json({ success: false, message: 'Passkey sign-in expired. Please try again.' });
    const user = await User.findOne({ _id: challenge.user, role: 'admin' });
    const credential = user?.passkeys.find((passkey) => passkey.credentialId === req.body.response?.id);
    if (!user || !credential) return res.status(401).json({ success: false, message: 'Passkey sign-in failed.' });
    const verification = await verifyAuthenticationResponse({
      response: req.body.response,
      expectedChallenge: challenge.challenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: credential.credentialId,
        publicKey: new Uint8Array(Buffer.from(credential.publicKey, 'base64url')),
        counter: credential.counter,
        transports: credential.transports
      }
    });
    if (!verification.verified) return res.status(401).json({ success: false, message: 'Passkey sign-in failed.' });
    credential.counter = verification.authenticationInfo.newCounter;
    await user.save();
    const tokens = issueTokens(user);
    await user.save();
    res.json({ success: true, ...tokens, user: publicUser(user) });
  } catch (error) { next(error); }
  finally { if (challenge) await challenge.deleteOne().catch(() => {}); }
};

const listPasskeys = async (req, res, next) => {
  try {
    const user = await User.findOne({ _id: req.user.id, role: 'admin' }).select('passkeys');
    if (!user) return res.status(403).json({ success: false, message: 'Administrator access is required.' });
    res.json({ success: true, passkeys: user.passkeys.map((passkey) => ({ id: passkey._id, name: passkey.name, createdAt: passkey.createdAt })) });
  } catch (error) { next(error); }
};

const deletePasskey = async (req, res, next) => {
  try {
    const user = await User.findOne({ _id: req.user.id, role: 'admin' });
    if (!user) return res.status(403).json({ success: false, message: 'Administrator access is required.' });
    const passkey = user.passkeys.id(req.params.passkeyId);
    if (!passkey) return res.status(404).json({ success: false, message: 'Passkey not found.' });
    passkey.deleteOne();
    await user.save();
    res.json({ success: true, message: 'Passkey removed.' });
  } catch (error) { next(error); }
};

export { createPasskeyRegistrationOptions, verifyPasskeyRegistration, createPasskeyAuthenticationOptions, authenticateWithPasskey, listPasskeys, deletePasskey };
