import * as SDK from "azure-devops-extension-sdk";
import { WorkItemSyncProvider } from "./WorkItemSyncProvider";

const provider = new WorkItemSyncProvider();

SDK.init().then(() => {
  SDK.register(SDK.getContributionId(), provider);
});
