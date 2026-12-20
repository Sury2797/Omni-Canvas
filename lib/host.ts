import { createClient } from "@supabase/supabase-js";
import { empty, type Project } from "./workspace";
type Row = { workspace: Project; revision: number };
type Schema = {
  public: {
    Tables: {
      canvases: {
        Row: Row;
        Insert: Row;
        Update: Partial<Row>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
};
let client: ReturnType<typeof createClient<Schema>> | undefined;
export function db() {
  return (client ??= createClient<Schema>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  ));
}
export async function headers() {
  const token = (await db().auth.getSession()).data.session?.access_token;
  if (!token) throw Error("Sign in again to continue.");
  return { Authorization: "Bearer " + token };
}
export async function load() {
  const { data, error } = await db()
    .from("canvases")
    .select("workspace")
    .maybeSingle();
  if (error) throw Error("Cannot load your cloud workspace.");
  return (data?.workspace as Project) ?? empty();
}
let queue = Promise.resolve();
export function save(p: Project, previous: number) {
  queue = queue.then(async () => {
    const values = { workspace: p, revision: p.rev };
    const table = db().from("canvases");
    const { error, data } = await (
      previous === 0
        ? table.insert(values)
        : table.update(values).eq("revision", previous)
    )
      .select("revision")
      .single();
    if (error || data?.revision !== p.rev)
      throw Error(
        "Cloud save stopped. Download a backup before reloading. Check your connection and other sessions.",
      );
  });
  return queue;
}
