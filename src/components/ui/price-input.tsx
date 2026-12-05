"use client";

export function priceMinor(data: FormData) {
  return Math.round(Number(String(data.get("price")).replaceAll(",", "")) * 100);
}

export function PriceInput({ positive = false }: { positive?: boolean }) {
  return <input name="price" type="text" inputMode="decimal" placeholder="0.00" required onChange={event => {
    const input = event.currentTarget;
    const raw = input.value.replaceAll(",", "");
    if (!/^\d*(?:\.\d{0,2})?$/.test(raw) || raw === "." || Number(raw) > 21474836.47 || (positive && Number(raw) <= 0)) {
      input.setCustomValidity("Enter " + (positive ? "a positive price" : "a price") + " up to 21,474,836.47 with up to two decimal places.");
      return;
    }
    input.setCustomValidity("");
    const offset = input.value.slice(0, input.selectionStart ?? input.value.length).replaceAll(",", "").length;
    const [whole, fraction] = raw.split(".");
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    input.value = fraction === undefined ? grouped : grouped + "." + fraction;
    let caret = 0, digits = 0;
    while (caret < input.value.length && digits < offset) {
      if (input.value[caret++] !== ",") digits++;
    }
    input.setSelectionRange(caret, caret);
  }} />;
}
