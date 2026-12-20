import PostalMime from "postal-mime";
import { z } from "zod";
export async function readMail(bytes: ArrayBuffer, name: string) {
  if (bytes.byteLength > 2000000 || !name.toLowerCase().endsWith(".eml"))
    throw Error("Use .eml messages under 2 MB.");
  const message = await PostalMime.parse(bytes);
  const text = message.text?.trim() || "";
  const subject = message.subject || "(no subject)";
  const from = message.from?.address || "";
  if (!text && !from && !message.subject)
    throw Error("No readable headers or message text in " + name);
  const categories = [
    [/interview|technical screen/i, "Interview"],
    [/invoice|receipt|amount due/i, "Invoice"],
    [/renewal|monthly|subscription/i, "Subscription"],
    [
      /registration confirmed|registered successfully|registration is confirmed/i,
      "Registration",
    ],
    [/please (?:confirm|reply|provide)|\?/i, "Possible reply"],
  ] as const;
  return {
    id: message.messageId || name,
    name,
    from,
    subject,
    text: text.slice(0, 40000),
    date: message.date || "Unknown",
    reply: message.inReplyTo || "",
    attachments: message.attachments.map((a) => a.filename || "Untitled"),
    categories: categories
      .filter(([re]) => re.test(subject + " " + text))
      .map(([, v]) => v),
  };
}
export function draft(to: string, subject: string, body: string) {
  if (
    !z.email().safeParse(to).success ||
    /[\r\n]/.test(to + subject) ||
    !subject.trim() ||
    !body.trim()
  )
    throw Error("Check the recipient, subject and body.");
  const encode = (v: string) =>
    btoa(
      Array.from(new TextEncoder().encode(v), (b) =>
        String.fromCharCode(b),
      ).join(""),
    );
  const title = Array.from(subject)
    .reduce((parts, c, i) => {
      const n = Math.floor(i / 10);
      parts[n] = (parts[n] || "") + c;
      return parts;
    }, [] as string[])
    .map((v) => "=?UTF-8?B?" + encode(v) + "?=")
    .join("\r\n ");
  return [
    "X-Unsent: 1",
    "To: " + to,
    "Subject: " + title,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    encode(body)
      .match(/.{1,76}/g)!
      .join("\r\n"),
    "",
  ].join("\r\n");
}
