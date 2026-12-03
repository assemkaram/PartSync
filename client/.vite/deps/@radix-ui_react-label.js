"use client";
import {
  Primitive
} from "./chunk-672DBVMC.js";
import "./chunk-O6E5U6PV.js";
import "./chunk-EZGKFYQC.js";
import {
  require_jsx_runtime
} from "./chunk-D6V7SGTB.js";
import {
  require_react
} from "./chunk-5VKIP5V5.js";
import {
  __toESM
} from "./chunk-WOOG5QLI.js";

// ../node_modules/.pnpm/@radix-ui+react-label@2.1.17_@types+react-dom@18.3.7_@types+react@18.3.31__@types+react@18.3._pmz7nfsnzowkn6znwoyafhgawe/node_modules/@radix-ui/react-label/dist/index.mjs
var React = __toESM(require_react(), 1);
var import_jsx_runtime = __toESM(require_jsx_runtime(), 1);
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var Label = React.forwardRef(
  __name(function Label2(props, forwardedRef) {
    return (0, import_jsx_runtime.jsx)(
      Primitive.label,
      {
        ...props,
        ref: forwardedRef,
        onMouseDown: (event) => {
          var _a;
          const target = event.target;
          if (target.closest("button, input, select, textarea")) return;
          (_a = props.onMouseDown) == null ? void 0 : _a.call(props, event);
          if (!event.defaultPrevented && event.detail > 1) event.preventDefault();
        }
      }
    );
  }, "Label")
);
export {
  Label,
  Label as Root
};
//# sourceMappingURL=@radix-ui_react-label.js.map
