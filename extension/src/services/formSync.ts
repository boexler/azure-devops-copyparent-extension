import {
  IWorkItemFormService,
  WorkItemTrackingServiceIds
} from "azure-devops-extension-api/WorkItemTracking";
import * as SDK from "azure-devops-extension-sdk";
import { ProjectCopyConfig } from "shared/types";
import { AdoClient } from "./adoClient";
import { buildFormFieldValues, findEpicForWorkItem } from "./syncEngine";

const PARENT_RELATION_FIELD = "System.LinkTypes.Hierarchy-Reverse";
const PARENT_FIELD = "System.Parent";

/** Copies configured epic field values into the active work item form. */
export async function syncFromEpicToForm(
  config: ProjectCopyConfig,
  workItemId: number
): Promise<number> {
  if (!config.enabled || config.selectedFieldReferenceNames.length === 0) {
    return 0;
  }

  const formService = await SDK.getService<IWorkItemFormService>(
    WorkItemTrackingServiceIds.WorkItemFormService
  );

  const hasActiveWorkItem = await formService.hasActiveWorkItem();
  if (!hasActiveWorkItem) {
    return 0;
  }

  const activeId = await formService.getId();
  if (activeId !== workItemId) {
    return 0;
  }

  const client = await AdoClient.create();
  const epic = await findEpicForWorkItem(client, workItemId);

  if (!epic) {
    return 0;
  }

  const workItemTypeField = await formService.getFieldValue("System.WorkItemType");
  const workItemType = String(workItemTypeField ?? "");

  if (workItemType.toLowerCase() === "epic") {
    return 0;
  }

  const currentValues = await formService.getFieldValues(config.selectedFieldReferenceNames);
  const updates = await buildFormFieldValues(
    client,
    epic,
    workItemType,
    currentValues,
    config.selectedFieldReferenceNames
  );

  const fieldNames = Object.keys(updates);
  if (fieldNames.length === 0) {
    return 0;
  }

  await formService.setFieldValues(updates as { [fieldName: string]: Object });
  return fieldNames.length;
}

/** Returns true when the parent link field changed on the work item form. */
export function isParentLinkChanged(changedFields: Record<string, unknown>): boolean {
  return PARENT_RELATION_FIELD in changedFields || PARENT_FIELD in changedFields;
}
