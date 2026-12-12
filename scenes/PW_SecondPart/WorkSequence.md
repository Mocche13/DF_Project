## Fase 1: Backup di sicurezza

Prima di modificare qualsiasi file, ho dupliccato i file originali in questa cartella.

---

## Fase 2: Modifiche al codice in `Control.js`

Bisogna intervenire in **3 punti** di `Control.js` per aggiungere la funzione che aggiorna il `PhysicsBody` di Babylon/Havok e collegarla al motore **XState** (sia come azione diretta `setMotionType` nei JSON degli stati, sia come evento di sistema `updateMotionType` dentro `createStatechart`).

### Punto 1 — Aggiungere la funzione helper `setAssetMotionType`

Cerca in `Control.js` (intorno alla riga 655) la riga:

```javascript
// Base class ControlledAsset
class ControlledAsset {

```

Incolla **immediatamente sopra** di essa questa funzione:

```javascript
function setAssetMotionType(scene, assetId, motionTypeRaw) {
   if (!assetId || !motionTypeRaw) {
      console.warn("[setAssetMotionType] Missing assetId or motionType:", assetId, motionTypeRaw);
      return;
   }

   const node = getNodeByID(scene, assetId);
   if (!node) {
      console.warn(`[setAssetMotionType] Node '${assetId}' not found.`);
      return;
   }

   const mode = String(motionTypeRaw).toUpperCase().trim();
   const motionMap = {
      "DYNAMIC": BABYLON.PhysicsMotionType.DYNAMIC,
      "ANIMATED": BABYLON.PhysicsMotionType.ANIMATED,
      "KINEMATIC": BABYLON.PhysicsMotionType.KINEMATIC,
      "STATIC": BABYLON.PhysicsMotionType.STATIC
   };

   if (!(mode in motionMap)) {
      console.warn(`[setAssetMotionType] Invalid MotionType '${motionTypeRaw}'. Allowed: DYNAMIC, ANIMATED, KINEMATIC, STATIC.`);
      return;
   }

   // Mantiene coerente la proprietà sul nodo (come fa Loader.js)
   if (!node.properties) node.properties = {};
   node.properties.MotionType = mode;

   if (!node.physicsBody) {
      console.warn(`[setAssetMotionType] Node '${assetId}' has no physicsBody.`);
      return;
   }

   const body = node.physicsBody;
   body.setMotionType(motionMap[mode]);

   if (mode === "ANIMATED") {
      body.setLinearVelocity(BABYLON.Vector3.Zero());
      body.setAngularVelocity(BABYLON.Vector3.Zero());
      body.disablePreStep = false;

      if (!node._animatedPreStepObserver) {
         node._animatedPreStepObserver = scene.onBeforePhysicsObservable.add(() => {
            if (node && node.properties?.MotionType === "ANIMATED") {
               node.computeWorldMatrix(true);
            }
         });
      }
   }
   else if (mode === "DYNAMIC") {
      body.setLinearVelocity(BABYLON.Vector3.Zero());
      body.setAngularVelocity(BABYLON.Vector3.Zero());
      if (body.setGravityFactor) body.setGravityFactor(1);
      body.setCollisionCallbackEnabled(true);
      body.setCollisionEndedCallbackEnabled(true);
      body.disablePreStep = true;
      scene.changed?.add(node.id);
   }
   else {
      // STATIC o KINEMATIC
      body.setLinearVelocity(BABYLON.Vector3.Zero());
      body.setAngularVelocity(BABYLON.Vector3.Zero());
      body.disablePreStep = false;
   }

   console.log(`[setAssetMotionType] '${assetId}' -> ${mode}`);
}

```

---

### Punto 2 — Registrare `updateMotionType` in `createStatechart`

All'interno di `createStatechart(statechartJSON)` (a partire dalla riga 658):

1. **Nel blocco `on: { ... }**` (intorno alle righe 688–703), aggiungi `updateMotionType`:

```javascript
            on: {
               updatePlacement: {
                  actions: "updatePlacement"
               },
               updateVariableSet: {
                  actions: "updateVariableSet"
               },
               updateVariableAdd: {
                  actions: "updateVariableAdd"
               },
               updateVariableSub: {
                  actions: "updateVariableSub"
               },
               updateMotionType: {
                  actions: "updateMotionType"
               },
               ...(statechartJSON.on || {})
            }

```

2. **Nel blocco `actions: { ... }**` subito dopo la chiusura di `updateVariableSet: assign({ ... })` (intorno alla riga 1004), aggiungi:

