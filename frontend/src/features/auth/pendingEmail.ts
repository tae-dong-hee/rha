import { mocksEnabled } from "@/api/runtime";
import { emailRule } from "./preview";

type Step = { screen: "verify"; email: string } | { screen: "reset-request" | "new-password" };
type PendingEmail = Step & { expiresAt: number };

const codeLifetime = 5 * 60_000;
const resetLifetime = 30 * 60_000;

const key = (adminId?: number) =>
  adminId === undefined ? "rha.pendingEmail" : `rha.pendingInstructor.${adminId}`;

// Only remember the step awaiting mail. Codes, credentials and tokens stay out of storage.
export function clearPendingEmail(adminId?: number) {
  if (mocksEnabled) return;
  try {
    localStorage.removeItem(key(adminId));
  } catch {
    // Private webviews may disable storage.
  }
}

export function pendingEmail(adminId?: number): PendingEmail | null {
  if (mocksEnabled) return null;
  try {
    const raw = localStorage.getItem(key(adminId));
    if (!raw) return null;
    const saved = JSON.parse(raw);
    const remaining = saved.expiresAt - Date.now();
    if (Number.isSafeInteger(saved.expiresAt) && remaining > 0) {
      if (
        saved.screen === "verify" &&
        remaining <= codeLifetime &&
        typeof saved.email === "string" &&
        emailRule.pattern.value.test(saved.email)
      )
        return saved;
      if (
        adminId === undefined &&
        (saved.screen === "reset-request" || saved.screen === "new-password") &&
        remaining <= resetLifetime
      )
        return saved;
    }
  } catch {
    // Ignore malformed or inaccessible data and keep the normal form usable.
  }
  clearPendingEmail(adminId);
  return null;
}

export function rememberEmail(step: Step, adminId?: number) {
  if (mocksEnabled) return;
  let expiresAt = Date.now() + (step.screen === "verify" ? codeLifetime : resetLifetime);
  if (step.screen === "new-password") {
    // Moving from the instructions to manual entry must not renew a reset.
    const saved = pendingEmail();
    if (!saved || saved.screen === "verify") return;
    expiresAt = saved.expiresAt;
  }
  try {
    localStorage.setItem(key(adminId), JSON.stringify({ ...step, expiresAt }));
    // Recheck on expiry so an earlier timer cannot erase a newer request.
    window.setTimeout(() => pendingEmail(adminId), expiresAt - Date.now());
  } catch {
    // The user can still enter a previously received code manually.
  }
}
