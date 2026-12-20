import { contextIcon } from "../lib/context-icon";

export function AirIcon({ name }: { name: string }) {
  return (
    <svg
      className="air-icon"
      data-icon={name}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      focusable="false"
      aria-hidden="true"
    >
      <use href={"#air-icon-" + name} />
    </svg>
  );
}

export function FieldCaption({
  label,
  kind,
}: {
  label: string;
  kind?: string;
}) {
  return (
    <span className="field-caption">
      <AirIcon name={contextIcon(label, kind)} />
      <span>{label}</span>
    </span>
  );
}
