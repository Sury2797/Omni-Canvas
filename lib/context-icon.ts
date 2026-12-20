// Use schema metadata only. Never infer imagery from entered values or model markup.
const topics: [RegExp, string][] = [
  [/\b(theme|appearance|colou?rs?|palette)\b/, "palette"],
  [/\b(e ?mail|inbox|recipient)\b/, "mail"],
  [/\b(phone|mobile|telephone|tel)\b/, "phone"],
  [/\b(percentage|discount|interest|tax rate|exchange rate)\b/, "percent"],
  [/\b(website|url|link|domain)\b/, "link"],
  [/\b(company|business|organi[sz]ation|employer|school)\b/, "building-2"],
  [
    /\b(address|location|city|country|destination|postal|zip code)\b/,
    "map-pin",
  ],
  [/\b(date|birthday|dob|deadline|calendar|day|month|year)\b/, "calendar-days"],
  [/\b(time|duration|hours?|minutes?)\b/, "clock"],
  [
    /\b(budget|cost|price|amount|income|salary|expenses?|tax|currency|balance|payment)\b/,
    "wallet",
  ],
  [/\b(booking|appointment|schedule|event|reservation)\b/, "calendar-days"],
  [/\b(trip|travel|flight|itinerary|airport)\b/, "plane"],
  [/\b(workout|exercise|fitness|reps)\b/, "dumbbell"],
  [/\b(recipe|meal|food|nutrition|diet)\b/, "utensils"],
  [/\b(music|song|artist|playlist|audio)\b/, "music"],
  [/\b(weather|temperature|forecast)\b/, "cloud-sun"],
  [/\b(course|lesson|study|class|education)\b/, "graduation-cap"],
  [/\b(chart|graph|analytics|statistics)\b/, "chart-column"],
  [/\b(survey|questionnaire|poll)\b/, "clipboard-list"],
  [/\b(team|people|members|guests|participants|group)\b/, "users"],
  [
    /\b(person|contact|user|owner|assignee|customer|client|student|author|attendee|full name|first name|last name|surname|username|profile)\b|^name$/,
    "user",
  ],
  [/\b(job|role|position|occupation|career)\b/, "briefcase-business"],
  [/\b(score|rating|satisfaction|rate your|stars?)\b/, "star"],
  [
    /\b(notes?|comments?|feedback|message|description|details)\b/,
    "message-square",
  ],
  [/\b(search|query|keywords?)\b/, "search"],
  [/\b(status|progress|stage)\b/, "activity"],
  [/\b(priority|importance)\b/, "flag"],
  [/\b(language|locale|translation)\b/, "languages"],
  [/\b(password|private|privacy|security)\b/, "lock"],
  [/\b(code|pin|otp)\b/, "key-round"],
  [/\b(images?|photo|picture)\b/, "image"],
  [/\b(file|upload|attachment|document|resume)\b/, "paperclip"],
  [/\b(weight|height|width|length|depth|distance|size)\b/, "ruler"],
  [/\b(product|inventory|stock|package)\b/, "package"],
  [/\b(category|tags?|labels?)\b/, "tag"],
  [/\b(tasks?|checklist|todo)\b/, "list-checks"],
  [/\b(reference|ref|id|identifier|quantity|count|number)\b/, "hash"],
];

const kinds = new Map([
  ["choice", "list-filter"],
  ["number", "hash"],
  ["integer", "hash"],
  ["long", "file-text"],
  ["checkbox", "square-check"],
  ["file", "paperclip"],
  ["formula", "calculator"],
  ["array", "list"],
  ["object", "braces"],
  ["generated", "panel-top"],
]);

export function contextIcon(label: string, kind = "text") {
  if (kind === "email") return "mail";
  if (kind === "date") return "calendar-days";
  if (kind === "file") return "paperclip";
  if (kind === "generated" && /\bcalculator\b/i.test(label))
    return "calculator";
  const words = label
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return (
    topics.find(([match]) => match.test(words))?.[1] ??
    kinds.get(kind) ??
    "type"
  );
}

export const symbolNames = [
  ...new Set([
    ...topics.map(([, name]) => name),
    ...kinds.values(),
    "type",
    "eye",
    "settings-2",
    "keyboard",
    "download",
    "history",
    "rows-3",
    "cloud-upload",
    "log-out",
    "folder-open",
    "layers",
    "share-2",
    "panel-top",
    "cpu",
    "layout-grid",
    "sliders-horizontal",
    "cloud",
  ]),
];
