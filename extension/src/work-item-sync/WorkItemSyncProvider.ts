import {
  IWorkItemChangedArgs,
  IWorkItemFieldChangedArgs,
  IWorkItemLoadedArgs,
  IWorkItemNotificationListener
} from "azure-devops-extension-api/WorkItemTracking";
import { loadProjectConfig } from "../services/configStorage";
import { isParentLinkChanged, syncFromEpicToForm } from "../services/formSync";
import { AdoClient, getWorkItemType } from "../services/adoClient";
import { syncEpicToDescendants } from "../services/syncEngine";

/** Handles work item form events to sync epic fields in the browser. */
export class WorkItemSyncProvider implements IWorkItemNotificationListener {
  /** Copies epic fields into the form when a non-epic work item is opened. */
  onLoaded(workItemLoadedArgs: IWorkItemLoadedArgs): void {
    if (workItemLoadedArgs.isReadOnly) {
      return;
    }

    void this.runChildFormSync(workItemLoadedArgs.id);
  }

  /** Re-syncs when the parent link changes on the work item form. */
  onFieldChanged(fieldChangedArgs: IWorkItemFieldChangedArgs): void {
    if (!isParentLinkChanged(fieldChangedArgs.changedFields)) {
      return;
    }

    void this.runChildFormSync(fieldChangedArgs.id);
  }

  /** Propagates epic field changes to all descendants after save. */
  onSaved(savedEventArgs: IWorkItemChangedArgs): void {
    void this.runEpicDescendantSync(savedEventArgs.id);
  }

  onRefreshed(_refreshEventArgs: IWorkItemChangedArgs): void {
    // No action required on refresh.
  }

  onReset(_undoEventArgs: IWorkItemChangedArgs): void {
    // No action required on reset.
  }

  onUnloaded(_unloadedEventArgs: IWorkItemChangedArgs): void {
    // No action required on unload.
  }

  /** Loads config and syncs epic values into the active child form. */
  private async runChildFormSync(workItemId: number): Promise<void> {
    try {
      const config = await loadProjectConfig();
      await syncFromEpicToForm(config, workItemId);
    } catch (error) {
      console.warn("[CopyParentFields] Form-Sync fehlgeschlagen:", error);
    }
  }

  /** Loads config and syncs epic values to all descendant work items via REST. */
  private async runEpicDescendantSync(workItemId: number): Promise<void> {
    try {
      const config = await loadProjectConfig();
      if (!config.enabled || config.selectedFieldReferenceNames.length === 0) {
        return;
      }

      const client = await AdoClient.create();
      const workItem = await client.getWorkItem(workItemId, false);
      const workItemType = getWorkItemType(workItem);

      if (workItemType.toLowerCase() !== "epic") {
        return;
      }

      const result = await syncEpicToDescendants(client, config, workItemId);
      console.info(
        `[CopyParentFields] Epic ${workItemId}: ${result.action}, updatedItems=${result.updatedItems}`
      );
    } catch (error) {
      console.warn("[CopyParentFields] Epic-Descendant-Sync fehlgeschlagen:", error);
    }
  }
}
