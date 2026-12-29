import { createRoot } from "react-dom/client";

import { App } from "./ui/App";

import "./ui/style.css";

// Phones that stayed on iOS 16 and early 17 do not have this one yet.
Map.groupBy ??= <K, T>(list: Iterable<T>, by: (v: T, i: number) => K) => {
  const out = new Map<K, T[]>();
  let i = 0;
  for (const v of list) {
    const k = by(v, i++),
      all = out.get(k);
    if (all) all.push(v);
    else out.set(k, [v]);
  }
  return out;
};

createRoot(document.getElementById("root")!).render(<App />);
