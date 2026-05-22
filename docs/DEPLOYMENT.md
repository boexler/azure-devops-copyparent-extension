# Copy Parent Fields – Deployment-Anleitung

Diese Anleitung führt Schritt für Schritt durch die Einrichtung der Extension in eurer Azure-DevOps-Umgebung (Haprotec).

## Übersicht

```mermaid
flowchart LR
  A[Work Item in UI öffnen] --> B[Extension onLoaded]
  B --> C[Epic-Felder ins Formular]
  D[Epic speichern] --> E[Extension onSaved]
  E --> F[Children per REST aktualisieren]
```

**Kein Azure, keine Service Hooks, kein Backend nötig.**

---

## Phase 1: Extension bauen & installieren

### 1.1 Publisher anlegen (einmalig)

1. Öffnen https://marketplace.visualstudio.com/manage
2. **Create publisher** → z. B. `boexler`
3. Publisher-ID in `extension/vss-extension.json` muss übereinstimmen

### 1.2 Extension packagen

```powershell
cd C:\Users\dboexler\Documents\Repositories\github.com\boexler\azure-devops-copyparent-extension

npm install -g tfx-cli
npm run install:all
npm run package
```

Ergebnis: `extension/boexler.copy-parent-fields-0.1.1.vsix`

### 1.3 Extension installieren

1. https://marketplace.visualstudio.com/manage → **Upload new extension**
2. `.vsix` hochladen
3. In der Organisation freigeben: Organization Settings → Extensions → **Copy Parent Fields** → Installieren
4. Projekt `haprotec` auswählen

Alternativ direkt per CLI:

```powershell
tfx extension install --publisher boexler --extension-id copy-parent-fields --vsix extension\boexler.copy-parent-fields-0.1.1.vsix
```

---

## Phase 2: Prozess vorbereiten (Haprotec)

Damit Felder kopiert werden können, müssen sie **am Epic und an den Ziel-Typen** existieren.

### 2.1 Felder auf Child-Typen hinzufügen

Organization Settings → **Process** → euren Inherited Process:

1. Work Item Type **Feature** → **New field** → gleiche Felder wie am Epic (oder bestehende Prozess-Felder wiederverwenden)
2. Wiederholen für **Product Backlog Item**, **Kanban Item**, **Task** (je nach Bedarf)

Beispiel-Felder:

- `Custom.HaprotecProjectNo`
- `Custom.HaprotecCustomerNo`
- `Custom.HaprotecProjectDescription`

> Felder, die nur am Epic existieren, werden beim Kopieren automatisch übersprungen.

### 2.2 Hierarchie prüfen

Parent/Child-Links müssen korrekt sein:

```
Epic
 └── Feature
      └── Product Backlog Item / Kanban Item
           └── Task
```

„Related“-Links reichen **nicht** – es muss **Parent/Child** sein.

---

## Phase 3: Extension konfigurieren

1. Projekt `haprotec` öffnen
2. **Project Settings** (unten links)
3. Tab **Copy Parent Fields**
4. Konfiguration:

| Feld | Wert |
|------|------|
| Extension aktiv | Ein |
| Epic-Felder | z. B. `Custom.HaprotecProjectNo` anhaken |

5. **Speichern**

---

## Phase 4: Testen

### Test 1: Child → Epic (Formular)

1. PBI unter Feature öffnen (Parent muss gesetzt sein)
2. Epic-Felder sollten automatisch im Formular erscheinen
3. Speichern → Werte persistiert

### Test 2: Epic → Children

1. Epic öffnen
2. `Project No` ändern (z. B. Testwert)
3. Speichern
4. Child-Feature/PBI/Kanban Item prüfen → Feld sollte aktualisiert sein

### Test 3: Parent ändern

1. Work Item öffnen, Parent wechseln
2. Felder sollten sich an neues Epic anpassen

### Test 4: API (Einschränkung)

1. PBI per REST API anlegen
2. Felder bleiben leer → **erwartetes Verhalten**
3. PBI in der UI öffnen → Felder werden nachgeladen

---

## Fehlerbehebung

| Problem | Lösung |
|---------|--------|
| Felder erscheinen nicht im Formular | Extension aktiv? Felder in Konfiguration angehakt? Parent/Child-Hierarchie korrekt? |
| Epic-Save aktualisiert Children nicht | Browser-Konsole prüfen (F12); Schreibrechte auf Work Items? |
| Feld wird nicht kopiert | Existiert am Child-Typ im Prozess? |
| Kein Epic gefunden | Parent/Child-Hierarchie prüfen, nicht nur Related-Links |
| API-erstellte Items ohne Felder | Normal – Sync nur in der Weboberfläche |

---

## Marketplace-Veröffentlichung (optional)

Für öffentliche Veröffentlichung:

1. Extension testen (private shared)
2. `public: true` in `vss-extension.json`
3. Publisher verifizieren lassen
4. Marketplace-Eintrag mit Screenshots, Privacy Policy

Für internen Gebrauch reicht **private** Installation via `.vsix`.
