// Tests must never send prompts to a configured external provider by default.
import { tsImport } from "tsx/esm/api";
const { formProgram } = await tsImport("../lib/legacyForms.ts", import.meta.url);
export async function fixtureModel(page) {
  const state = {
    output: "",
    unexpected: [],
    hold() {
      const { promise, resolve } = Promise.withResolvers();
      state.barrier = promise;
      return resolve;
    },
  };
  await page.route("**/api/generate", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { models: ["Auto cloud", "Fixture"] } });
    const { text } = route.request().postDataJSON();
    const content =
      state.output ||
      (/^(Make a job application form|Make a satisfaction survey|Create a college admission form)$/.test(
        text,
      )
        ? formProgram(text)
        : "");
    if (!content) {
      state.unexpected.push(text);
      return route.abort();
    }
    const data = JSON.stringify({ choices: [{ delta: { content } }] });
    if (state.barrier) await state.barrier;
    await route
      .fulfill({
        contentType: "text/event-stream",
        body: "data: " + data + "\n\ndata: [DONE]\n\n",
      })
      .catch(() => {});
  });
  return state;
}
export async function selectFixture(page) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.getByLabel("Command", { exact: true }).waitFor();
  await button(/^(Auto cloud|Local)$/).click();
  await button("Fixture").click();
}
