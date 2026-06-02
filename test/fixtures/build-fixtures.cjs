const path = require("node:path");
const webpack5 = require("webpack");
const webpack4 = require("webpack4");

const webpack5Config = require("./webpack5/webpack.config.cjs");
const webpack4Config = require("./webpack4/webpack.config.cjs");

async function build(compilerFactory, config) {
  const compiler = compilerFactory(config);
  const stats = await new Promise((resolve, reject) => {
    compiler.run((error, result) => {
      compiler.close?.(() => undefined);
      if (error) {
        reject(error);
        return;
      }

      resolve(result);
    });
  });

  if (stats.hasErrors()) {
    throw new Error(stats.toString({ all: false, errors: true }));
  }
}

async function main() {
  await build(webpack5, webpack5Config);
  await build(webpack4, webpack4Config);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
