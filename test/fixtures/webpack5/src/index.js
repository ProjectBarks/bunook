export const namedValue = "loaded-from-generated-webpack";

export default {
  defaultLike: true
};

export const cssModule = {
  button: "button_hash",
  root: "root_hash"
};

export function searchableFunction() {
  return "generated-source-marker";
}

export function loadDynamic() {
  return import("./dynamic.js");
}
