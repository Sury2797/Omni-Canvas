import { useState } from "react";
import {
  personalIssue,
  personalModels,
  personalProviders,
  type Personal,
} from "../lib/personal";
import ui from "./ProviderSettings.module.css";

export function ProviderIcon({ name }: { name: string }) {
  const provider = name.replace(/^My /, "");
  const icon =
    provider === "Auto cloud"
      ? "cloud"
      : (personalProviders.find((n) => n === provider)?.toLowerCase() ??
        "ollama");
  return (
    <span
      aria-hidden="true"
      data-provider={icon}
      className={ui.icon}
      style={
        { "--logo": "url(/providers/" + icon + ".svg)" } as React.CSSProperties
      }
    />
  );
}

export function ProviderSettings({
  current,
  onChange,
}: {
  current?: Personal;
  onChange: (next?: Personal) => void;
}) {
  const [provider, setProvider] = useState<Personal["provider"]>(
    current?.provider ?? "Gemini",
  );
  const [model, setModel] = useState(current?.model ?? personalModels.Gemini);
  const [error, setError] = useState("");
  return (
    <details className={ui.panel}>
      <summary>
        Bring your own key (BYOK){current && " · " + current.provider}
      </summary>
      <div className={ui.content}>
        {current && (
          <button type="button" onClick={() => onChange()}>
            Forget key and switch to Local
          </button>
        )}
        <small>
          One provider per tab. Reload or sign out to clear the key. OmniCanvas
          forwards it through this server to the selected provider with your
          prompt and selected layout. No automatic fallback or repair.
        </small>
        <form
          key={provider}
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const next = {
              provider,
              model: model.trim(),
              key: String(new FormData(form).get("credential") ?? "").trim(),
            };
            const issue = personalIssue(next);
            setError(issue);
            if (!issue) {
              form.reset();
              onChange(next);
            }
          }}
        >
          <label>
            Provider
            <div className={ui.row}>
              <ProviderIcon name={provider} />
              <select
                value={provider}
                onChange={(e) => {
                  const next = personalProviders.find(
                    (p) => p === e.target.value,
                  );
                  if (next) {
                    setProvider(next);
                    setModel(personalModels[next]);
                    setError("");
                  }
                }}
              >
                {personalProviders.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </div>
          </label>
          <label>
            Model ID
            <input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              required
              maxLength={128}
              placeholder="Enter a provider model ID"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <label>
            API key
            <input
              type="password"
              name="credential"
              autoComplete="off"
              required
              maxLength={512}
              placeholder="Paste a key for this tab"
            />
          </label>
          <label className={ui.consent}>
            <input required type="checkbox" />I verified a free or credit-only
            account with paid billing disabled. Provider and free plan limits apply.
          </label>
          {error && <small role="alert">{error}</small>}
          <button type="submit">Use my {provider} key</button>
        </form>
      </div>
    </details>
  );
}
