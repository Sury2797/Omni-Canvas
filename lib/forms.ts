import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { checkAnswers, readProgram, type Values } from "./program";
export class Forms {
  constructor(private db: DatabaseSync) {
    db.exec(
      "PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS releases (id TEXT PRIMARY KEY, owner TEXT, token TEXT UNIQUE, code TEXT, capacity INTEGER, expires INTEGER); CREATE TABLE IF NOT EXISTS replies (id TEXT PRIMARY KEY, form TEXT, nonce TEXT, answers TEXT, status TEXT, created INTEGER, UNIQUE(form,nonce));",
    );
  }
  private owner(owner: string, id: string) {
    const row = this.db
      .prepare("SELECT owner FROM releases WHERE id=?")
      .get(id);
    if (!row || row.owner !== owner) throw Error("No access to this form.");
  }
  release(owner: string, id: string, code: string, capacity: number) {
    if (!readProgram(code).some((b) => b.type === "Field"))
      throw Error("Add a field first.");
    const token = randomUUID(),
      expires = Date.now() + 86400000;
    const result = this.db
      .prepare(
        "INSERT INTO releases VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET token=excluded.token, code=excluded.code,capacity=excluded.capacity,expires=excluded.expires WHERE releases.owner=excluded.owner",
      )
      .run(id, owner, token, code, capacity, expires);
    if (!result.changes) throw Error("No access to this form.");
    return { token, expires };
  }
  view(token: string) {
    const row = this.db
      .prepare("SELECT code FROM releases WHERE token=? AND expires>?")
      .get(token, Date.now());
    if (!row) throw Error("This link is expired or has been revoked.");
    return String(row.code);
  }
  submit(token: string, nonce: string, values: Values) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const code = this.view(token);
      const row = this.db
        .prepare("SELECT id,capacity FROM releases WHERE token=?")
        .get(token)!;
      const answers = checkAnswers(code, values);
      const id = String(row.id);
      const count = this.db
        .prepare("SELECT COUNT(*) AS n FROM replies WHERE form=?")
        .get(id)!;
      const status =
        row.capacity && Number(count.n) >= Number(row.capacity)
          ? "Waitlisted"
          : "Received";
      const labels = Object.fromEntries(
        readProgram(code)
          .filter((b) => b.type === "Field")
          .map((b) => [b.id, b.props.label]),
      );
      this.db
        .prepare("INSERT OR IGNORE INTO replies VALUES(?,?,?,?,?,?)")
        .run(
          randomUUID(),
          id,
          nonce,
          JSON.stringify({ answers, labels }),
          status,
          Date.now(),
        );
      const receipt = this.db
        .prepare(
          "SELECT id,status,answers FROM replies WHERE form=? AND nonce=?",
        )
        .get(id, nonce)!;
      if (
        JSON.stringify(answers) !==
        JSON.stringify(JSON.parse(String(receipt.answers)).answers)
      )
        throw Error("A different response already has this ID.");
      this.db.exec("COMMIT");
      return { id: String(receipt.id), status: String(receipt.status) };
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  list(owner: string, id: string) {
    this.owner(owner, id);
    return this.db
      .prepare(
        "SELECT id,answers,status,created FROM replies WHERE form=? ORDER BY created DESC LIMIT 500",
      )
      .all(id)
      .map((r) => ({
        id: r.id,
        status: r.status,
        created: r.created,
        ...JSON.parse(String(r.answers)),
      }));
  }
  revoke(owner: string, id: string) {
    this.owner(owner, id);
    this.db
      .prepare(
        "UPDATE releases SET token=NULL,expires=0 WHERE id=? AND owner=?",
      )
      .run(id, owner);
  }
}
