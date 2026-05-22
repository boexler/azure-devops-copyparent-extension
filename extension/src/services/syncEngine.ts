import {
  AdoClient,
  getWorkItemType,
  valuesEqual
} from "./adoClient";
import { AdoWorkItem, ProjectCopyConfig } from "shared/types";

const recentlyProcessed = new Map<number, number>();
const DEDUP_WINDOW_MS = 5000;

/** Tracks recently processed items to avoid duplicate sync within a short window. */
function markProcessed(workItemId: number): boolean {
  const now = Date.now();
  const previous = recentlyProcessed.get(workItemId);
  recentlyProcessed.set(workItemId, now);

  for (const [id, timestamp] of recentlyProcessed.entries()) {
    if (now - timestamp > DEDUP_WINDOW_MS) {
      recentlyProcessed.delete(id);
    }
  }

  return previous !== undefined && now - previous < DEDUP_WINDOW_MS;
}

/** Builds JSON Patch operations to copy selected epic fields onto a target work item. */
function buildPatchOperations(
  epic: AdoWorkItem,
  target: AdoWorkItem,
  targetFieldNames: Set<string>,
  selectedFields: string[]
): Array<{ op: "add" | "replace"; path: string; value: unknown }> {
  const patch: Array<{ op: "add" | "replace"; path: string; value: unknown }> = [];

  for (const fieldName of selectedFields) {
    if (!targetFieldNames.has(fieldName)) {
      continue;
    }

    if (!(fieldName in epic.fields)) {
      continue;
    }

    const sourceValue = epic.fields[fieldName];
    const targetValue = target.fields[fieldName];

    if (valuesEqual(sourceValue, targetValue)) {
      continue;
    }

    const op = fieldName in target.fields ? "replace" : "add";
    patch.push({
      op,
      path: `/fields/${fieldName}`,
      value: sourceValue
    });
  }

  return patch;
}

/** Copies configured epic fields onto a target work item via REST PATCH. */
async function copyEpicFieldsToTarget(
  client: AdoClient,
  epic: AdoWorkItem,
  targetId: number,
  selectedFields: string[]
): Promise<boolean> {
  const target = await client.getWorkItem(targetId, false);
  const targetType = getWorkItemType(target);
  const targetFieldNames = await client.getWorkItemTypeFields(targetType);
  const patch = buildPatchOperations(epic, target, targetFieldNames, selectedFields);

  if (patch.length === 0) {
    return false;
  }

  markProcessed(targetId);
  await client.updateWorkItem(targetId, patch);
  return true;
}

/** Walks the parent chain until an Epic ancestor is found. */
async function findEpicAncestor(client: AdoClient, startWorkItemId: number): Promise<AdoWorkItem | null> {
  let currentId: number | null = startWorkItemId;
  const visited = new Set<number>();

  while (currentId !== null) {
    if (visited.has(currentId)) {
      return null;
    }
    visited.add(currentId);

    const current = await client.getWorkItem(currentId, true);
    const workItemType = getWorkItemType(current);

    if (workItemType.toLowerCase() === "epic") {
      return current;
    }

    const parentIds = client.getParentIds(current);
    currentId = parentIds[0] ?? null;
  }

  return null;
}

/** Recursively syncs epic field values to all descendant work items. */
export async function syncDescendantsFromEpic(
  client: AdoClient,
  epic: AdoWorkItem,
  selectedFields: string[]
): Promise<number> {
  const queue = [...client.getChildIds(epic)];
  const visited = new Set<number>();
  let updatedCount = 0;

  while (queue.length > 0) {
    const childId = queue.shift();
    if (childId === undefined || visited.has(childId)) {
      continue;
    }
    visited.add(childId);

    const updated = await copyEpicFieldsToTarget(client, epic, childId, selectedFields);
    if (updated) {
      updatedCount += 1;
    }

    const child = await client.getWorkItem(childId, true);
    queue.push(...client.getChildIds(child));
  }

  return updatedCount;
}

/** Syncs epic fields to all descendants after an epic save event. */
export async function syncEpicToDescendants(
  client: AdoClient,
  config: ProjectCopyConfig,
  epicId: number
): Promise<{ action: string; updatedItems: number }> {
  if (!config.enabled || config.selectedFieldReferenceNames.length === 0) {
    return { action: "skipped-disabled-or-empty-config", updatedItems: 0 };
  }

  if (markProcessed(epicId)) {
    return { action: "skipped-dedup", updatedItems: 0 };
  }

  const epic = await client.getWorkItem(epicId, true);
  const workItemType = getWorkItemType(epic);

  if (workItemType.toLowerCase() !== "epic") {
    return { action: "skipped-not-epic", updatedItems: 0 };
  }

  const updatedItems = await syncDescendantsFromEpic(
    client,
    epic,
    config.selectedFieldReferenceNames
  );

  return { action: "epic-to-descendants", updatedItems };
}

/** Finds the epic ancestor for a given work item ID. */
export async function findEpicForWorkItem(
  client: AdoClient,
  workItemId: number
): Promise<AdoWorkItem | null> {
  const workItem = await client.getWorkItem(workItemId, true);
  const workItemType = getWorkItemType(workItem);

  if (workItemType.toLowerCase() === "epic") {
    return workItem;
  }

  return findEpicAncestor(client, workItemId);
}

/** Builds field values to copy from epic onto a form without persisting yet. */
export async function buildFormFieldValues(
  client: AdoClient,
  epic: AdoWorkItem,
  workItemType: string,
  currentFieldValues: Record<string, unknown>,
  selectedFields: string[]
): Promise<Record<string, unknown>> {
  const targetFieldNames = await client.getWorkItemTypeFields(workItemType);
  const updates: Record<string, unknown> = {};

  for (const fieldName of selectedFields) {
    if (!targetFieldNames.has(fieldName)) {
      continue;
    }

    if (!(fieldName in epic.fields)) {
      continue;
    }

    const sourceValue = epic.fields[fieldName];
    const targetValue = currentFieldValues[fieldName];

    if (valuesEqual(sourceValue, targetValue)) {
      continue;
    }

    updates[fieldName] = sourceValue;
  }

  return updates;
}
