import { NextResponse, type NextRequest } from "next/server";
export function proxy(req: NextRequest) {
  if (
    (process.env.RENDER || process.env.NEXT_PUBLIC_OMNI_HOSTED === "yes") &&
    req.nextUrl.pathname.startsWith("/api/") &&
    req.nextUrl.pathname !== "/api/generate"
  )
    return NextResponse.json(
      { error: "This tool requires the local workspace." },
      { status: 403 },
    );
  return NextResponse.next();
}
export const config = { matcher: "/api/:path*" };
