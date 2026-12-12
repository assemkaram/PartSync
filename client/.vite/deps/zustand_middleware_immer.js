import {
  produce
} from "./chunk-V6WXFQOK.js";
import "./chunk-WOOG5QLI.js";

// ../node_modules/.pnpm/zustand@5.0.16_@types+react_968aa4b14b1368e0d111597562276d29/node_modules/zustand/esm/middleware/immer.mjs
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
