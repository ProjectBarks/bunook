export const webpack4NamedValue = "loaded-from-generated-webpack-4";

export const webpack4CssModule = {
  button: "button_hash4",
  root: "root_hash4"
};

export function webpack4SearchableFunction() {
  return "generated-webpack-4-source-marker";
}

export function loadWebpack4Dynamic() {
  return import("./dynamic.js");
}
