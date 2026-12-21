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
  if (/[^\d\s.+*/()\-]/.test(expression)) return null;
  let n: number;
  try {
    n = evaluate(expression, {});
  } catch {
    return null;
  }
  if (!Number.isFinite(n)) return null;
  const parts = expression
    .match(/^(-?[\d.]+)\s*([-+*/])\s*(-?[\d.]+)$/)
    ?.slice(1);
  return { expression, value: Number(n.toPrecision(15)), parts };
}

// Parse identifiers as data. Never splice typed values into executable expressions.
export function evaluate(
  expression: string,
  values: Record<string, number>,
  choices = new Map<string, string[]>(),
  selections: Record<string, string> = {},
) {
  const tokens = expression.match(/\d+(?:\.\d*)?|\.\d+|[a-zA-Z_]\w*|\S/g) ?? [];
  const invalid = (): never => {
    throw Error("Check formula syntax and earlier numeric inputs.");
  };
  if (!tokens.length || tokens.length > 128) invalid();
  let i = 0;
  // A later reciprocal or min/max must not hide an invalid intermediate.
  const finite = (n: number) => (Number.isFinite(n) ? n : NaN);
  function atom(): number {
    const v = tokens[i++];
    if (v === "(") {
      const n = sum();
      return tokens[i++] === ")" ? n : invalid();
    }
    if (!v) return invalid();
    if (/^[\d.]/.test(v) && Number.isFinite(Number(v))) return Number(v);
    if (tokens[i] !== "(")
      return Object.hasOwn(values, v) ? values[v] : invalid();
    i++;
    if (v === "pick") {
      const id = tokens[i++];
      const options = choices.get(id);
      if (!options) return invalid();
      const values = options.map(() => {
        if (tokens[i++] !== ",") return invalid();
        return sum();
      });
      if (tokens[i++] !== ")") return invalid();
      const position = options.indexOf(selections[id]);
      if (position === -1 && Object.hasOwn(selections, id)) return invalid();
      return values[Math.max(0, position)];
    }
    const first = sum();
    const second = tokens[i] === "," ? (i++, sum()) : undefined;
    if (tokens[i++] !== ")") invalid();
    if (second !== undefined) {
      if (v === "min") return Math.min(first, second);
      if (v === "max") return Math.max(first, second);
      if (v === "pow") return finite(Math.pow(first, second));
    } else {
      if (v === "sqrt") return Math.sqrt(first);
      if (v === "round") return Math.round(first);
      if (v === "abs") return Math.abs(first);
      if (v === "ceil") return Math.ceil(first);
      if (v === "floor") return Math.floor(first);
    }
    return invalid();
  }
  function operand(): number {
    if (tokens[i] === "-") {
      i++;
      return -operand();
    }
    if (tokens[i] === "+") {
      i++;
      return operand();
    }
    const n = atom();
    return tokens[i] === "^" ? (i++, finite(n ** operand())) : n;
  }
  function product() {
    let n = operand();
    while (tokens[i] === "*" || tokens[i] === "/") {
      const op = tokens[i++];
      n = finite(op === "*" ? n * operand() : n / operand());
    }
    return n;
  }
  function sum() {
    let n = product();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const op = tokens[i++];
      n = finite(op === "+" ? n + product() : n - product());
    }
    return n;
  }
  const n = sum();
  if (i !== tokens.length) invalid();
  return n;
}
export const wantsCalculator = (text: string) =>
  /\b(?:calc(?:ulator|ulater)?s?|estimators?|convert(?:er|or)s?)\b/i.test(text);

// Only route unambiguous commands directly to installed tools. Let the model
// compose requests with extra constraints, outputs or a different purpose.
export function isDirectToolRequest(request: string) {
  const text = request
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/^please\s+/, "")
    .replace(
      /^(?:open|show|start|launch|use|make|create|build|draft) (?:me )?(?:a |an |the )?/,
      "",
    )
    .replace(/^(?:new|empty|blank) /, "");
  return /^(?:form|table|note|checklist|inventory|listening room|simulation|(?:solar system|free fall) simulation|(?:image|thumbnail|design) studio|page reader|e?mail|files|spreadsheet|(?:dual )?video comparison (?:player|tool)|compare (?:my |two |these )?(?:files|documents|videos))$/.test(
    text,
  );
}

const polite = /^(?:(?:can|could|will|would) you\s+)?(?:please\s+)?/i;
const creation =
  /^(?:build|design|make|create|generate|construct|draft|develop|set up|give me|i (?:need|want|would like))\b/i;
export function isCreation(text: string) {
  return creation.test(text.trim().replace(polite, ""));
}

