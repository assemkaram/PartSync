import {
  Primitive
} from "./chunk-672DBVMC.js";
import {
  require_jsx_runtime
} from "./chunk-D6V7SGTB.js";
import {
  require_react
} from "./chunk-5VKIP5V5.js";
import {
  __toESM
} from "./chunk-WOOG5QLI.js";

// ../node_modules/.pnpm/@radix-ui+react-visually-hidden@1.2.13_@types+react-dom@18.3.7_@types+react@18.3.31__@types+r_7yyfptjpifyqng4pcgixbghqbi/node_modules/@radix-ui/react-visually-hidden/dist/index.mjs
var React = __toESM(require_react(), 1);
var import_jsx_runtime = __toESM(require_jsx_runtime(), 1);
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var VISUALLY_HIDDEN_STYLES = Object.freeze({
  // See: https://github.com/twbs/bootstrap/blob/main/scss/mixins/_visually-hidden.scss
  position: "absolute",
  border: 0,
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: "hidden",
  clip: "rect(0, 0, 0, 0)",
  whiteSpace: "nowrap",
  wordWrap: "normal"
});
var VisuallyHidden = React.forwardRef(
  __name(function VisuallyHidden2(props, forwardedRef) {
    return (0, import_jsx_runtime.jsx)(
      Primitive.span,
      {
        ...props,
        ref: forwardedRef,
        style: { ...VISUALLY_HIDDEN_STYLES, ...props.style }
      }
    );
  }, "VisuallyHidden")
);

export {
  VISUALLY_HIDDEN_STYLES,
  VisuallyHidden
};
//# sourceMappingURL=chunk-HHGRBC3H.js.map
