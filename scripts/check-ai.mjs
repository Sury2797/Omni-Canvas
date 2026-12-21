import nextEnv from "@next/env";
import { providers } from "../lib/cloudRouter.ts";

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const origin = "http://127.0.0.1:3211";
const live = process.argv.includes("--live");
const routes = providers();
const fail = (message) => {
  process.exitCode = 1;
  console.error(message);
};

async function inspect(route) {
  const { name, model, key, url } = route;
  const path = name === "OpenRouter" ? "/key" : "/models";
  const auth = await fetch(url.replace("/chat/completions", path), {
    headers: { Authorization: "Bearer " + key },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!auth.ok) return fail(name + " key check HTTP " + auth.status);
  const { data } = await auth.json();
  if (
    name === "OpenRouter"
      ? !data?.label
      : !data?.some(({ id }) => id === model || id === "models/" + model)
  )
    return fail(name + " key or model unavailable");
  console.log(name, "metadata OK");
  if (!live || name === "Nebius") return;
  const response = await fetch(origin + "/api/generate", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    redirect: "error",
    body: JSON.stringify({
      model: name,
      text: "Create a simple form with one required text field labeled Project.",
      base: "",
    }),
    signal: AbortSignal.timeout(125000),
  });
  if (!response.ok) return fail(name + " generation HTTP " + response.status);
  const stream = await response.text();
  let output = "";
  let selected = "";
  let complete = false;
  for (const line of stream.split("\n")) {
    if (!line.startsWith("data: ")) continue;
    if (line.trim() === "data: [DONE]") {
      complete = true;
      break;
    }
    const event = JSON.parse(line.slice(6));
    if (event.error) {
      const reason = [
        "quota",
        "access",
        "unavailable",
        "refused",
        "interrupted",
      ].includes(event.error)
        ? event.error
        : "invalid output";
      return fail(name + " generation failed (" + reason + ")");
    }
    if (event.omniRoute) {
      selected = event.omniRoute;
      output = "";
    }
    output += event.choices?.[0]?.delta?.content ?? "";
  }
  if (!complete || selected !== name || !/project/i.test(output))
    return fail(name + " generation incomplete or missing the requested field");
  console.log(name, "generation OK");
}

try {
  const res = await fetch(origin + "/api/generate", {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw Error();
  const { models, cloud } = await res.json();
  if (
    !routes.length ||
    JSON.stringify(cloud) !== JSON.stringify(routes.map((r) => r.name)) ||
    models.includes("Auto cloud") !== routes.some((r) => r.name !== "Nebius")
  ) {
    fail(
      "Check .env.local and restart the local build. No cloud routes or configuration mismatch.",
    );
  } else {
    console.log(
      "Local model discovery OK. Ollama models:",
      models.filter((n) => !cloud.includes(n) && n !== "Auto cloud").length,
    );
    await Promise.all(
      routes.map((r) =>
        inspect(r).catch(() => fail(r.name + " network or response error")),
      ),
    );
  }
} catch {
  fail("Local API unreachable. Run npm run start:local on port 3211.");
}
