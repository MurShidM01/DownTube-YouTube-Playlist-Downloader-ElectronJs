const path = require("path");
const pkg = require("./package.json");

module.exports = {
  ...pkg.build,
  directories: {
    ...pkg.build.directories,
    output: "release"
  },
  electronDist: path.join(
    __dirname,
    "node_modules",
    "electron",
    "dist"
  )
};
