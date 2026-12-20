export type Calculation = {
  value: number;
  expression: string;
  parts?: string[];
};
export function calculate(text: string): Calculation | null {
  if (text.length > 250) return null;
  const expression = text
    .toLowerCase()
    .trim()
    .replace(/^(?:what(?:'s| is)|calculate|solve|evaluate|how much is)\s+/, "")
    .replace(/[?=.!]$/, "")
    .trim()
    .replace(/^add (.+) (and|to) (.+)$/, "$1+$3")
    .replace(/^subtract (.+) from (.+)$/, "$2-$1")
    .replace(/^divide (.+) by (.+)$/, "$1/$2")
    .replace(/\bplus\b/g, "+")
    .replace(/−|\bminus\b/g, "-")
    .replace(/×|\btimes\b|\bmultiplied by\b|(?<=\d)\s*x\s*(?=\d)/g, "*")
    .replace(/÷|\bdivided by\b/g, "/");
  const tokens = expression.match(/\d+(?:\.\d*)?|\.\d+|\S/g) ?? [];
  if (!tokens.length || tokens.length > 99) return null;
  let i = 0;
  function operand(): number {
    const v = tokens[i++];
    if (v === "-") return -operand();
    if (v === "+") return operand();
    if (v === "(") {
      const n = sum();
      return tokens[i++] === ")" ? n : NaN;
    }
    return Number(v);
  }
  function product() {
    let n = operand();
    while (tokens[i] === "*" || tokens[i] === "/") {
      const op = tokens[i++];
      n = op === "*" ? n * operand() : n / operand();
    }
    return n;
  }
  function sum() {
    let n = product();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const op = tokens[i++];
      n = op === "+" ? n + product() : n - product();
    }
    return n;
  }
  const n = sum();
  if (i !== tokens.length || !Number.isFinite(n)) return null;
  const parts = expression
    .match(/^(-?[\d.]+)\s*([-+*/])\s*(-?[\d.]+)$/)
    ?.slice(1);
  return { expression, value: Number(n.toPrecision(15)), parts };
}
export function route(raw: string, prior: boolean) {
  const text = raw.toLowerCase();
  if (/\b(never mind|nevermind|stop|cancel)\b/.test(text)) return "cancel";
  if (
    /\b(buy|purchase|pay now|send|deploy|bypass|captcha|publish|execute|unlimited|gmail|inbox|drive access|system commands?)\b/.test(
      text,
    ) &&
    !/\b(don't send|do not send|draft|preview)\b/.test(text)
  )
    return "restricted";
  if (/\b(ownership|total cost|monthly cost|recurring cost)\b/.test(text))
    return "cost";
  if (
    /\b(websites?|web pages?|pages?|html|urls?|browser)\b/.test(text) &&
    !/pdf/.test(text)
  )
    return "pages";
  if (
    /\b(mail|emails?|replies|eml|invoices?)\b/.test(text) &&
    !/\b(field|form)\b/.test(text)
  )
    return "mail";
  if (
    /\b(files?|archive|zip|split pdf|documents|spreadsheets|merge csv|compare texts?)\b/.test(
      text,
    ) &&
    !/\b(form|jobs?|excel file)\b/.test(text)
  )
    return "files";
  if (
    /\b(github|json|api|openapi|developer|repository|repositories)\b/.test(text)
  )
    return "developer";
  if (
    (prior &&
      /\b(edit\w*|change|adjust|inputs?|tweak|interactive|reuse)\b/.test(
        text,
      ) &&
      !/\b(form|video|image|note|photo|simulation|survey|chart|job|stock|task|table|music|typography)s?\b/.test(
        text,
      )) ||
    /\bcalculator\b/.test(text)
  )
    return "calculator";
  if (/^(why|what (is|does)|explain|what's)\b/.test(text)) return "explain";
  if (/\b(3d|gravity|orbit\w*|solar system|pendulum|simulation)\b/.test(text))
    return "scene";
  if (
    /\b(photo\w*|typography|poster|thumbnail|image editor|color grading|colour grading)\b/.test(
      text,
    )
  )
    return "studio";
  if (
    /\b(admission|application form|form|survey|registration|signup|sign-up|rsvp|questionnaire)\b/.test(
      text,
    )
  )
    return "form";
  if (
    /\b(listening|music|song|audio|playlist|player|play|video|youtube|captions?|subtitles?|transcripts?|lecture|chapters?)\b/.test(
      text,
    ) &&
    !/\b(find|search|research)\b/.test(text)
  )
    return "room";
  if (/\b(monid|connector)\b/.test(text)) return "monid";
  if (/\b(inventory|stock|supplies|reorder)\b/.test(text)) return "inventory";
  if (
    /\b(jobs?|roles?|openings?|vacancies|hiring)\b/.test(text) &&
    !/kanban|tracker/.test(text)
  )
    return "jobs";
  if (
    /\b(table|spreadsheet|dataset|board|tracker|csv|budget|comparison|kanban)\b/.test(
      text,
    )
  )
    return "table";

  if (/\b(research|find|look up|search|wikipedia|sources?)\b/.test(text))
    return "research";
  if (/\b(checklist|tasks?|todo|to-do)\b/.test(text)) return "checklist";
  if (/\b(notes?|text|markdown|draft|document|email|memo)\b/.test(text))
    return "note";
  if (/\b(pin|save that|keep this)\b/.test(text)) return "pin";
  return "unknown";
}
