import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { Forms } from "../../../lib/forms";
let store: Forms | undefined;
export async function POST(req: Request) {
  try {
    if (
      !req.headers.get("content-type")?.startsWith("application/json") ||
      !req.headers.get("origin") ||
      new URL(req.headers.get("origin")!).host !== req.headers.get("host")
    )
      throw Error();
    const text = await req.text();
    if (text.length > 150000) throw Error();
    const b = JSON.parse(text);
    if (!store) {
      mkdirSync(".data", { recursive: true });
      store = new Forms(new DatabaseSync(process.env.OMNI_FORMS_DB || ".data/forms.sqlite"));
    }
    if (b.action === "view")
      return Response.json({ code: store.view(z.uuid().parse(b.token)) });
    if (b.action === "submit")
      return Response.json(
        store.submit(
          z.uuid().parse(b.token),
          z.uuid().parse(b.nonce),
          z.record(z.string(), z.string()).parse(b.values),
        ),
      );
    const owner = z.uuid().parse(req.headers.get("x-omni-owner")),
      id = z.uuid().parse(b.id);
    if (b.action === "release")
      return Response.json(
        store.release(
          owner,
          id,
          z.string().max(20000).parse(b.code),
          z.number().int().min(0).max(5000).parse(b.capacity),
        ),
      );
    if (b.action === "revoke") {
      store.revoke(owner, id);
      return Response.json({ ok: true });
    }
    if (b.action === "list")
      return Response.json({ rows: store.list(owner, id) });
    throw Error();
  } catch {
    return Response.json(
      { error: "Check your fields, permissions and link validity." },
      { status: 400 },
    );
  }
}
