export const components = new Set([
  "progress",
  "case_list",
  "fact_card",
  "action_card",
  "receipt_status",
  "dashboard",
  "outcome",
]);
export function supported(ui) {
  return ui?.ui_version === "ui.v1" && components.has(ui.component);
}
export function approver(intent) {
  const action = intent?.ui?.primary_action;
  if (intent?.ui && !supported(intent.ui)) return null;
  if (
    action &&
    (action.kind !== "approve_intent" ||
      action.intent_id !== intent.intent_id ||
      action.intent_version !== intent.version)
  )
    return null;
  return action?.action_token || intent?.action_token || null;
}