```javascript
               updateMotionType: assign({
                  variables: (ctx, event) => {
                     if (!event.payload) throw new Error("Missing payload for updateMotionType");
                     const updates = Array.isArray(event.payload) ? event.payload : [event.payload];
                     const nextVars = { ...ctx.variables };
                     for (const item of updates) {
                        const targetId = item.assetId || item.target || this.id;
                        const newType = item.motionType || item.MotionType || item.value;
                        setAssetMotionType(this.scene, targetId, newType);
                     }
                     return nextVars;
                  }
               })

```

*(Ricorda di mettere una virgola `,` dopo la parentesi graffa di chiusura di `updateVariableSet: assign({ ... })` prima di incollare `updateMotionType`).*

---

### Punto 3 — Aggiungere l'azione diretta `setMotionType` in `interpretAction`

Cerca in `Control.js` la funzione `interpretAction(action)` e scorri fino alla fine della catena di `else if` (intorno alla riga 1165), dove trovi:

```javascript
      // MOVE TO PHYSICS
      else if (actionType === "movetophysics") {
         actionMoveToWithPhysics(this.scene, 1, actionTargetNode, action.position, action.rotation, actionRelTo, action.duration, delay)
      }

```

Subito dopo quel blocco, aggiungi:

```javascript
      // SET MOTION TYPE
      else if (actionType === "actionsetmotiontype" || actionType === "setmotiontype") {
         const targetId = action.target || action.assetId || this.id;
         const newType = action.motionType || action.MotionType || action.value;
         setTimeout(() => {
            setAssetMotionType(this.scene, targetId, newType);
         }, delay);
      }

```

---

## Fase 3: Modifiche al file JSON di scena

### 1. Impostare i pezzi inizialmente come `"ANIMATED"`

Nelle `properties` dei pezzi (`part_01`...`part_10`), aggiungi `"MotionType": "ANIMATED"` mantenendo `"mass": 1` (necessario per il successivo passaggio a `DYNAMIC`):

```json
    {
      "id": "part_01",
      "type": "https://w3id.org/ontoeng/factory#Artifact",
      "representations": [
        {
          "file": "Part.glb",
          "unit": 1
        }
      ],
      "position": [0, 230, -900],
      "rotation": [0, 0, 0],
      "placementRelTo": "building",
      "properties": {
        "mass": 1,
        "restitution": 0.1,
        "friction": 0.95,
        "MotionType": "ANIMATED"
      }
    }

```

*(Ripeti l'aggiunta di `"MotionType": "ANIMATED"` su `part_02`...`part_10`).*

---

### 2. Trasformarli in `"DYNAMIC"` quando si avvia il nastro `B1`

Nella statechart dell'asset **`B1`**, dentro `"states"` → `"forward"` → `"entry"`, inserisci i comandi `setMotionType` per attivare la fisica sui pezzi (qui mostrato per `part_01` e `part_02`, estendibile a tutte le 10 parti):

```json
"forward": {
  "on": {
    "B1stop": "idle"
  },
  "entry": [
    {
      "action": "surfaceVelocity",
      "target": "B1",
      "velocity": [0, 0, 100]
    },
    {
      "action": "setMotionType",
      "target": "part_01",
      "motionType": "DYNAMIC"
    },
    {
      "action": "setMotionType",
      "target": "part_02",
      "motionType": "DYNAMIC"
    },
    {
      "action": "sendEvent",
      "event": "switchOnGreen",
      "to": "TrafficLights_SC"
    }
  ]
}

```

*(Nota sintattica alternativa)*: grazie al Punto 2 in `Control.js`, puoi anche cambiare il `MotionType` di più pezzi in un colpo solo usando l'evento interno `updateMotionType`:

```json
{
  "type": "xstate.raise",
  "event": {
    "type": "updateMotionType",
    "payload": [
      { "assetId": "part_01", "motionType": "DYNAMIC" },
      { "assetId": "part_02", "motionType": "DYNAMIC" }
    ]
  }
}

```

---

## Fase 4: Sequenza di verifica e test

1. **Carica la scena** nel browser e apri gli Strumenti per Sviluppatori (`F12` → scheda **Console**) per verificare che non ci siano errori di sintassi in `Control.js`.
2. **Test pre-avvio (`ANIMATED`):** Prima di avviare `B1`, sposta manualmente `part_01` nella scena (ad esempio lungo o leggermente sopra il nastro `B1`). Il pezzo resta fermo nella nuova posizione senza cadere o ribaltarsi.
3. **Avvio del nastro (`B1startF` → `DYNAMIC`):** Seleziona `B1` e invia l'evento **`B1startF`**.
* In console devono comparire i log: `[setAssetMotionType] 'part_01' -> DYNAMIC`.
* Nella scena 3D il pezzo si appoggia per gravità sul nastro, viene trascinato dal `Conveyor`, attiva il sensore `DiffuseSensorBox_1` e viene afferrato regolarmente dal robot `PP`.