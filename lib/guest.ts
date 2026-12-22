// Reset on navigation. Guest work stays in this browser profile.
export const guest = { active: false, auto: false, signedIn: false };

export async function authHeaders(
  asGuest = guest.active,
): Promise<Record<string, string>> {
  if (process.env.NEXT_PUBLIC_OMNI_HOSTED !== "yes") return {};
  if (asGuest) return { "X-Omni-Guest": "1" };
  return (await import("./host")).headers();
}
