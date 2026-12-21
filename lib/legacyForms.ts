import { type Block, field, encode } from "./program";
import type { Project, Tab } from "./workspace";
// Older saved forms stored only a query. Resolve them once when opening the saved project.
export function hydrateLegacyForms(project: Project) {
  const hydrate = (tab: Tab) => ({
    ...tab,
    items: tab.items.map((i) =>
      i.kind === "form" && !i.data.code
        ? {
            ...i,
            data: { ...i.data, code: formProgram(String(i.data.query || "")) },
          }
        : i,
    ),
  });
  return {
    ...project,
    tabs: project.tabs.map(hydrate),
    closed: project.closed && hydrate(project.closed),
  };
}
export function formProgram(text: string) {
  const list: Block[] = [];
  if (/workshop/i.test(text)) {
    list.push(
      field("name", "Full name", "text", true),
      field("email", "Email", "email", true),
      field("attendance", "Applying as", "choice", true, "Individual|Team"),
      conditional("team", "Team name", "text", "attendance=Team"),
      conditional("members", "Other members", "long", "attendance=Team"),
      field("project", "What will you build?", "long", true),
      field("access", "Access needs"),
      field(
        "consent",
        "I agree to share this application for review",
        "checkbox",
        true,
      ),
    );
  } else if (/college|admission|university/i.test(text)) {
    list.push(
      field("name", "Full name", "text", true),
      field("email", "Email", "email", true),
      field("phone", "Phone"),
      field("program", "Program", "choice", true, "Undergraduate|Postgraduate"),
      field("subject", "Subject area", "text", true),
      field("start", "Start date", "date"),
      field("school", "School transcript (.txt or .md)", "file", true),
      conditional(
        "degree",
        "Degree transcript (.txt or .md)",
        "file",
        "program=Postgraduate",
      ),
      field("agreement", "Information is accurate", "checkbox", true),
    );
  } else if (/survey|satisfaction|feedback/i.test(text)) {
    list.push(
      field(
        "rating",
        "How would you rate your experience?",
        "choice",
        true,
        "Excellent|Good|Fair|Poor",
      ),
      conditional(
        "comment",
        "What could we improve?",
        "long",
        "rating=Fair|Poor",
      ),
    );
  } else {
    list.push(
      field("name", "Full name", "text", true),
      field("email", "Email", "email", true),
    );
    if (/job|application|hiring|career/i.test(text))
      list.push(
        field("role", "Role", "text", true),
        field("cv", "CV (.txt or .md)", "file", true),
        field(
          "consent",
          "I agree to share my application for review",
          "checkbox",
          true,
        ),
      );
    else if (/rsvp|event|registration|signup/i.test(text))
      list.push(
        field("attendance", "Attendance", "choice", true, "In person|Online"),
        field("access", "Access needs", "long"),
      );
    else list.push(field("message", "Message", "long"));
  }
  return encode(list);
}
function conditional(
  id: string,
  label: string,
  kind: "file" | "long" | "text",
  condition: string,
): Block {
  return {
    id,
    type: "Field",
    props: {
      label,
      kind,
      required: kind === "file" || id === "team",
      options: "",
      condition,
    },
  };
}
