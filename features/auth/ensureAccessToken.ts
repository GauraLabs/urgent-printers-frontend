import { getMe } from "@/lib/api/auth";
import { refreshSession } from "@/lib/api/refreshSession";
import { endLocalSession } from "./clearDeviceUserData";
import { useAuthStore } from "./store";

export type AccessResult =
  | { kind: "token"; token: string }
  | { kind: "guest" }
  | { kind: "offline" };

/**
 * A usable access token for an action the customer just took. Right after a page load the store says
 * signed in but holds no token yet; this joins that refresh instead of treating them as a guest.
 */
export async function ensureAccessToken(): Promise<AccessResult> {
  const { isAuthenticated, token } = useAuthStore.getState();
  if (!isAuthenticated) return { kind: "guest" };
  if (token) return { kind: "token", token };

  const outcome = await refreshSession();
  if (outcome.kind === "unauthenticated") {
    endLocalSession();
    return { kind: "guest" };
  }
  if (outcome.kind === "transient") return { kind: "offline" };

  // Restore the profile too, as TokenRefreshProvider may have given up after an earlier network error.
  const user = await getMe(outcome.token);
  const current = useAuthStore.getState();
  if (!current.isAuthenticated) return { kind: "guest" };
  if (!current.token) {
    if (user) current.setUser(user, outcome.token);
    else current.setToken(outcome.token);
  }
  return { kind: "token", token: outcome.token };
}
