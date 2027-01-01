/**
 * NAJAKAT EXPRESS parcel price calculator.
 *
 * This is transparent decision support, not an AI model. It calculates only
 * from explicit Owner-configured tariff values and supplied measurements.
 * Missing inputs never produce a guessed customer price.
 */

const REQUIRED_TARIFF_FIELDS = Object.freeze([
  "baseFeePaise",
  "perKmPaise",
  "perKgPaise",
  "handlingFeePaise",
  "packagingFeePaise",
  "companyCommissionBps",
]);

function isNonNegativeSafeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isPositiveFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function missingTariffFields(tariff) {
  if (!tariff || typeof tariff !== "object" || Array.isArray(tariff)) {
    return [...REQUIRED_TARIFF_FIELDS];
  }

  return REQUIRED_TARIFF_FIELDS.filter((field) => {
    const value = tariff[field];
    if (field === "companyCommissionBps") {
      return !Number.isInteger(value) || value < 0 || value > 10000;
    }
    return !isNonNegativeSafeInteger(value);
  });
}

/**
 * @param {{
 *   weightKg: number,
 *   distanceKm: number,
 *   tariff: {
 *     baseFeePaise: number,
 *     perKmPaise: number,
 *     perKgPaise: number,
 *     handlingFeePaise: number,
 *     packagingFeePaise: number,
 *     companyCommissionBps: number
 *   }
 * }} input
 */
export function calculateParcelPriceSuggestion(input = {}) {
  const missingInputs = [];
  if (!isPositiveFiniteNumber(input.weightKg)) missingInputs.push("weightKg");
  if (!isNonNegativeSafeInteger(input.distanceKm) && !(
    typeof input.distanceKm === "number" &&
    Number.isFinite(input.distanceKm) &&
    input.distanceKm >= 0
  )) {
    missingInputs.push("distanceKm");
  }

  const missingTariff = missingTariffFields(input.tariff);
  if (missingInputs.length || missingTariff.length) {
    return {
      suggestionStatus: "NEEDS_OWNER_INPUT",
      canShowCustomerPrice: false,
      missingInputs,
      missingTariffFields: missingTariff,
      message: "Verified parcel measurements and every Owner tariff value are required. No price has been guessed.",
    };
  }

  const tariff = input.tariff;
  const distanceRaw = input.distanceKm * tariff.perKmPaise;
  const weightRaw = input.weightKg * tariff.perKgPaise;
  const distanceChargePaise = Math.round(distanceRaw);
  const weightChargePaise = Math.round(weightRaw);

  const components = [
    tariff.baseFeePaise,
    distanceChargePaise,
    weightChargePaise,
    tariff.handlingFeePaise,
    tariff.packagingFeePaise,
  ];
  const componentsValid = [distanceRaw, weightRaw].every(Number.isFinite) &&
    components.every((amount) => Number.isSafeInteger(amount) && amount >= 0);
  const operationalSubtotalPaise = componentsValid
    ? components.reduce((total, amount) => total + amount, 0)
    : Number.NaN;

  const subtotalValid = Number.isSafeInteger(operationalSubtotalPaise);
  const commissionPaise = subtotalValid
    ? Number((BigInt(operationalSubtotalPaise) * BigInt(tariff.companyCommissionBps) + 5000n) / 10000n)
    : Number.NaN;
  const suggestedAmountPaise = operationalSubtotalPaise + commissionPaise;

  const amounts = [
    distanceChargePaise,
    weightChargePaise,
    operationalSubtotalPaise,
    commissionPaise,
    suggestedAmountPaise,
  ];
  if (!componentsValid || !subtotalValid ||
      amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0) ||
      suggestedAmountPaise <= 0) {
    return {
      suggestionStatus: "NEEDS_OWNER_INPUT",
      canShowCustomerPrice: false,
      missingInputs: [],
      missingTariffFields: [],
      message: "The configured tariff produces an invalid or zero total. Owner review is required.",
    };
  }

  return {
    suggestionStatus: "READY_FOR_OWNER_REVIEW",
    canShowCustomerPrice: false,
    currency: "INR",
    suggestedAmountPaise,
    breakdown: {
      baseFeePaise: tariff.baseFeePaise,
      distanceChargePaise,
      weightChargePaise,
      handlingFeePaise: tariff.handlingFeePaise,
      packagingFeePaise: tariff.packagingFeePaise,
      operationalSubtotalPaise,
      companyCommissionPaise: commissionPaise,
      totalSuggestedPaise: suggestedAmountPaise,
    },
    basis: {
      weightKg: input.weightKg,
      distanceKm: input.distanceKm,
      tariffSource: "OWNER_CONFIGURED",
      distanceSource: "OWNER_ENTERED_NOT_AUTOMATICALLY_VERIFIED",
      companyCommissionBps: tariff.companyCommissionBps,
    },
    distanceVerificationRequired: true,
    message: "Calculated from Owner-configured rates and an Owner-entered distance. This API does not verify road routing; Owner must check the actual road route before relying on the suggestion, then propose and approve the final price before the customer sees it.",
  };
}
