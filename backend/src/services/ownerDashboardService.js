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

  const paymentMethods = database.prepare(`
    SELECT method,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS received_paise,
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_paise ELSE 0 END), 0) AS pending_paise,
      SUM(CASE WHEN status = 'PAID' THEN 1 ELSE 0 END) AS paid_count,
      SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending_count
    FROM payments
    GROUP BY method
    ORDER BY method
  `).all();

  const companyCommission = database.prepare(`
    SELECT
      COALESCE(SUM(amount_paise), 0) AS total_paise,
      COUNT(*) AS entry_count,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS settled_paise,
      COALESCE(SUM(CASE WHEN status != 'PAID' THEN amount_paise ELSE 0 END), 0) AS unsettled_paise
    FROM payout_ledger
    WHERE entry_type = 'COMPANY_COMMISSION'
  `).get();

  const payoutTotals = database.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_paise ELSE 0 END), 0) AS pending_paise,
      COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN amount_paise ELSE 0 END), 0) AS approved_paise,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS paid_paise
    FROM payout_ledger
  `).get();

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
      byMethod: paymentMethods.map((row) => ({
        method: row.method,
        receivedPaise: toNumber(row.received_paise),
        pendingPaise: toNumber(row.pending_paise),
        paidCount: toNumber(row.paid_count),
        pendingCount: toNumber(row.pending_count),
      })),
    },
    companyCommission: {
      totalPaise: toNumber(companyCommission.total_paise),
      entryCount: toNumber(companyCommission.entry_count),
      settledPaise: toNumber(companyCommission.settled_paise),
      unsettledPaise: toNumber(companyCommission.unsettled_paise),
    },
    payouts: {
      pendingPaise: toNumber(payoutTotals.pending_paise),
      approvedPaise: toNumber(payoutTotals.approved_paise),
      paidPaise: toNumber(payoutTotals.paid_paise),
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


export function getOwnerDailyReport(database, date) {
  const parcels = database.prepare(`
    SELECT
      SUM(CASE WHEN date(created_at, '+5 hours', '+30 minutes') = ? THEN 1 ELSE 0 END) AS booked_count,
      SUM(CASE WHEN status = 'DELIVERED' AND date(delivered_at, '+5 hours', '+30 minutes') = ? THEN 1 ELSE 0 END) AS delivered_count
    FROM parcels
  `).get(date, date);

  const payments = database.prepare(`
    SELECT method,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS received_paise,
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_paise ELSE 0 END), 0) AS pending_paise,
      COUNT(*) AS entry_count
    FROM payments
    WHERE date(created_at, '+5 hours', '+30 minutes') = ?
    GROUP BY method
    ORDER BY method
  `).all(date);

  // Count only refunds actually completed on this IST date, using the refund
  // ledger's exact amount (important for partial refunds).
  const refunds = database.prepare(`
    SELECT p.method,
      COALESCE(SUM(r.amount_paise), 0) AS refunded_paise
    FROM payment_refunds r
    JOIN payments p ON p.id = r.payment_id
    WHERE r.status = 'SUCCEEDED'
      AND date(r.completed_at, '+5 hours', '+30 minutes') = ?
    GROUP BY p.method
  `).all(date);
  const refundedByMethod = new Map(refunds.map((row) => [row.method, Number(row.refunded_paise || 0)]));

  const commissions = database.prepare(`
    SELECT COALESCE(SUM(amount_paise), 0) AS total_paise,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS settled_paise,
      COALESCE(SUM(CASE WHEN status != 'PAID' THEN amount_paise ELSE 0 END), 0) AS unsettled_paise,
      COUNT(*) AS entry_count
    FROM payout_ledger
    WHERE entry_type = 'COMPANY_COMMISSION' AND date(created_at, '+5 hours', '+30 minutes') = ?
  `).get(date);

  const payouts = database.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_paise ELSE 0 END), 0) AS pending_paise,
      COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN amount_paise ELSE 0 END), 0) AS approved_paise,
      COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_paise ELSE 0 END), 0) AS paid_paise,
      COUNT(*) AS entry_count
    FROM payout_ledger
    WHERE entry_type IN ('SELLER_EARNING', 'DELIVERY_EARNING') AND date(created_at, '+5 hours', '+30 minutes') = ?
  `).get(date);

  const expenses = database.prepare(`
    SELECT COALESCE(SUM(amount_paise), 0) AS total_paise, COUNT(*) AS entry_count
    FROM owner_expenses WHERE expense_date = ?
  `).get(date);
  const expenseMethods = database.prepare(`
    SELECT payment_method, COALESCE(SUM(amount_paise), 0) AS total_paise
    FROM owner_expenses WHERE expense_date = ?
    GROUP BY payment_method ORDER BY payment_method
  `).all(date);
  const expenseCategories = database.prepare(`
    SELECT category, COALESCE(SUM(amount_paise), 0) AS total_paise, COUNT(*) AS entry_count
    FROM owner_expenses WHERE expense_date = ?
    GROUP BY category ORDER BY category
  `).all(date);

  const toNumber = (value) => Number(value || 0);
  // Include refund methods even when the original payment was made on an earlier day.
  const methodNames = new Set([
    ...payments.map((row) => row.method),
    ...refunds.map((row) => row.method),
  ]);
  const methodTotals = [...methodNames].sort().map((method) => {
    const row = payments.find((payment) => payment.method === method);
    return {
      method,
      receivedPaise: toNumber(row?.received_paise),
      pendingPaise: toNumber(row?.pending_paise),
      refundedPaise: refundedByMethod.get(method) || 0,
      entryCount: toNumber(row?.entry_count),
    };
  });

  return {
    date,
    parcels: {
      booked: toNumber(parcels.booked_count),
      delivered: toNumber(parcels.delivered_count),
    },
    payments: {
      byMethod: methodTotals,
      receivedPaise: methodTotals.reduce((sum, row) => sum + row.receivedPaise, 0),
      pendingPaise: methodTotals.reduce((sum, row) => sum + row.pendingPaise, 0),
      refundedPaise: methodTotals.reduce((sum, row) => sum + row.refundedPaise, 0),
    },
    companyCommission: {
      totalPaise: toNumber(commissions.total_paise),
      settledPaise: toNumber(commissions.settled_paise),
      unsettledPaise: toNumber(commissions.unsettled_paise),
      entryCount: toNumber(commissions.entry_count),
    },
    payouts: {
      pendingPaise: toNumber(payouts.pending_paise),
      approvedPaise: toNumber(payouts.approved_paise),
      paidPaise: toNumber(payouts.paid_paise),
      entryCount: toNumber(payouts.entry_count),
    },
    expenses: {
      trackingAvailable: true,
      amountPaise: toNumber(expenses.total_paise),
      entryCount: toNumber(expenses.entry_count),
      byMethod: expenseMethods.map((row) => ({
        method: row.payment_method,
        amountPaise: toNumber(row.total_paise),
      })),
      byCategory: expenseCategories.map((row) => ({
        category: row.category,
        amountPaise: toNumber(row.total_paise),
        entryCount: toNumber(row.entry_count),
      })),
    },
    generatedAt: new Date().toISOString(),
  };
}
