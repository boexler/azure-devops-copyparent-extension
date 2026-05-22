import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { AdoClient } from "../lib/adoClient.js";
import { loadProjectConfig } from "../lib/configLoader.js";
import { processWorkItemEvent } from "../lib/syncEngine.js";
import { WorkItemUpdatedPayload } from "../../../shared/types.js";

function validateSecret(request: HttpRequest): boolean {
  const expectedSecret = process.env.WEBHOOK_SECRET;
  if (!expectedSecret) {
    return true;
  }

  const providedSecret = request.headers.get("x-copy-parent-secret");
  return providedSecret === expectedSecret;
}

function extractWorkItemId(payload: WorkItemUpdatedPayload): number | null {
  if (payload.resource?.workItemId) {
    return payload.resource.workItemId;
  }

  if (payload.resource?.id) {
    return payload.resource.id;
  }

  return null;
}

export async function webhookHandler(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  if (request.method === "GET") {
    return {
      status: 200,
      jsonBody: { status: "ok", service: "copy-parent-fields-webhook" }
    };
  }

  if (!validateSecret(request)) {
    context.warn("Webhook abgelehnt: ungültiges Secret.");
    return { status: 401, jsonBody: { error: "Unauthorized" } };
  }

  let payload: WorkItemUpdatedPayload;
  try {
    payload = (await request.json()) as WorkItemUpdatedPayload;
  } catch {
    return { status: 400, jsonBody: { error: "Ungültiger JSON-Body" } };
  }

  const supportedEvents = new Set(["workitem.created", "workitem.updated"]);
  if (!supportedEvents.has(payload.eventType)) {
    return {
      status: 200,
      jsonBody: { action: "ignored-unsupported-event", eventType: payload.eventType }
    };
  }

  const workItemId = extractWorkItemId(payload);
  const projectId = payload.resourceContainers?.project?.id;
  const projectName = payload.resourceContainers?.project?.name;
  const collectionBaseUrl = payload.resourceContainers?.collection?.baseUrl;

  if (!workItemId || !projectId || !projectName || !collectionBaseUrl) {
    return {
      status: 400,
      jsonBody: { error: "Webhook-Payload unvollständig (workItemId/project/collection fehlt)." }
    };
  }

  try {
    const config = await loadProjectConfig(collectionBaseUrl, projectId);
    const client = new AdoClient(collectionBaseUrl, projectName);
    const result = await processWorkItemEvent(client, config, workItemId);

    context.log(
      `Work item ${workItemId}: ${result.action}, updatedItems=${result.updatedItems}`
    );

    return {
      status: 200,
      jsonBody: {
        workItemId,
        ...result
      }
    };
  } catch (error) {
    context.error("Sync fehlgeschlagen", error);
    return {
      status: 500,
      jsonBody: {
        error: error instanceof Error ? error.message : String(error)
      }
    };
  }
}

app.http("webhook", {
  methods: ["GET", "POST"],
  authLevel: "anonymous",
  handler: webhookHandler
});
