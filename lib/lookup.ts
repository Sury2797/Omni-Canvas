import { z } from "zod";
import type { lookupSchema } from "./program";
export type Lookup = z.infer<typeof lookupSchema>;
export const sources = {
  videos: "Internet Archive",
  links: "Wikipedia",
  weather: "Open-Meteo",
  github: "GitHub",
  papers: "Crossref",
  rates: "Frankfurter",
  youtube: "YouTube",
} as const;
export type Hit = {
  title: string;
  url: string;
  detail?: string;
  player?: string;
};
export function lookupCommand(text: string): Lookup | undefined {
  const direct = text.match(
    /^\/(videos|links|weather|github|papers|rates|youtube)\s+(.+)$/i,
  );
  const request = text.match(
    /^(?:(?:please )?(?:find|show(?: me)?|fetch|get|search(?: for)?|look up|what(?:'s| is)) (?:the )?)?(?:current |live )?(youtube videos?|videos?|links|weather|github (?:repositories|repos)|papers|exchange rates) (?:on |about |for |in |near |of )?(.+?)\??$/i,
  );
  const match = direct || request;
  if (!match) return;
  const name = match[1].toLowerCase().split(" ")[0];
  const source = (
    name === "video" ? "videos" : name === "exchange" ? "rates" : name
  ) as Lookup["source"];
  const query = match[2].trim();
  if (
    query.length < 2 ||
    query.length > 120 ||
    (!direct &&
      (/\b(?:and (?:add|build|show|create)|dashboard|widget|panel|tracker|player|comparison)\b/i.test(
        query,
      ) ||
        /https?:/i.test(query)))
  )
    return;
  return { source, query, label: sources[source] + " · " + query.slice(0, 80) };
}
const str = z.string();
const number = z.number();
export async function lookupPublic(
  source: Lookup["source"],
  query: string,
  signal: AbortSignal,
): Promise<Hit[]> {
  const q = encodeURIComponent(query.trim());
  async function read(url: string) {
    const response = await fetch(url, {
      signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
    });
    if (!response.ok) throw Error(String(response.status));
    return response.json() as Promise<unknown>;
  }
  switch (source) {
    case "videos": {
      const terms = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 10);
      if (!terms) return [];
      const filter =
        "mediatype:movies AND title:(" +
        terms.map((t) => '"' + t + '"').join(" AND ") +
        ") AND NOT access-restricted-item:true";
      const data = await read(
        "https://archive.org/advancedsearch.php?q=" +
          encodeURIComponent(filter) +
          "&fl[]=identifier&fl[]=title&sort[]=downloads+desc&rows=8&output=json",
      );
      return z
        .object({
          response: z.object({
            docs: z.array(z.object({ title: str, identifier: str })),
          }),
        })
        .parse(data)
        .response.docs.filter(
          (d) =>
            /^[\w.-]{2,150}$/.test(d.identifier) &&
            !d.identifier.startsWith("."),
        )
        .map((d) => ({
          title: d.title,
          url: "https://archive.org/details/" + d.identifier,
          player: "https://archive.org/embed/" + d.identifier,
        }));
    }
    case "links": {
      const data = await read(
        "https://en.wikipedia.org/w/api.php?action=opensearch&format=json&origin=*&limit=8&search=" +
          q,
      );
      const [, titles] = z
        .tuple([str, z.array(str), z.unknown(), z.unknown()])
        .parse(data);
      return titles.map((title) => ({
        title,
        url:
          "https://en.wikipedia.org/wiki/" +
          encodeURIComponent(title.replaceAll(" ", "_")),
      }));
    }
    case "papers": {
      const data = await read(
        "https://api.crossref.org/works?rows=8&select=DOI,title&query.bibliographic=" +
          q,
      );
      return z
        .object({
          message: z.object({
            items: z.array(
              z.object({ title: z.array(str).optional(), DOI: str }),
            ),
          }),
        })
        .parse(data)
        .message.items.flatMap((d) =>
          d.title?.[0]
            ? [
                {
                  title: d.title[0],
                  url:
                    "https://doi.org/" +
                    d.DOI.split("/").map(encodeURIComponent).join("/"),
                },
              ]
            : [],
        );
    }
    case "github": {
      const data = await read(
        "https://api.github.com/search/repositories?per_page=8&q=" + q,
      );
      return z
        .object({
          items: z.array(
            z.object({
              full_name: str,
              stargazers_count: number,
              description: str.nullable(),
            }),
          ),
        })
        .parse(data)
        .items.map((d) => ({
          title: d.full_name,
          url:
            "https://github.com/" +
            d.full_name.split("/").map(encodeURIComponent).join("/"),
          detail:
            d.stargazers_count.toLocaleString() +
            " stars · " +
            (d.description ?? "").slice(0, 140),
        }));
    }
    case "weather": {
      const geo = await read(
        "https://geocoding-api.open-meteo.com/v1/search?count=1&name=" + q,
      );
      const city = z
        .object({
          results: z
            .array(
              z.object({
                name: str,
                country: str.optional(),
                latitude: number,
                longitude: number,
              }),
            )
            .optional(),
        })
        .parse(geo).results?.[0];
      if (!city) return [];
      const coords =
        "latitude=" + city.latitude + "&longitude=" + city.longitude;
      const data = await read(
        "https://api.open-meteo.com/v1/forecast?" +
          coords +
          "&current=temperature_2m,wind_speed_10m,relative_humidity_2m&timezone=auto",
      );
      const { current: c } = z
        .object({
          current: z.object({
            time: str,
            temperature_2m: number,
            wind_speed_10m: number,
            relative_humidity_2m: number,
          }),
        })
        .parse(data);
      return [
        {
          title:
            [city.name, city.country].filter(Boolean).join(", ") +
            " · " +
            c.temperature_2m +
            " °C",
          detail:
            c.time.replace("T", " ") +
            " local · " +
            c.relative_humidity_2m +
            "% humidity · " +
            c.wind_speed_10m +
            " km/h wind",
          url: "https://open-meteo.com/en/docs?" + coords,
        },
      ];
    }
    case "rates": {
      if (!/^[a-z]{3}$/i.test(query)) return [];
      const data = await read(
        "https://api.frankfurter.dev/v1/latest?base=" + query.toUpperCase(),
      );
      const { date, base, rates } = z
        .object({ date: str, base: str, rates: z.record(str, number) })
        .parse(data);
      return Object.entries(rates).map(([code, n]) => ({
        title: "1 " + base + " = " + n + " " + code,
        detail: date,
        url: "https://frankfurter.dev/",
      }));
    }
    case "youtube":
      return [
        {
          title: "Search YouTube for " + query,
          url: "https://www.youtube.com/results?search_query=" + q,
        },
      ];
  }
}
