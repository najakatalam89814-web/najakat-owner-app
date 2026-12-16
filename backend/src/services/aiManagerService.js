import { AI_MANAGER_POLICY, USER_ROLES } from "../config/constants.js";
import { db } from "../config/database.js";

const autonomousActions = new Set(AI_MANAGER_POLICY.ALLOWED_WITHIN_APPROVED_RULES);
const approvalActions = new Set(AI_MANAGER_POLICY.OWNER_APPROVAL_REQUIRED);
const neverAutonomousActions = new Set(AI_MANAGER_POLICY.NEVER_AUTONOMOUSLY);

/**
 * Classify an AI-proposed action before any application code executes it.
 * This function only decides and records; it never performs the business action.
 */
export function evaluateAiManagerAction({
  actorRole,
  actorId = null,
  action,
  entityType = "SYSTEM",
  entityId = null,
  details = {},
  ip = null,
}) {
  if (actorRole !== USER_ROLES.OWNER) {
    return {
      allowed: false,
      requiresOwnerApproval: true,
      reason: "AI Manager is restricted to the Owner role.",
    };
  }

  if (typeof action !== "string" || action.length === 0 || action.length > 120) {
    throw new TypeError("A valid AI action name is required.");
  }

  let decision;
  let reason;

  if (neverAutonomousActions.has(action)) {
    decision = "BLOCKED";
    reason = "This action is never permitted autonomously.";
  } else if (approvalActions.has(action)) {
    decision = "OWNER_APPROVAL_REQUIRED";
    reason = "Owner approval is required before this action can proceed.";
  } else if (autonomousActions.has(action)) {
    decision = "RULE_CHECK_REQUIRED";
    reason = "Action is eligible only within separately configured and validated operating rules.";
  } else {
    decision = "OWNER_APPROVAL_REQUIRED";
    reason = "Unknown actions default to Owner approval.";
  }

  db.prepare(`
    INSERT INTO audit_logs (
      actor_user_id, action, entity_type, entity_id, details_json, ip_address
    ) VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    actorId,
    `AI_MANAGER_${decision}`,
    String(entityType).slice(0, 80),
    entityId === null ? null : String(entityId).slice(0, 120),
    JSON.stringify({
      proposedAction: action,
      decision,
      reason,
      details,
    }),
    ip,
  );

  return {
    allowed: false,
    eligibleForRuleValidation: decision === "RULE_CHECK_REQUIRED",
    requiresOwnerApproval: decision === "OWNER_APPROVAL_REQUIRED",
    blocked: decision === "BLOCKED",
    decision,
    reason,
    executionPerformed: false,
  };
}
