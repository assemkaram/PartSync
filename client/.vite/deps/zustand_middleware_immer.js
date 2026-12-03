import {
  produce
} from "./chunk-V6WXFQOK.js";
import "./chunk-WOOG5QLI.js";

// ../node_modules/.pnpm/zustand@5.0.16_@types+react@18.3.31_immer@10.2.0_react@18.3.1_use-sync-external-store@1.7.0_react@18.3.1_/node_modules/zustand/esm/middleware/immer.mjs
var immerImpl = (initializer) => (set, get, store) => {
  store.setState = (updater, replace, ...args) => {
    const nextState = typeof updater === "function" ? produce(updater) : updater;
    return set(nextState, replace, ...args);
  };
  return initializer(store.setState, get, store);
};
var immer = immerImpl;
export {
  immer
};
//# sourceMappingURL=zustand_middleware_immer.js.map
