import { CallIntakeStateType } from "../state";

/**
 * Conditional edge to determine next node after validation
 */
export function routeAfterValidation(state: CallIntakeStateType): "save" | "clarify" {
  if (state.validation?.isValid) {
    return "save";
  }
  return "clarify";
}
