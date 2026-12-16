# NAJAKAT EXPRESS Parcel Pricing API

All routes below are mounted under `/api/v1/owner` and require a valid Owner JWT.
Customer, Seller, and Delivery roles cannot read or change the tariff.

## 1. Read configured tariff

`GET /api/v1/owner/pricing-tariff`

Before any rates are configured, the response is `configured: false`. The system does not install guessed default prices.

## 2. Save or replace Owner tariff

`PUT /api/v1/owner/pricing-tariff`

Example request (all money fields are integer paise; these are example values for API shape only, not recommended company rates):

```json
{
  "baseFeePaise": 0,
  "perKmPaise": 0,
  "perKgPaise": 0,
  "handlingFeePaise": 0,
  "packagingFeePaise": 0,
  "companyCommissionBps": 0
}
```

The six fields are mandatory. Commission is in basis points: 100 bps = 1%. The Owner's change is written to the audit log.

## 3. Calculate an internal parcel price suggestion

`POST /api/v1/owner/pricing-suggestion/:trackingId`

Example request:

```json
{
  "distanceKm": 5.5
}
```

The parcel's booked weight is read from the database. Distance must be supplied by the Owner after verification. The result is either:

- `READY_FOR_OWNER_REVIEW`: a transparent calculation breakdown using the saved tariff.
- `NEEDS_OWNER_INPUT`: tariff or measurement data is missing/invalid; no price is suggested.

The result is internal only. It never publishes a customer quote. Owner must separately propose and approve the final price using the existing price-review and quote-confirmation flow.

## Important implementation boundary

The current calculator is deterministic decision support, not a connected generative AI model. It does not estimate distance, invent local market rates, or decide the final price. AI-provider integration and the Owner App settings screen remain separate future work.
