# Copy Parent Fields – Azure DevOps Extension

Diese Extension synchronisiert konfigurierbare Felder vom **Epic** auf alle untergeordneten Work Items (Feature, PBI, Kanban Item, Task, …) – **direkt im Work-Item-Formular**, ohne Azure Function oder Service Hooks.

## Funktionsweise

| Ereignis | Verhalten |
|----------|-----------|
| **Feature / PBI / … geöffnet** | Rekursiv nach oben bis zum Epic suchen, ausgewählte Felder ins Formular übernehmen |
| **Parent geändert** | Felder erneut vom Epic laden |
| **Epic gespeichert** | Alle Child-Items rekursiv per REST aktualisieren |
| **Child ohne Feld** | Feld wird übersprungen (kein Fehler) |
| **API / Import / Bulk-Edit** | Kein automatischer Sync |

## Repository-Struktur

```
azure-devops-copyparent-extension/
├── README.md                 ← Diese Anleitung
├── docs/
│   ├── DEPLOYMENT.md         ← Schritt-für-Schritt Deployment
│   └── ARCHITECTURE.md       ← Technische Architektur
├── extension/                ← Azure DevOps Web Extension (UI + Sync)
├── shared/                   ← Gemeinsame TypeScript-Typen
├── scripts/                  ← Build- und Packaging-Skripte
└── backend/                  ← Deprecated (v1.x Azure Function, nicht mehr verwendet)
```

## Schnellstart

1. **Extension bauen & installieren** → `.vsix` in der Organisation bereitstellen
2. **Projekt konfigurieren** → Project Settings → Copy Parent Fields
3. **Felder auswählen** (z. B. `Custom.HaprotecProjectNo`) → Speichern
4. **Work Items in der Weboberfläche** öffnen/speichern → Sync läuft automatisch

Details: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

## Voraussetzungen

- Node.js 20+
- Azure DevOps Organization mit Berechtigung zur Extension-Installation
- [Azure DevOps CLI Extension `tfx-cli`](https://github.com/microsoft/tfs-cli) für Packaging

## Konfiguration in Azure DevOps

Nach der Installation erscheint unter **Project Settings** der Eintrag **Copy Parent Fields**:

1. **Extension aktiv** setzen
2. **Epic-Felder** per Checkbox auswählen – geladen werden alle Felder des Typs **Epic** aus eurem Inherited Process (ohne System-Felder)
3. **Speichern**

### Sync-Verhalten

| Auslöser | Aktion |
|----------|--------|
| Feature, PBI, Kanban Item, Task, … geöffnet | Parent-Kette hoch bis **Epic**, Felder ins Formular |
| Parent geändert | Felder erneut vom Epic |
| **Epic** gespeichert | Alle **Child-Items rekursiv** per REST aktualisieren |
| Feld existiert am Child nicht | Wird **ignoriert** (kein Fehler) |
| Wert bereits identisch | Kein Update (verhindert Endlosschleifen) |
| Work Item per API erstellt | **Kein Sync** bis Formular in der UI geöffnet/gespeichert wird |

## Schritt-für-Schritt (Kurzfassung)

### 1. Extension installieren

```powershell
npm install -g tfx-cli
npm run install:all
npm run package
# VSIX in https://marketplace.visualstudio.com/manage hochladen
# Extension der Organisation hinzufügen
```

### 2. Prozess anpassen (Haprotec)

Epic-Felder wie `Custom.HaprotecProjectNo` auch auf **Feature**, **Product Backlog Item**, **Kanban Item** anlegen.

### 3. Board-Karten (optional)

Nach erfolgreichem Sync: Board → Einstellungen → Felder → z. B. „Project No“ aktivieren.

Ausführliche Anleitung: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

## Haprotec-Beispiel

Empfohlene Felder zum Kopieren:

- `Custom.HaprotecProjectNo`
- `Custom.HaprotecProjectDescription`
- `Custom.HaprotecCustomerNo`
- `Custom.HaprotecCustomerDescription`

Diese Felder müssen am Epic **und** an den Ziel-Work-Item-Typen (Feature, PBI, Kanban Item) im Inherited Process existieren.

## Entwicklung lokal

```powershell
npm run install:all
npm run build
npm run package         # Erzeugt extension/boexler.copy-parent-fields-0.1.1.vsix
```

## Lizenz

MIT – siehe [LICENSE](LICENSE)
