import test from "node:test";
import assert from "node:assert/strict";

import { calculateParcelPriceSuggestion } from "../src/services/parcelPricingService.js";

const validTariff = {
  baseFeePaise: 10000,
  perKmPaise: 200,
  perKgPaise: 300,
  handlingFeePaise: 500,
  packagingFeePaise: 400,
  companyCommissionBps: 1000,
};

test("does not invent a price when Owner tariff values are missing", () => {
  const result = calculateParcelPriceSuggestion({
    weightKg: 2,
    distanceKm: 10,
  });

  assert.equal(result.suggestionStatus, "NEEDS_OWNER_INPUT");
  assert.equal(result.canShowCustomerPrice, false);
  assert.ok(result.missingTariffFields.includes("baseFeePaise"));
  assert.equal(result.suggestedAmountPaise, undefined);
});

test("calculates a transparent suggestion from complete Owner rates", () => {
  const result = calculateParcelPriceSuggestion({
    weightKg: 2.5,
    distanceKm: 10,
    tariff: validTariff,
  });

  assert.equal(result.suggestionStatus, "READY_FOR_OWNER_REVIEW");
  assert.equal(result.canShowCustomerPrice, false);
  assert.equal(result.breakdown.operationalSubtotalPaise, 13650);
  assert.equal(result.breakdown.companyCommissionPaise, 1365);
  assert.equal(result.suggestedAmountPaise, 15015);
  assert.equal(result.basis.tariffSource, "OWNER_CONFIGURED");
  assert.equal(result.basis.distanceSource, "OWNER_ENTERED_NOT_AUTOMATICALLY_VERIFIED");
  assert.equal(result.distanceVerificationRequired, true);
  assert.match(result.message, /does not verify road routing/i);
});

test("rejects invalid measurements and out-of-range commission", () => {
  const result = calculateParcelPriceSuggestion({
    weightKg: 0,
    distanceKm: -1,
    tariff: { ...validTariff, companyCommissionBps: 10001 },
  });

  assert.equal(result.suggestionStatus, "NEEDS_OWNER_INPUT");
  assert.deepEqual(result.missingInputs, ["weightKg", "distanceKm"]);
  assert.ok(result.missingTariffFields.includes("companyCommissionBps"));
});

test("rejects arithmetic overflow instead of returning an unsafe price", () => {
  const result = calculateParcelPriceSuggestion({
    weightKg: 1000,
    distanceKm: 10000,
    tariff: {
      baseFeePaise: Number.MAX_SAFE_INTEGER,
      perKmPaise: 10000000,
      perKgPaise: 10000000,
      handlingFeePaise: 0,
      packagingFeePaise: 0,
      companyCommissionBps: 10000,
    },
  });

  assert.equal(result.suggestionStatus, "NEEDS_OWNER_INPUT");
  assert.equal(result.canShowCustomerPrice, false);
  assert.equal(result.suggestedAmountPaise, undefined);
});

test("does not approve a zero-total tariff as a usable price", () => {
  const result = calculateParcelPriceSuggestion({
    weightKg: 1,
    distanceKm: 0,
    tariff: {
      baseFeePaise: 0,
      perKmPaise: 0,
      perKgPaise: 0,
      handlingFeePaise: 0,
      packagingFeePaise: 0,
      companyCommissionBps: 0,
    },
  });

  assert.equal(result.suggestionStatus, "NEEDS_OWNER_INPUT");
  assert.equal(result.canShowCustomerPrice, false);
});


test("rounds fractional distance and weight charges to paise and rounds commission half-up", () => {
  const result = calculateParcelPriceSuggestion({
    weightKg: 0.5,
    distanceKm: 2.25,
    tariff: {
      baseFeePaise: 1,
      perKmPaise: 101,
      perKgPaise: 101,
      handlingFeePaise: 0,
      packagingFeePaise: 0,
      companyCommissionBps: 100,
    },
  });

  assert.equal(result.suggestionStatus, "READY_FOR_OWNER_REVIEW");
  assert.equal(result.breakdown.distanceChargePaise, 227);
  assert.equal(result.breakdown.weightChargePaise, 51);
  assert.equal(result.breakdown.operationalSubtotalPaise, 279);
  assert.equal(result.breakdown.companyCommissionPaise, 3);
  assert.equal(result.suggestedAmountPaise, 282);
  assert.equal(result.canShowCustomerPrice, false);
});

