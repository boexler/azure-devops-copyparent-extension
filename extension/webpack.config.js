const path = require("path");
const CopyWebpackPlugin = require("copy-webpack-plugin");
const HtmlWebpackPlugin = require("html-webpack-plugin");

module.exports = {
  entry: {
    "config-hub/index": "./src/config-hub/index.tsx",
    "work-item-sync/index": "./src/work-item-sync/index.ts"
  },
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "[name].js",
    clean: true
  },
  resolve: {
    extensions: [".ts", ".tsx", ".js"],
    alias: {
      shared: path.resolve(__dirname, "../shared"),
      "azure-devops-extension-sdk": path.resolve(
        __dirname,
        "node_modules/azure-devops-extension-sdk/esm/SDK.min.js"
      )
    }
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: "ts-loader",
        exclude: /node_modules/
      },
      {
        test: /\.scss$/,
        use: ["style-loader", "css-loader", "sass-loader"]
      }
    ]
  },
  plugins: [
    new HtmlWebpackPlugin({
      filename: "config-hub/index.html",
      template: "./src/config-hub/index.html",
      chunks: ["config-hub/index"]
    }),
    new HtmlWebpackPlugin({
      filename: "work-item-sync/index.html",
      template: "./src/work-item-sync/index.html",
      chunks: ["work-item-sync/index"]
    }),
    new CopyWebpackPlugin({
      patterns: [
        { from: "static", to: "static", noErrorOnMissing: true },
        { from: "vss-extension.json", to: "vss-extension.json" },
        { from: "../README.md", to: "README.md" }
      ]
    })
  ],
  devtool: "source-map"
};
