import * as React from "react";
import { EpicFieldDefinition, ProjectCopyConfig } from "shared/types";
import {
  loadProjectConfig,
  saveProjectConfig,
  sortEpicFields,
  toggleFieldSelection
} from "../services/configStorage";
import { loadEpicFields } from "../services/epicFields";

export const ConfigHub: React.FC = () => {
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<string | null>(null);
  const [fields, setFields] = React.useState<EpicFieldDefinition[]>([]);
  const [config, setConfig] = React.useState<ProjectCopyConfig>({
    selectedFieldReferenceNames: [],
    enabled: true
  });

  React.useEffect(() => {
    void (async () => {
      try {
        const [storedConfig, epicFields] = await Promise.all([loadProjectConfig(), loadEpicFields()]);
        setConfig(storedConfig);
        setFields(sortEpicFields(epicFields));
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : String(loadError));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setStatus(null);

    try {
      await saveProjectConfig(config);
      setStatus(
        config.enabled
          ? "Konfiguration gespeichert. Sync ist beim Öffnen und Speichern von Work Items aktiv."
          : "Konfiguration gespeichert. Sync ist deaktiviert."
      );
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="copy-parent-hub">
        <p>Konfiguration wird geladen...</p>
      </div>
    );
  }

  return (
    <div className="copy-parent-hub">
      <h1>Copy Parent Fields</h1>

      <p className="copy-parent-hub__intro">
        Diese Extension kopiert ausgewählte Epic-Felder auf Child-Work-Items direkt im
        Work-Item-Formular. Beim Öffnen eines Feature/PBI wird rekursiv nach oben bis zum Epic
        gesucht und die Felder ins Formular übernommen. Beim Speichern eines Epics werden alle
        Nachfahren per REST aktualisiert. Felder, die am Child nicht existieren, werden ignoriert.
      </p>

      <p className="copy-parent-hub__intro">
        <strong>Hinweis:</strong> Änderungen über API, Import oder Bulk-Edit werden nicht
        automatisch synchronisiert – nur Work Items, die in der Azure DevOps-Weboberfläche
        geöffnet oder gespeichert werden.
      </p>

      <div className="copy-parent-hub__section">
        <label className="copy-parent-hub__checkbox-row">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(event) =>
              setConfig((current) => ({ ...current, enabled: event.target.checked }))
            }
          />
          Extension aktiv
        </label>
      </div>

      <div className="copy-parent-hub__section">
        <h2>Epic-Felder zum Kopieren</h2>
        <p className="copy-parent-hub__intro">
          Es werden alle Felder des Work-Item-Typs <strong>Epic</strong> aus eurem Prozess geladen
          (ohne System-Felder). Aktivieren Sie die Felder, die auf Child-Items gespiegelt werden
          sollen.
        </p>

        {fields.length === 0 ? (
          <p className="copy-parent-hub__warning">Keine konfigurierbaren Epic-Felder gefunden.</p>
        ) : (
          <div className="copy-parent-hub__field-list">
            {fields.map((field) => (
              <label key={field.referenceName} className="copy-parent-hub__field-row">
                <input
                  type="checkbox"
                  checked={config.selectedFieldReferenceNames.includes(field.referenceName)}
                  onChange={(event) =>
                    setConfig((current) => ({
                      ...current,
                      selectedFieldReferenceNames: toggleFieldSelection(
                        current.selectedFieldReferenceNames,
                        field.referenceName,
                        event.target.checked
                      )
                    }))
                  }
                />
                <div className="copy-parent-hub__field-meta">
                  <strong>{field.name}</strong>
                  <span className="copy-parent-hub__field-ref">{field.referenceName}</span>
                </div>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="copy-parent-hub__actions">
        <button
          type="button"
          className="copy-parent-hub__button"
          disabled={saving}
          onClick={() => void handleSave()}
        >
          {saving ? "Speichern..." : "Speichern"}
        </button>
      </div>

      {status && <div className="copy-parent-hub__status">{status}</div>}
      {error && <div className="copy-parent-hub__error">{error}</div>}
    </div>
  );
};
