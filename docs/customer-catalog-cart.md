# Customer catalog and cart

The Customer Android app includes a **Product Catalog & Cart** entry.

## Live catalog

- Reads products from `GET /api/v1/catalog/products?limit=50&offset=0`.
- Optional search is sent through the `q` query parameter.
- The catalog endpoint only returns active, in-stock products from active, Owner-approved Sellers.
- Product name, description, price, weight, stock and Seller name are rendered from the API response. The app does not seed or invent sample products.

## Cart

The authenticated Customer session is used for cart operations:

- `POST /api/v1/customer/cart/items` with `productId` and `quantity` adds or sets an item.
- `GET /api/v1/customer/cart` reads the current Customer's cart.
- `PATCH /api/v1/customer/cart/items/:productId` changes quantity.
- `DELETE /api/v1/customer/cart/items/:productId` removes an item.

The backend validates product availability, Seller approval, stock and quantity. Prices and subtotal are read from the server response.

## Deliberate checkout boundary

The current screen does not create orders or accept payment. Checkout must wait for a transactional backend that rechecks stock, reserves/decrements stock safely, snapshots order lines and records CASH/UPI payment state. UPI must remain pending until a real provider callback or verified reconciliation; the app must never infer that payment succeeded.

## Verification

Run the existing GitHub Actions workflow to verify backend tests and all four Android Debug/Test APK builds. A CI pass proves compilation and automated tests, not physical-device acceptance or production readiness.