export function refersToSelection(raw: string) {
  const text = raw.trim().replace(polite, "");
  if (/^(?:new|another|separate|different)\b/i.test(text)) return false;
  if (isCreation(text)) {
    if (
      /^(?:make|build|create|design|generate|draft)(?: me)? (?:a|an|another|new|separate|different)\b/i.test(
        text,
      )
    )
      return false;
    return /\b(?:this|these|its|it|above|current|selected|same|instead)\b/i.test(
      text,
    );
  }
  return /^(?:also|now|and|with|without|instead|plus|update|change|add|include|edit|remove|modify|replace|insert|append|rename|reorder|swap|move|simplify|redesign|convert|turn|extend|improve|refine|adjust|rework|switch|rearrange|show me how|explain this|keep|use|put|show|reduce|increase|hide|display)\b|\b(this|here|these|its|it|above|current|selected|same|instead)\b/i.test(
    text,
  );
}

// Explicit operations use on-device engines or a real read connector. A noun
// in a creative brief never selects a ready-made screen.
export function shouldGenerate(raw: string, action: ReturnType<typeof route>) {
  const text = raw.trim().replace(polite, "");
  if (text.startsWith("/")) return true;
  if (["pin", "cancel", "restricted"].includes(action)) return false;
  if (action === "explain") return true;
  if (
    /^(?:import|extract|merge|split|compare (?:my |these |two )?(?:files|documents|videos)|play|read (?:https?|page)|edit (?:a |an )?(?:photo|image))\b/i.test(
      text,
    ) &&
    ["files", "room", "pages", "studio"].includes(action)
  )
    return false;
  if (
    /^(?:find|search|look up|research|fetch|list|show me)\b/i.test(text) &&
    ["jobs", "research", "monid"].includes(action)
  )
    return false;
  if (
    /^(?:open|launch|start)\s/i.test(text) &&
    [
      "room",
      "files",
      "pages",
      "mail",
      "studio",
      "scene",
      "monid",
      "jobs",
      "research",
    ].includes(action) &&
    (isDirectToolRequest(text) ||
      /^(?:open|launch) (?:monid|research|job search)$/i.test(text))
  )
    return false;
  if (/^draft an? e?mail[.!]?$/i.test(text)) return false;
  return true;
}

export function route(raw: string, prior: boolean) {
  const text = raw
    .trim()
    .toLowerCase()
    .replace(/^please\s+/, "")
    .replace(/[.!?]+$/, "");
  if (
    /^(never mind|nevermind|stop|cancel)( (?:it|this|generation|generating))?$/.test(
      text,
    )
  )
    return "cancel";
  if (
    /^(why|what|when|where|which|who|whose|how|explain|tell me about|is|does|do|are|can i|can this|can it)\b/.test(
      text,
    )
  )
    return "explain";
  if (
    /\b(buy|purchase|pay now|send|deploy|bypass|captcha|publish|execute|drive access|system commands?)\b/.test(
      text,
    ) &&
    !/\b(don't send|do not send|draft|preview|without sending)\b/.test(text) &&
    !(
      isCreation(text) &&
      /\b(?:button|interface|app|form|field|label|control|dashboard|simulator|calculator)\b/.test(
        text,
      )
    )
  )
    return "restricted";
  if (
    /^(?:(?:open|show|create|build|make|use|launch) (?:me )?(?:a |the )?)?(?:basic |simple |standard )?calc(?:ulator)?$/.test(
      text,
    ) ||
    (prior &&
      (!wantsCalculator(text) ||
        /\b(?:into|as|to|make|create|build|open|this|that|it) (?:a |an |the )?(?:editable |interactive |reusable )?calculator\b/.test(
          text,
        )) &&
      /\b(that answer|those numbers|the numbers|these numbers|this result|them|this|that|it)\b/.test(
        text,
      ) &&
      /\b(edit\w*|change|adjust|inputs?|tweak|interactive|reuse|calculator)\b/.test(
        text,
      ) &&
      !/\b(for|with|form|tracker|table|budget|chart|new)\b/.test(text))
  )
    return "calculator";
  if (wantsCalculator(text)) return "generate";
  if (isDirectToolRequest(text) && /\bvideos?\b/.test(text)) return "room";
  if (
    /\b(?:build|create|make|design|generate|need|want)\b/.test(text) &&
    /\b(?:tracker|dashboard|planner|tool|app|budget|comparison|interactive|visualizer|widget|quiz|table|spreadsheet|workflow)\b/.test(
      text,
    ) &&
    !/^(?:open|make|create|build) (?:a |an )?(?:blank |empty )?(?:table|spreadsheet)$/.test(
      text,
    )
  )
    return "generate";
  if (
    /\b(admission|application form|form|survey|registration|signup|sign-up|rsvp|questionnaire)\b/.test(
      text,
    )
  )
    return "form";
  if (/\b(ownership|total cost|monthly cost|recurring cost)\b/.test(text))
    return "generate";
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
  if (/\b(3d|gravity|orbit\w*|solar system|pendulum|simulation)\b/.test(text))
    return "scene";
  if (
    /\b(photo\w*|typography|poster|thumbnail|image editor|(?:image|design) studio|color grading|colour grading)\b/.test(
      text,
    )
  )
    return "studio";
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
