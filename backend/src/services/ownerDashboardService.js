export function getOwnerDashboard(database) {
  const parcelCounts = database.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'QUOTE_PENDING' THEN 1 ELSE 0 END) AS awaiting_quote,
      SUM(CASE WHEN status NOT IN ('DELIVERED', 'CANCELLED', 'RETURNED') THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END) AS delivered,
      SUM(CASE WHEN status IN ('CANCELLED', 'RETURNED') THEN 1 ELSE 0 END) AS cancelled_or_returned
    FROM parcels
  `).get();

  const paymentTotals = database.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS received_paise,
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_paise ELSE 0 END), 0) AS pending_paise,
      SUM(CASE WHEN status = 'PAID' THEN 1 ELSE 0 END) AS paid_count,
      SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending_count
    FROM payments
  `).get();

  const payoutTotals = database.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_paise ELSE 0 END), 0) AS pending_paise,
      COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN amount_paise ELSE 0 END), 0) AS approved_paise,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS paid_paise
    FROM payout_ledger
  `).get();

  const payoutBreakdown = database.prepare(`
    SELECT entry_type, status,
      COALESCE(SUM(amount_paise), 0) AS amount_paise,
      COUNT(*) AS entry_count
    FROM payout_ledger
    GROUP BY entry_type, status
    ORDER BY entry_type, status
  `).all();

  const people = database.prepare(`
    SELECT
      SUM(CASE WHEN role = 'CUSTOMER' AND is_active = 1 THEN 1 ELSE 0 END) AS customers,
      SUM(CASE WHEN role = 'SELLER' AND is_active = 1 THEN 1 ELSE 0 END) AS sellers,
      SUM(CASE WHEN role = 'DELIVERY' AND is_active = 1 THEN 1 ELSE 0 END) AS delivery_partners
    FROM users
  `).get();

  const pendingApprovals = database.prepare(`
    SELECT
      (SELECT COUNT(*) FROM seller_profiles WHERE approval_status = 'PENDING') AS sellers,
      (SELECT COUNT(*) FROM delivery_profiles WHERE approval_status = 'PENDING') AS delivery_partners
  `).get();

  const recentParcels = database.prepare(`
    SELECT tracking_id, status, payment_status, final_amount_paise, created_at
    FROM parcels
    ORDER BY created_at DESC, id DESC
    LIMIT 8
  `).all();

  const statusRows = database.prepare(`
    SELECT status, COUNT(*) AS count
    FROM parcels
    GROUP BY status
    ORDER BY status
  `).all();

  const toNumber = (value) => Number(value || 0);

  return {
    parcels: {
      total: toNumber(parcelCounts.total),
      awaitingQuote: toNumber(parcelCounts.awaiting_quote),
      active: toNumber(parcelCounts.active),
      delivered: toNumber(parcelCounts.delivered),
      cancelledOrReturned: toNumber(parcelCounts.cancelled_or_returned),
      byStatus: statusRows.map((row) => ({ status: row.status, count: toNumber(row.count) })),
    },
    payments: {
      receivedPaise: toNumber(paymentTotals.received_paise),
      pendingPaise: toNumber(paymentTotals.pending_paise),
      paidCount: toNumber(paymentTotals.paid_count),
      pendingCount: toNumber(paymentTotals.pending_count),
    },
    payouts: {
      pendingPaise: toNumber(payoutTotals.pending_paise),
      approvedPaise: toNumber(payoutTotals.approved_paise),
      paidPaise: toNumber(payoutTotals.paid_paise),
      byEntryType: payoutBreakdown.map((row) => ({
        entryType: row.entry_type,
        status: row.status,
        amountPaise: toNumber(row.amount_paise),
        entryCount: toNumber(row.entry_count),
      })),
    },
    people: {
      customers: toNumber(people.customers),
      sellers: toNumber(people.sellers),
      deliveryPartners: toNumber(people.delivery_partners),
    },
    pendingApprovals: {
      sellers: toNumber(pendingApprovals.sellers),
      deliveryPartners: toNumber(pendingApprovals.delivery_partners),
    },
    recentParcels,
    generatedAt: new Date().toISOString(),
  };
}
