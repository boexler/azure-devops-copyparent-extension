# Architektur

## Komponenten

### Web Extension (`extension/`)

| Teil | Beschreibung |
|------|--------------|
| **Config Hub** | React-UI unter Project Settings – Feldauswahl und Aktivierung |
| **Extension Data** | Speichert Konfiguration pro Projekt |
| **Work Item Notifications** | Sync beim Öffnen, Parent-Wechsel und Epic-Speichern |

Die UI lädt Epic-Felder über die Azure DevOps REST API (`getWorkItemTypeFields("Epic")`) und filtert System-Felder sowie Read-only-Felder heraus.

### Shared Types (`shared/`)

Gemeinsame TypeScript-Interfaces für Extension und Konfiguration.

### Backend (`backend/`) – Deprecated

Die Azure Function aus v1.x wird **nicht mehr verwendet**. Der Ordner bleibt als Referenz im Repository.

---

## Datenfluss

```mermaid
flowchart TD
  subgraph browser [Browser – Azure DevOps UI]
    ConfigHub[Config Hub]
    Form[Work Item Formular]
    Notif[Work Item Notifications]
  end

  ConfigHub -->|setDocument| ExtData[Extension Data API]
  Form --> Notif
  Notif -->|onLoaded / onFieldChanged| FormSync[Formular-Sync]
  Notif -->|onSaved Epic| RestSync[REST PATCH Children]
  FormSync -->|setFieldValues| Form
  FormSync --> WitApi[Work Items API]
  RestSync --> WitApi
  Notif -->|getDocument| ExtData
```

---

## Sync-Logik

### Child geöffnet / Parent geändert

```
1. onLoaded oder onFieldChanged (Parent-Link)
2. Konfiguration aus Extension Data laden
3. Parent-Kette per REST hoch bis WorkItemType == "Epic"
4. Epic-Feldwerte mit konfigurierten Feldern vergleichen
5. setFieldValues im Formular (noch nicht gespeichert)
6. User speichert → Werte persistiert
```

### Epic gespeichert

```
1. onSaved
2. Epic per REST laden
3. BFS über alle Hierarchy-Forward-Children
4. PATCH nur für Felder, die:
   - in der Konfiguration ausgewählt sind
   - am Ziel-Work-Item-Typ existieren
   - sich vom Epic-Wert unterscheiden
```

### Loop-Prevention

- **Dedup-Cache**: Work Items, die gerade verarbeitet wurden (5 Sekunden Fenster)
- **Wertvergleich**: PATCH nur bei tatsächlicher Differenz

---

## Konfigurationsspeicher

Document ID: `copy-parent-config`

Scope: Extension Data, Collection = Project ID

```json
{
  "selectedFieldReferenceNames": [
    "Custom.HaprotecProjectNo",
    "Custom.HaprotecCustomerNo"
  ],
  "enabled": true,
  "updatedAt": "2026-05-22T12:00:00.000Z"
}
```

---

## Berechtigungen

| Komponente | Benötigte Rechte |
|------------|------------------|
| Config Hub (User) | Project Admin |
| Work Item Sync (User) | Work Items Read/Write (eigener Token) |
| Extension Scopes | `vso.work`, `vso.work_write`, `vso.extension.data_write` |

---

## Einschränkungen

| Szenario | Sync |
|----------|------|
| Formular in UI öffnen/speichern | Ja |
| Epic in UI speichern | Ja (Children per REST) |
| REST API / Import / Bulk-Edit | Nein |

---

## Erweiterungsmöglichkeiten

- **Field Mapping**: Epic-Feld → anderes Child-Feld
- **Filter nach Area Path / Tags**
- **Audit Log** in Extension Data
- **Multi-Epic**: oberstes Epic vs. nächstes Epic konfigurierbar
- **Board-Karten**: nach Sync sind gespiegelte Felder direkt auf Karten anzeigbar
