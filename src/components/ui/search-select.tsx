"use client";

import { Combobox } from "@base-ui/react/combobox";
import { useEffect, useId, useRef, useState } from "react";

type Option = { value: string; label: string; group?: string };
type Group = { value: string; items: Option[] };

export function zoneOptions(zones: readonly string[]): Option[] {
  return [...new Set(zones)].sort().map(value => ({ value, label: value,
    group: value.includes("/") ? value.split("/")[0] : "Universal time" }));
}

export function SearchSelect({ label, options, name, value, defaultValue, onChange }: {
  label: string; options: Option[]; name?: string; value?: string; defaultValue?: string; onChange?: (value: string) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [choice, setChoice] = useState(defaultValue);
  const selected = options.find(o => o.value === (value ?? choice)) ?? options[0] ?? null;
  const groups = new Map<string, Option[]>();
  for (const option of options) {
    const group = option.group ?? "";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(option);
  }
  const items = Array.from(groups, ([value, items]) => ({ value, items }));
  useEffect(() => {
    const form = trigger.current?.form;
    const reset = () => setChoice(defaultValue);
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [defaultValue]);

  return <div className="choice-field"><label htmlFor={id}>{label}</label>
    <Combobox.Root<Option> items={items} value={selected} name={name} autoHighlight disabled={!options.length}
      isItemEqualToValue={(a, b) => a.value === b.value}
      onValueChange={item => { if (item) { setChoice(item.value); onChange?.(item.value); } }}>
      <Combobox.Trigger ref={trigger} id={id} aria-label={label} className="choice-trigger">
        <span>{selected?.label ?? "No options available"}</span><span className="choice-chevron" aria-hidden="true" />
      </Combobox.Trigger>
      <Combobox.Portal><Combobox.Positioner sideOffset={4} className="choice-positioner">
        <Combobox.Popup className="choice-popup" initialFocus={search}>
          <div className="choice-search"><span aria-hidden="true" className="choice-lens" />
            <Combobox.Input ref={search} aria-label={"Search " + label.toLowerCase()} placeholder={"Search " + label.toLowerCase() + "…"} /></div>
          <Combobox.Empty className="choice-empty">No matching options.</Combobox.Empty>
          <Combobox.List className="choice-list">{(group: Group) => <Combobox.Group key={group.value} items={group.items}>
            {group.value && <Combobox.GroupLabel className="choice-group">{group.value}</Combobox.GroupLabel>}
            <Combobox.Collection>{(item: Option) => <Combobox.Item key={item.value} value={item} className="choice-item">
              {item.label}<Combobox.ItemIndicator aria-hidden="true">✓</Combobox.ItemIndicator>
            </Combobox.Item>}</Combobox.Collection>
          </Combobox.Group>}</Combobox.List>
        </Combobox.Popup>
      </Combobox.Positioner></Combobox.Portal>
    </Combobox.Root>
  </div>;
}
