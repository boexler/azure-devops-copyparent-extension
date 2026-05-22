import {
  AdoClient,
  getWorkItemType,
  valuesEqual
} from "./adoClient.js";
import { AdoWorkItem, ProjectCopyConfig } from "../../../shared/types.js";

const recentlyProcessed = new Map<number, number>();
const DEDUP_WINDOW_MS = 5000;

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

async function syncDescendantsFromEpic(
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

export async function processWorkItemEvent(
  client: AdoClient,
  config: ProjectCopyConfig,
  workItemId: number
): Promise<{ action: string; updatedItems: number }> {
  if (!config.enabled || config.selectedFieldReferenceNames.length === 0) {
    return { action: "skipped-disabled-or-empty-config", updatedItems: 0 };
  }

  if (markProcessed(workItemId)) {
    return { action: "skipped-dedup", updatedItems: 0 };
  }

  const workItem = await client.getWorkItem(workItemId, true);
  const workItemType = getWorkItemType(workItem);

  if (workItemType.toLowerCase() === "epic") {
    const updatedItems = await syncDescendantsFromEpic(
      client,
      workItem,
      config.selectedFieldReferenceNames
    );
    return { action: "epic-to-descendants", updatedItems };
  }

  const epic = await findEpicAncestor(client, workItemId);
  if (!epic) {
    return { action: "skipped-no-epic-ancestor", updatedItems: 0 };
  }

  const updated = await copyEpicFieldsToTarget(
    client,
    epic,
    workItemId,
    config.selectedFieldReferenceNames
  );

  return {
    action: "ancestor-epic-to-item",
    updatedItems: updated ? 1 : 0
  };
}
