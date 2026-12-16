# NAJAKAT EXPRESS Backend

Node.js 20+ / Express / SQLite backend for the parcel-only launch.

## First Owner account (one-time server setup)

Public Owner registration is intentionally disabled. Create the first Owner only after deploying the backend to a trusted server and configuring its environment variables through the hosting provider's private environment/secret settings.

Required one-time environment variables:

- `OWNER_NAME`: Owner's display name (2–100 characters)
- `OWNER_PHONE`: valid 10-digit Indian mobile number
- `OWNER_PASSWORD`: at least 8 characters and no more than 72 UTF-8 bytes
- `JWT_SECRET`: a randomly generated secret of at least 32 UTF-8 bytes

Also configure the normal database settings from `.env.example`. Never put real passwords, JWT secrets, or a real `.env` file in GitHub, screenshots, chat messages, or APK source code.

After setting those values in the server environment, run this command once from the `backend` directory:

```sh
npm run owner:create
```

The command creates one active `OWNER` account, stores only a bcrypt password hash, and writes an audit-log entry. It does not print the password or hash. It refuses to run if any Owner account already exists; there is no public or repeatable Owner-registration route.

After successful setup, remove the temporary `OWNER_NAME`, `OWNER_PHONE`, and `OWNER_PASSWORD` environment values from the hosting environment. Keep `JWT_SECRET` configured for the running API. Do not share the Owner password with anyone.

This is a server-side provisioning step, not an APK login screen. A live Owner login requires a deployed HTTPS API and a separately configured Android API base URL.

## Development

```sh
npm install
npm test
npm start
```
