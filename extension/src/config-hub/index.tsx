import * as React from "react";
import * as ReactDOM from "react-dom";
import * as SDK from "azure-devops-extension-sdk";
import { ConfigHub } from "./ConfigHub";
import "./config-hub.scss";

SDK.init().then(() => {
  SDK.ready().then(() => {
    const root = document.getElementById("root");
    if (root) {
      ReactDOM.render(<ConfigHub />, root);
    }
  });
});
