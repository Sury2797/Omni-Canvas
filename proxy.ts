import { NextResponse, type NextRequest } from "next/server";
export function proxy(req: NextRequest) {
  if (
    (process.env.RENDER || process.env.NEXT_PUBLIC_OMNI_HOSTED === "yes") &&
    req.nextUrl.pathname.startsWith("/api/") &&
    ![
      "/api/generate",
      "/api/search",
      "/api/browse",
      "/api/room",
      "/api/monid",
    ].includes(req.nextUrl.pathname)
  )
    return NextResponse.json(
      { error: "This tool requires the local workspace." },
      { status: 403 },
    );
  return NextResponse.next();
}
export const config = { matcher: "/api/:path*" };
