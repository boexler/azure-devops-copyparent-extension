export interface EpicFieldDefinition {
  referenceName: string;
  name: string;
  type: string;
  readOnly: boolean;
  customization?: "system" | "inherited" | "custom";
}

export interface ProjectCopyConfig {
  /** Referenznamen der Epic-Felder, die kopiert werden sollen */
  selectedFieldReferenceNames: string[];
  /** Extension aktiv */
  enabled: boolean;
  /** Zeitstempel der letzten Speicherung */
  updatedAt?: string;
}

export interface AdoWorkItem {
  id: number;
  fields: Record<string, unknown>;
  relations?: Array<{
    rel: string;
    url: string;
    attributes?: { name?: string };
  }>;
}

export const CONFIG_DOCUMENT_ID = "copy-parent-config";
export const EXTENSION_PUBLISHER = "boexler";
export const EXTENSION_ID = "copy-parent-fields";
