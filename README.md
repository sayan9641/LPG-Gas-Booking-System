# GasEase LPG Booking

GasEase is a self-contained LPG refill booking application. Its refill form follows the Bharatgas consumer details format (consumer number, distributor SAP code, and registered mobile) while bookings remain inside this app. It is not an official BPCL/Bharatgas portal and does not submit bookings to BPCL.

## Run locally

1. Configure `Backend/.env` with a running MongoDB URI and a private `JWT_SECRET`.
2. In one PowerShell terminal, start the API:

   ```powershell
   cd "D:\lpg gas booking\Backend"
   npm.cmd install
   npm.cmd start
   ```

3. In another terminal, start the web app:

   ```powershell
   cd "D:\lpg gas booking\frontend"
   npm.cmd install
   npm.cmd run dev
   ```

Open the Vite URL printed by the frontend. The app stores its accounts and bookings in the MongoDB database selected by `Backend/.env`.

## Booking flow

- A new customer completes a required profile after registration with contact details, father’s name, gender, date of birth, and delivery address before the dashboard opens. Aadhaar is checksum-checked only; the app does not verify identity with UIDAI and retains only a keyed digest and last four digits.
- A signed-in customer enters the Bharatgas consumer number, distributor SAP code and name, connection mobile, and delivery address.
- The API creates a booking reference, a customer-visible delivery OTP, a `confirmed` status, and an event history.
- The customer can view booking history and cancel a booking while it is confirmed or being prepared.
- An administrator moves bookings to preparation and dispatches them to delivery staff. Delivery staff sign in at `/delivery/login`; they must enter the customer OTP and upload a delivery photo before the booking can become delivered.
- Administrators can review KYC submissions, browse customer accounts, and maintain the local cylinder stock count. KYC approval is an internal decision; Aadhaar checksum validation is not UIDAI authentication.
- Payment is cash on delivery in this app. No card, UPI, or BPCL payment is processed.

To create the first administrator, set a long private `ADMIN_SETUP_KEY` in `Backend/.env`, open `/admin/setup`, and submit the setup key with the account details. The page is available only while the database has no administrators. After setup, sign in at `/admin/login`; the customer registration endpoint never grants administrator access. The command-line `npm.cmd run make-admin -- admin@example.com` remains available as a recovery option from `Backend`. Stock starts at zero, so an administrator must enter the starting inventory before customers can book.

## Administrator device verification

After signing in to the admin panel with the admin email and password, open **Overview** and choose **Register this device**. Complete the Windows Hello/device prompt. On later visits, enter the same admin email on `/admin/login` and choose **Sign in with Face ID / Windows Hello**. Password sign-in remains available. WebAuthn verifies with the device; GasEase stores the public credential key, not face or fingerprint data. Windows Hello may ask for your device PIN if face recognition is unavailable. Local defaults use `WEBAUTHN_RP_ID=localhost` and `WEBAUTHN_ORIGIN=http://localhost:5173`; for a deployed site, set these to the exact HTTPS domain and origin.

## External services

This app does not connect to BPCL's customer or distributor system, verify consumer numbers with Bharatgas, contact a real distributor, or dispatch a real cylinder. Those actions require authorized BPCL integration and production credentials. The status flow here is managed by GasEase administrators.

From the **Admin accounts** tab, an administrator can create another admin with a name, email, mobile number, and initial password. The new admin should sign in at /admin/login and register a passkey on their own account. A device can use the same Windows Hello biometric prompt for different accounts, but WebAuthn creates a separate credential per account; one passkey credential cannot be shared between accounts.

Use the **Delivery team** tab to create delivery staff accounts. Delivery proof photos are stored under `Backend/uploads/deliveries` and are served only through an authenticated booking proof endpoint. Keep that directory on durable private storage in a deployment.
