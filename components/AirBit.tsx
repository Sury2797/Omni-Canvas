"use client";
import React, { lazy, type ComponentType } from "react";
import { useAir } from "./Air";
import { type Effect, effects } from "../lib/effects";
import type { air } from "../lib/air";

// Only pass declared string props. Numeric, array, media and author-specified values stay intact.
export function bitColors(
  name: Effect,
  keys: string[],
  p: ReturnType<typeof air>,
) {
  const role: Record<string, string> = {
    color: effects[name] === "art" ? p.action : p.ink,
    background: p.base,
    backgroundColor: p.base,
    accentColor: p.link,
    inkColor: p.ink,
    textColor: p.ink,
    activeTextColor: p.onAction,
    borderColor: p.controlEdge,
    surfaceColor: p.surface,
    selectionColor: p.selected,
    highlightColor: p.selected,
    trackColor: p.selected,
    activeColor: p.action,
    thumbColor: p.action,
    chipColor: p.base,
    fillColor: p.action,
    checkColor: p.onAction,
    tipColor: p.surface,
    tipTextColor: p.ink,
    idleColor: p.controlEdge,
    trackOnColor: p.action,
    thumbOnColor: p.onAction,
    placeholderColor: p.muted,
    lineColor: p.link,
    errorColor: p.danger,
    doneColor: p.success,
    shineColor: p.link,
    glowColor: p.spark,
    iconColor: p.link,
    buttonColor: p.action,
    buttonTextColor: p.onAction,
    hoverColor: p.link,
    cardColor: p.surface,
    folderColor: p.action,
    strapColor: p.action,
    gridColor: p.controlEdge,
  };
  return Object.fromEntries(
    keys.filter((k) => Object.hasOwn(role, k)).map((k) => [k, role[k]]),
  );
}
export function airBit(
  name: Effect,
  keys: string[],
  load: () => Promise<{ default: unknown }>,
) {
  const View = lazy(
    load as () => Promise<{ default: ComponentType<Record<string, unknown>> }>,
  );
  return function AirBit(props: Record<string, unknown>) {
    const colors = useAir();
    return <View {...bitColors(name, keys, colors)} {...props} />;
  };
}
