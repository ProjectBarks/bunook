const path = require("node:path");

module.exports = {
  mode: "development",
  target: "node",
  devtool: false,
  entry: path.join(__dirname, "src/index.js"),
  output: {
    path: path.join(__dirname, "dist"),
    filename: "main.cjs",
    chunkFilename: "[name].chunk.cjs",
    libraryTarget: "commonjs2"
  },
  optimization: {
    chunkIds: "named",
    moduleIds: "named",
    minimize: false,
    runtimeChunk: false
  }
};
