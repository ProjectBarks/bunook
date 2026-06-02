const path = require("node:path");

const nodeConfig = {
  mode: "development",
  target: "node",
  devtool: false,
  entry: path.join(__dirname, "src/index.js"),
  output: {
    path: path.join(__dirname, "dist"),
    filename: "main.cjs",
    chunkFilename: "[name].chunk.cjs",
    library: {
      type: "commonjs2"
    },
    clean: true
  },
  optimization: {
    chunkIds: "named",
    moduleIds: "named",
    minimize: false,
    runtimeChunk: false
  }
};

const webConfig = {
  mode: "development",
  target: "web",
  devtool: false,
  entry: path.join(__dirname, "src/index.js"),
  output: {
    path: path.join(__dirname, "dist-web"),
    filename: "main.js",
    chunkFilename: "[name].chunk.js",
    uniqueName: "bunook_generated_web",
    clean: true
  },
  optimization: {
    chunkIds: "named",
    moduleIds: "named",
    minimize: false,
    runtimeChunk: false
  }
};

module.exports = [nodeConfig, webConfig];
