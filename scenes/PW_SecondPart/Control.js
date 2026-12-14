// AUTHOR: WALTER TERKAJ <walter.terkaj@cnr.it>
// License: CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/)

import {
   checkInternet
} from './Utilities.js';
import {
   getNodeByID, getChildrenAll, getSerializeableNodeUp,
   getNodeMaximalBoundingBox, getChildrenAllMesh,
   hasPlacementChanged, getActualScaling, getRelativePosition,
   mergeNodesIntoOverlappingMesh, findClosestLowerPoints, getOverallBoundingBox,
   generateAsset, disposeNodeChildren, loadMesh3D,
   truncateVec3, truncateMatrix,
   updateAsset
} from './Loader.js';
import {
   actionShow, actionHide, actionMoveTo, actionMoveAdditive, actionMoveToWithPhysics,
   actionSetMeshAppearance, actionBlinkingEffect
} from './Animation.js';

// Variable to track if visualization is available
//let isInspectAvailable = false;
let inspect;

//import { createBrowserInspector } from '../node_modules/@statelyai/inspect/dist/index.js';

//import { createMachine, interpret } from '../node_modules/xstate/dist/xstate.web.js';
import { createMachine, interpret, assign } from 'https://cdn.jsdelivr.net/npm/xstate@4/dist/xstate.web.min.js';
import { getLocalUri } from './RdfConnector.js';

// Function to check internet connectivity
//async function checkInternet() {
//    try {
//        const response = await fetch("https://cdn.skypack.dev/@xstate/inspect@0.8.0?min", { method: 'HEAD' });
//        return response.ok;
//    } catch (error) {
//        return false;
//    }
//}






// ControlLoopManager
export class ControlLoopManager {
   constructor(scene) {
      this.scene = scene;
      this.loopId = null;
      this.loopInterval = 50; // [ms]

      this.options = {};

      // Controlled assets
      this.registry = new Map();
      this.controlledAssets = new Map();

      // START LOOP
      this.startLoop();

      // Statechart external VISUALIZATION
      this.activeServices = new Map();
      this.isInspectAvailable = false;
      this.inspector = null;

      // Statechart embedded VISUALIZATION
      this.embeddedSC = {}
      this.embeddedSC.visible = false;
      this.embeddedSC.selectedAssetId = null; // ID of the currently selected Babylon.js mesh/asset
      this.embeddedSC.selectedControlledAsset = null; // currently selected statechart
      this.embeddedSC.selectedStatechart = null; // currently selected statechart
      this.embeddedSC.currentService = null; // The XState Actor/Service for the selected asset
      this.embeddedSC.subscription = null;
      this.embeddedSC.snapshot = null;
      this.embeddedSC.panel = document.getElementById('embeddedScPanel');
      this.embeddedSC.panel.style.visibility = "hidden";
      this.embeddedSC.panelAssetId = document.getElementById('panelAssetId');
      //this.embeddedSC.panelContext = document.getElementById('panelContext');
      this.embeddedSC.panelState = document.getElementById('panelState');
      //this.embeddedSC.panelStatechart = document.getElementById('panelStatechart');
      this.embeddedSC.panelEventsContainer = document.getElementById('panelEventsContainer');
      this.embeddedSC.panelEventsContainerSmall = document.getElementById('panelEventsContainerSmall');
   }
   showEmbeddedSc() {
      //this.embeddedSC.panel.style.display = 'block';
      this.embeddedSC.visible = true;
      this.embeddedSC.panel.style.visibility = "visible";
      this.scene.gui?.refresh();
   }
   hideEmbeddedSc() {
      //this.embeddedSC.panel.style.display = 'none';
      this.embeddedSC.visible = false;
      this.embeddedSC.panel.style.visibility = "hidden";
      this.scene.gui?.refresh();
   }
   interceptWebXRcommand(assetId, command, commandhand) {
      console.log("interceptWebXRcommand", assetId, command, commandhand)
      if (!assetId)
         return
      let eventhand = null;

      const stateData = this.embeddedSC.selectedStatechart?.states[this.embeddedSC.snapshot.value];
      //console.log("- stateData", stateData)
      if (!stateData || !stateData.on) return null;
      //console.log("- stateData.on", stateData.on)

      let generatedEvent = null;
      for (const [a, b] of Object.entries(stateData.on)) {
         //console.log("[a, b]", a, b[0])
         let event = b[0].event
         let eventClass = b[0].eventClass
         //console.log("  event", event)
         //console.log("  eventClass", eventClass)

         if (eventClass) {
            eventhand = null;
            if (eventClass.includes("left"))
               eventhand = "left"
            if (eventClass.includes("right"))
               eventhand = "right"
            if (!eventhand || eventhand == commandhand) {
               if (eventClass.includes(command)) {
                  generatedEvent = event;
                  console.log("found match: eventClass", eventClass)
                  break;
               }
            }
         }
         else {
            eventhand = null;
            if (event.includes("left"))
               eventhand = "left"
            if (event.includes("right"))
               eventhand = "right"
            if (!eventhand || eventhand == commandhand) {
               if (event.includes(command)) {
                  generatedEvent = event;
                  console.log("found match: event", event)
                  break;
               }
            }
         }
      }
      if (generatedEvent) {
         console.log("  Generated EVENT", generatedEvent)
         this.embeddedSC.currentService.send({ type: generatedEvent });
         return
      }
      return
   }
   embedSelectedAsset(assetId) {
      console.log("embedSelectedAsset", assetId)
      // 1. Unsubscribe from the previously selected service (important for cleanup)
      if (this.embeddedSC.currentService) {
         this.embeddedSC.subscription.unsubscribe();
      }
      // 2. Get the new service from the map
      this.embeddedSC.selectedAssetId = assetId;
      this.embeddedSC.selectedControlledAsset = this.controlledAssets.get(assetId)
      this.embeddedSC.selectedStatechart = this.embeddedSC.selectedControlledAsset?.statechart;
      this.embeddedSC.currentService = this.activeServices.get(assetId);
      this.embeddedSC.snapshot = [];

      if (this.embeddedSC.currentService) {
         // 3. Subscribe the control panel to the new service
         this.embeddedSC.subscription = this.embeddedSC.currentService.subscribe((snapshot) => {
            this.updateEmbeddedSc(snapshot);
         });

         // 4. Manually update the panel once for the initial state
         this.updateEmbeddedSc(this.embeddedSC.currentService.getSnapshot());

         // Ensure the control panel is visible
         this.embeddedSC.panel.style.display = 'block';
      } else {
         // If the selected asset has no statechart, clear and hide the panel
         this.embeddedSC.panel.style.display = 'none';
         this.embeddedSC.panelAssetId.textContent = 'None';

         this.scene.gui?.setHint('');
      }
   }
   updateEmbeddedSc(snapshot) {
      //console.log("updateEmbeddedSc", snapshot, this.embeddedSC)
      if (!this.embeddedSC.currentService) return; // Only update if a service is active

      // 0. get possible next states
      this.embeddedSC.snapshot = snapshot;

      if (!this.scene.webxr?.xre || this.scene.webxr?.xre?.baseExperience?.state == 3) {

         // 1. Display Asset ID and statechart
         this.embeddedSC.panelAssetId.textContent = getLocalUri(this.embeddedSC.selectedAssetId);
         //this.embeddedSC.panelStatechart.textContent = getLocalUri(this.embeddedSC.selectedControlledAsset?.statechartID);

         // Convert state value to a readable string (handles nested/parallel states)
         this.embeddedSC.panelState.textContent = JSON.stringify(snapshot.value).replace(/"/g, '');

         // 2. Display Context/Extended State (Memory)
         //this.embeddedSC.panelContext.textContent = JSON.stringify(snapshot.context, null, 2);

         // 3. Clear and Recreate Event Buttons
         //this.embeddedSC.panelEventsContainer.innerHTML = 'Send event:<br/>';
         this.embeddedSC.panelEventsContainer.innerHTML = '';
         this.embeddedSC.panelEventsContainerSmall.innerHTML = '';

         //console.log("nextEvents", this.embeddedSC.nextEvents)

         //// Only display control buttons for valid, non-internal events
         //this.embeddedSC.snapshot.nextEvents.forEach(eventType => {
         //    if (typeof eventType !== 'string' || eventType.startsWith('xstate.')) return;
         //    const button = document.createElement('button');
         //    const nextState = this.embeddedSC.currentService.machine.transition(snapshot.value, eventType);
         //    console.log("Event,NextState", eventType, nextState.value)
         //    button.innerHTML = `<strong>${eventType}</strong>\n(<small>to ${nextState.value}</small>)`;
         //    button.onclick = () => {
         //        // The button sends the event to the currently active service
         //        this.embeddedSC.currentService.send({ type: eventType });
         //        // OPTIONAL: Provide visual feedback on send
         //        button.classList.add('sent-feedback');
         //        setTimeout(() => button.classList.remove('sent-feedback'), 150);
         //    };
         //    this.embeddedSC.panelEventsContainer.appendChild(button);
         //});

         const stateData = this.embeddedSC.selectedStatechart?.states[this.embeddedSC.snapshot.value];
         //console.log("- stateData", stateData)
         if (!stateData || !stateData.on) return null;
         //console.log("- stateData.on", stateData.on)
         for (const [a, b] of Object.entries(stateData.on)) {
            //console.log("[a, b]", a, b[0])
            //console.log(  "a",!a,a=="")
            if (!a)
               continue;
            let event = b[0].event
            let eventClass = b[0].eventClass
            let nextState = ""
            if (b[0].target) {
               nextState = b[0].target[0].key
            }
            else
               nextState = snapshot.value

            //if (!b[0].target)
            //    continue;

            if (typeof event !== 'string' || event.startsWith('xstate.')) return;

            let button = null;
            //console.log("Event,NextState", event, nextState.value)
            if (b[0].target) {
               button = document.createElement('button');
               button.innerHTML = `<strong>${event}</strong>\n(<small>to ${nextState}</small>)`;
               this.embeddedSC.panelEventsContainer.appendChild(button);
            }
            else {
               button = document.createElement('button');
               button.innerHTML = `<strong>${event}</strong>`;
               this.embeddedSC.panelEventsContainerSmall.appendChild(button);
            }
            button.onclick = () => {
               // The button sends the event to the currently active service
               this.embeddedSC.currentService.send({ type: event });
               // OPTIONAL: Provide visual feedback on send
               button.classList.add('sent-feedback');
               setTimeout(() => button.classList.remove('sent-feedback'), 150);
            };

         }
      }
      else {
         console.log("TO DO: visualize available commands in webXR")

         let tooltip = ""

         // Only display control buttons for valid, non-internal events
         this.embeddedSC.snapshot.nextEvents.forEach(event => {
            console.log("   event:", event)
            if (typeof event !== 'string' || event.startsWith('xstate.')) return;
            if (event.includes("-button") || event.includes("xr-standard-")) {
               const nextState = this.embeddedSC.currentService.machine.transition(snapshot.value, event);
               console.log("Event,NextState", event, nextState.value)
               //button.innerHTML = `<strong>${event}</strong>\n(<small>to ${nextState.value}</small>)`;
               tooltip += event + " (to " + nextState.value + ")  //  "
            }
         });
         this.scene.gui?.setHint(tooltip);


         //// 1. Create a plane in the 3D scene
         //const plane = BABYLON.MeshBuilder.CreatePlane("textPlane", { width: 2000, height: 1000 }, this.scene);
         //plane.position = new BABYLON.Vector3(0,0, 0); // Position it in front of the user

         //// 2. Create the Advanced Dynamic Texture (the "canvas" for your text)
         //// Increasing the resolution (e.g., 1024x512) makes text sharper in XR
         //const adt = BABYLON.GUI.AdvancedDynamicTexture.CreateForMesh(plane, 1024, 512);

         //// 3. Add a TextBlock
         //const textBlock = new BABYLON.GUI.TextBlock();
         //textBlock.text = "Hello WebXR!";
         //textBlock.color = "white";
         //textBlock.fontSize = 48;
         //adt.addControl(textBlock);

         //plane.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
         //adt.renderScale = 2;
      }


   }
   init() {
      console.log("Init Control")
      this.clear();

      // Embedded visualization
      this.scene.controller.showEmbeddedSc();

      // Register classes
      this.registry.set('SensorBarrier', SensorBarrier);
      this.registry.set('SensorVolume', SensorVolume);
      this.registry.set('Conveyor', Conveyor);
      this.registry.set('JawGripper', JawGripper);
      this.registry.set('Actuator', Actuator);
      this.registry.set('Robot', Actuator);
      this.registry.set('ButtonActuator', ButtonActuator);
      this.registry.set('RotarySwitchActuator', RotarySwitchActuator);
      this.registry.set('SnapZoneActuator', SnapZoneActuator);

      // Subscribe to general topic
      const topic = this.scene.mqtt.base_topic + '/' + this.scene.sceneId + '/controller';
      console.log('Controller MQTT topic:', topic);
      this.scene.mqtt.subscribe(topic,
         (m) => {
            try {
               let fullmessage = JSON.parse(m);
               console.log('Received controller general message:', fullmessage);
               const messages = Array.isArray(fullmessage) ? fullmessage : [fullmessage];
               console.log(' Check', Array.isArray(fullmessage), messages);
               for (const message of messages) {
                  if (("id" in message || "to" in message) && "event" in message) {
                     console.log(' Handle event', message);
                     if ("id" in message)
                        this.handleEvent(message.id, message.event)
                     else if ("to" in message)
                        this.handleEventOfStatechart(message.to, message.event)
                  } else {
                     console.warn("Received MQTT message lacks required 'id' or 'event' fields:", message);
                  }
               }

            } catch (error) {
               console.error('Error parsing MQTT message:', error, 'Raw message:', m);
            }
         },
         () => { }
      );
      // Init Inspect Visualization
      this.testInspector().then(() => {
         // Open statechart window
         //this.openStatechartWindow();
         // Analyze sensors and actuators. Add control
         this.analyzeControlledAssets();
      });
   }
   clear() {
      // The control loop (this.loopId) keeps running: resetting its id here without
      // clearTimeout() made it look stopped while it was still running.
      this.controlledAssets = new Map();

      this.activeServices = new Map();
      this.isInspectAvailable = false;
      this.inspector = null;
   }
   handleEvent(id, event) {
      console.log("handleEvent", id, event)
      let casset = this.controlledAssets.get(id)
      console.log(" casset", casset)
      if (casset) {
         console.log('SEND event:', event, 'to:', casset);
         casset.sendEvent(event);
      } else {
         console.warn(`ControlledAsset with ID ${id} not found.`);
      }
   }
   handleEventOfStatechart(statechartId, event) {
      console.log("handleEventOfStatechart", statechartId, event)
      let casset = null
      this.controlledAssets.forEach((c) => {
         //console.log("Asset, SC", c, c.statechartID)
         if (statechartId == c.statechartID)
            casset = c;
      })
      if (casset) {
         console.log('SEND event:', event, 'to:', casset);
         casset.sendEvent(event);
      } else {
         console.warn(`ControlledAsset with ID ${id} not found.`);
      }
   }
   // Function to handle picking - TO DO: revise
   handlePicking(pickedMesh) {

      return

      //if (!pickedMesh) {
      //    console.warn("[Controller] Picked mesh is undefined");
      //    return;
      //}

      //console.log(`[Controller] Picking on: ${pickedMesh.id}`);

      //const actuator = Array.from(this.controlledAssets.values()).find(asset =>
      //    (
      //        asset instanceof ButtonActuator ||
      //        asset instanceof RotarySwitchActuator
      //    ) &&
      //    (
      //        asset.node === pickedMesh ||
      //        asset.inputTarget === pickedMesh ||
      //        (pickedMesh.isDescendantOf && pickedMesh.isDescendantOf(asset.node))
      //    )
      //);

      //if (actuator) {
      //    console.log(`[Controller] Interactive actuator found: ${actuator.id}`);
      //    actuator.interpretAction("trigger");
      //} else {
      //    console.log(`[Controller] No interactive actuator associated with ${pickedMesh.id}`);
      //}
   }


   async testInspector() {
      const isOnline = await checkInternet();
      if (!isOnline) {
         console.warn("Offline: XState Inspect will not be loaded.");
         return;
      }
      try {
         //const module0 = import('https://cdn.skypack.dev/xstate@4.37.0?min');
         const module = await import('https://cdn.skypack.dev/@xstate/inspect@0.8.0?min');
         inspect = module.inspect;
         this.isInspectAvailable = true;
         console.log("XState Inspect Loaded Successfully", this.isInspectAvailable);
         //console.log("this.inspector", this.inspector);
      }
      catch (error) {
         console.warn("Failed to load XState Inspect.");
      }
   }
   closeStatechartWindow() {
      if (this.inspector) {
         this.inspector.disconnect();
         this.inspector = inspect({
            url: "https://stately.ai/viz?inspect",
            iframe: false,
            autoOpen: false, // This prevents it from opening automatically
         });
         this.inspector = null;
      }
   }
   openStatechartWindow() {
      console.log("**** openStatechartWindow()", this.isInspectAvailable)
      if (this.isInspectAvailable) {
         //console.log("**** this.inspector", this.inspector)
         if (this.inspector) {
            this.inspector.disconnect()
         }
         this.inspector = inspect({
            url: "https://stately.ai/viz?inspect",
            iframe: false,
            autoOpen: false, // This prevents it from opening automatically
         });
         this.activeServices.clear();
         this.controlledAssets.forEach((casset, id) => {
            //console.log("set item:", id, casset,casset.statechart);
            casset.executeStatechart();
         })
         // Close Stately when the Babylon.js app is refreshed or closed
         window.addEventListener("beforeunload", () => {
            if (this.inspector)
               this.closeStatechartWindow();
         });
         return true;
      }
      else
         return false;
   }
   registerAsset(casset) {
      //console.log("Register asset for control:",casset.id)
      this.controlledAssets.set(casset.id, casset);
   }
   analyzeControlledAssets() {
      console.log("analyzeControlledAssets")
      //console.log("ALL NODES:", this.scene.getNodes())
      for (var k in this.scene.assets) {
         //console.log("CHECK control for asset:", this.scene.assets[k]["id"])
         //const allMatchingNodes = this.scene.getNodes().filter(node => node.id === this.scene.assets[k]["id"]);
         //console.log(" - allMatchingNodes:", allMatchingNodes); // Returns an array of all matching nodes
         //allMatchingNodes.forEach(node => {
         //    // getClassName() returns the specific type of node
         //    const type = node.getClassName();
         //    console.log(`    * node: ${node.name} | ID: ${node.id} | Type: ${type}`);
         //});
         let node = getNodeByID(this.scene, this.scene.assets[k]["id"])
         let asset = this.scene.assets[k];
         if (node) {
            //console.log(" - selected node:", node.id, node.type)
            //console.log("   current", node.position, node.rotation)
            if (!node.type) {
               console.log(" - missing type")
               continue
            }
            const ClassRef = this.registry.get(getLocalUri(node.type));
            //console.log("**** CAsset ClassRef:", ClassRef)
            if (ClassRef || ("statechart" in asset)) {
               this.scene.stats.addCounter("control.N");
               let t0 = performance.now();
               if (ClassRef) {
                  //console.log("ADD control to node:", node.id, node.type)
                  //console.log("   current", node.position, node.rotation)

                  const casset = new ClassRef(this, node, asset.statechart);
                  this.registerAsset(casset);
               }
               //else if (node.type.includes("ControlLoopManager")) {
               //    this.statechart = asset.statechart;
               //}
               else if ("statechart" in asset) {
                  //console.log("ADD control to node:", node.id, node.type)
                  //console.log("   current", node.position, node.rotation)

                  const casset = new ControlledAsset(this, node, asset.statechart);
                  this.registerAsset(casset);
               }
               this.scene.stats.addTime("control", performance.now() - t0);
            }
         }
         else {
            console.log("missing node for asset", this.scene.assets[k]["id"])
         }
      }
   }
   /** True while the control loop runs (shown by the "Controller" switch of the GUI). */
   isRunning() {
      return this.loopId !== null && this.loopId !== undefined;
   }
   stopLoop() {
      if (this.loopId !== null) {
         clearTimeout(this.loopId); // Clear the scheduled timeout
         this.loopId = null; // Reset the ID
         this.scene.gui?.refresh();
         console.log("Control loop stopped.");

      } else {
         console.log("Control loop is not running.");
      }
   }
   startLoop() {
      if (this.loopId !== null) {
         console.log("# Control Loop already running #");
         return; // Prevent multiple overlapping loops
      }
      else
         console.log("*** start Control Loop *** interval [ms] =", this.loopInterval)

      // Movements in the scene
      const loopCheck = () => {

         // Check status for all controlled assets
         this.controlledAssets.forEach((casset) => {
            casset.checkStatus();
         });

         // Schedule the next check
         //console.log("loop 2:", this.scene.getTime())
         this.loopId = setTimeout(loopCheck, this.loopInterval);
      };

      // Start the first loop check
      loopCheck();
      this.scene.gui?.refresh();
   }
}

//function findStatesByType(statechart, type) {
//    return Object.entries(statechart.states)
//        .filter(([_, stateData]) => stateData.meta?.type.includes(type))
//        .map(([stateName]) => stateName);
//}
function findStatesByType(statechart, type) {
   if (!statechart) return null;
   const typeLower = type.toLowerCase();
   return Object.entries(statechart.states)
      .filter(([_, stateData]) => {
         const metaType = stateData.meta?.type;
         if (!metaType) return false;
         // handle both string and array cases safely
         if (Array.isArray(metaType)) {
            return metaType.some(t => t.toLowerCase().includes(typeLower));
         }
         return metaType.toLowerCase().includes(typeLower);
      })
      .map(([stateName]) => stateName);
}
function findTransitionEvent(statechart, state1, state2) {
   //console.log("findTransitionEvent", state1, state2)
   const stateData = statechart.states[state1];
   //console.log("- stateData", stateData)
   if (!stateData || !stateData.on) return null;
   //console.log("- stateData.on", stateData.on)
   for (const [event, targetState] of Object.entries(stateData.on)) {
      //console.log("[event, targetState]", event, targetState)
      if (targetState === state2) {
         return event;
      }
      //console.log("targetState", targetState, targetState.length, targetState[0])
      for (const [pos, targetInfo] of Object.entries(targetState)) {
         //console.log("targetInfo", pos, targetInfo, typeof targetInfo === 'object' && targetInfo !== null)
         if (typeof targetInfo === 'object' && targetInfo !== null && "target" in targetInfo) {
            let actualTarget = targetInfo.target.replace("#", "")
            //console.log("actualTarget", actualTarget)
            if (actualTarget === state2) {
               return event;
            }
         }
      }
      //if (targetState.target) {
      //    console.log("targetState.target", targetState.target)
      //}
   }

   return null;
}

//CAMBIAMENTO 1.1: New function for MotionType 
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
      if (node._savedPhysics) {
         const saved = node._savedPhysics;
         const newBody = new BABYLON.PhysicsBody(node, motionMap[mode], false, scene);
         const newShape = new BABYLON.PhysicsShapeConvexHull(node, scene);
         newShape.material = saved.material;
         newShape.isTrigger = saved.isTrigger;
         newBody.shape = newShape;
         newBody.setMassProperties({ mass: saved.mass, centerOfMass: saved.centerOfMass });
         if (newBody.setGravityFactor) newBody.setGravityFactor(saved.gravityFactor);
         newBody.setLinearDamping(saved.linearDamping);
         newBody.setAngularDamping(saved.angularDamping);
         node.physicsBody = newBody;
      } else {
         console.warn(`[setAssetMotionType] Node '${assetId}' has no physicsBody.`);
         return;
      }
   }

   const body = node.physicsBody;
   body.setMotionType(motionMap[mode]); //va bene così o mantengo la nomenclatura del codice?

   if (mode === "ANIMATED") {
      body.setLinearVelocity(BABYLON.Vector3.Zero());
      body.setAngularVelocity(BABYLON.Vector3.Zero());
      body.disablePreStep = false; //grafica comanda la fisica  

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
      body.disablePreStep = true; //fisica comanda la grafica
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

//CAMBIAMENTO 2.1: New function for setParent
function setAssetParent(scene, childId, parentId) {
   if (!childId || !parentId) {
      console.warn("[setAssetParent] Missing childId or parentId:", childId, parentId);
      return;
   }

   const childNode = getNodeByID(scene, childId);
   if (!childNode) {
      console.warn(`[setAssetParent] Child node '${childId}' not found.`);
      return;
   }

   const parentNode = getNodeByID(scene, parentId);
   if (!parentNode) {
      console.warn(`[setAssetParent] Parent node '${parentId}' not found.`);
      return;
   }

   if (childNode === parentNode) {
      console.warn(`[setAssetParent] Cannot parent '${childId}' to itself.`);
      return;
   }

   const parentMotion = parentNode.properties?.MotionType ||
      (parentNode.physicsBody?.getMotionType() === BABYLON.PhysicsMotionType.DYNAMIC ? "DYNAMIC" : "ANIMATED");

   // 1. Controlla sia childNode che tutti i suoi discendenti interni (es. nodi del GLB)
   const childHierarchy = getChildrenAll(childNode, true);

   if (parentMotion === "DYNAMIC") {
      for (const n of childHierarchy) {
         if (n.physicsBody) {
            const body = n.physicsBody;
            n._savedPhysics = {
               mass: body.getMassProperties?.().mass ?? n.properties?.mass ?? 1,
               centerOfMass: body.getMassProperties?.().centerOfMass?.clone() ?? BABYLON.Vector3.Zero(),
               gravityFactor: body.getGravityFactor?.() ?? 1,
               linearDamping: body.getLinearDamping?.() ?? 0,
               angularDamping: body.getAngularDamping?.() ?? 0,
               material: body.shape?.material ? { ...body.shape.material } : {
                  friction: n.properties?.friction ?? 0.5,
                  restitution: n.properties?.restitution ?? 0.1
               },
               isTrigger: body.shape?.isTrigger ?? n.properties?.isTrigger ?? false,
               previousMotionType: n.properties?.MotionType || "ANIMATED"
            };
            body.dispose();
            n.physicsBody = null;
            console.log(`[setAssetParent] Disposed physicsBody on '${n.id}'`);
         }
         if (n.physicsImpostor) {
            n.physicsImpostor.dispose();
            n.physicsImpostor = null;
         }
         if (!n.properties) n.properties = {};
         n.properties.MotionType = "ANIMATED";
      }
   } else {
      if (childNode.physicsBody) {
         setAssetMotionType(scene, childId, "ANIMATED");
      }
   }

   // 2. Aggiorna le matrici del mondo prima di cambiare genitore
   parentNode.computeWorldMatrix(true);
   childNode.computeWorldMatrix(true);

   // 3. Imposta la parentela in Babylon preservando posizione/rotazione/scala mondiale
   childNode.setParent(parentNode);

   // 4. Forza il ricalcolo della trasformazione del figlio ad ogni frame di rendering
   if (!childNode._parentSyncObserver) {
      childNode._parentSyncObserver = scene.onBeforeRenderObservable.add(() => {
         if (childNode && childNode.parent) {
            childNode.parent.computeWorldMatrix(true);
            childNode.computeWorldMatrix(true);
         }
      });
   }

   // 5. Sincronizza i metadati usati da Loader.js
   childNode.parentObject = parentNode.id;
   scene.changed?.add(childNode.id);

   console.log(`[setAssetParent] '${childId}' -> parent: '${parentNode.id}' (parentMotion: ${parentMotion})`, {
      childParentAfter: childNode.parent?.id,
      childPosLocal: childNode.position.asArray(),
      childPosWorld: childNode.getAbsolutePosition().asArray()
   });
}

// Base class ControlledAsset
class ControlledAsset {
   constructor(controller, node, statechart) {
      this.controller = controller;
      this.scene = controller.scene;
      this.node = node;
      this.id = node.id;

      this.statechart = null;
      this.statechartID = null;
      this.actor = null;
      this.previousState = null;
      //.send = null;

      this.blinkingEffect = null;

      if (statechart) {
         this.statechartID = statechart.id;
         ////this.statechart = createMachine(statechart);
         this.createStatechart(statechart)
         this.executeStatechart();
      }
      console.log("# ControlledAsset:", this.id)
   }
   createStatechart(statechartJSON) {

      const isNumber = (v) => typeof v === "number" && !Number.isNaN(v);
      const normalizeToArray = (value, name) => {
         if (isNumber(value)) return [value];
         if (Array.isArray(value) && value.every(isNumber)) {
            return value;
         }
         throw new Error(`Invalid ${name}: must be number or number[]`);
      };
      const normalizeCurrent = (current, targetLength) => {
         if (isNumber(current)) return Array(targetLength).fill(current);
         if (Array.isArray(current)) return current;
         throw new Error("Invalid current variable type");
      };
      const normalizeVarName = v =>
         v.replace(/^\$/, '').replace(/^variables\./, '');
      //const replaceDots = str => str.replace(/\./g, "_");
      const replaceDots = str => str;

      this.statechart = createMachine(
         //statechartJSON,
         {
            ...statechartJSON,

            // add customization for state variables
            context: {
               variables: {
                  //position: [0, 0, 0],
                  //rotation: [0, 0, 0],
                  ...(statechartJSON?.context?.variables || {})
               }
            },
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
               //CAMBIAMENTO 1.2: nome dell'action per usarla in Xstate.raise
               updateMotionType: {
                  actions: "updateMotionType"
               },
               //CAMBIAMENTO 2.2
               updateParent: {
               actions: "updateParent"
               },
               ...(statechartJSON.on || {})
            }
         },
         {

            guards: {
               evaluateExpression: (ctx, evt, { cond }) => {

                  // Normalize event payload into { varName: value }
                  const normalizePayload = payload => {
                     if (!payload) return {};
                     // Array of { variable, value }
                     if (Array.isArray(payload)) {
                        return payload.reduce((acc, { variable, value }) => {
                           if (variable != null) acc[variable] = value;
                           return acc;
                        }, {});
                     }
                     // Single { variable, value }
                     if (payload.variable != null && 'value' in payload) {
                        return { [payload.variable]: payload.value };
                     }
                     // Plain object payload
                     if (typeof payload === 'object') {
                        return payload;
                     }
                     return {};
                  };
                  // Extract variable names from expression: "$a + $b" ? ["a","b"]
                  //const extractVars = expr =>
                  //    [...new Set(expr.match(/\$[a-zA-Z0-9_]+/g) || [])]
                  //        .map(v => v.slice(1));
                  //const extractVars = expr =>
                  //    [...new Set(expr.match(/(?:\$|variables\.)[a-zA-Z0-9_.]+/g) || [])]
                  //        .map(v => v.replace(/^(?:\$|variables\.)/, "").replace(/\./g, "_"));
                  const extractVars = expr =>
                     [...new Set(expr.match(/(?:\$|variables\.)[a-zA-Z0-9_.]+/g) || [])]
                        .map(v => v.replace(/^(?:\$|variables\.)/, ""));

                  const extractArrayLiterals = expr => {
                     const matches = expr.match(/\[[^\]]*\]/g) || [];
                     return matches.map(m => ({
                        literal: m,
                        value: JSON.parse(m)
                     }));
                  };
                  const parseComparison = expr => {
                     const match = expr.match(/(.+?)(>=|<=|==|>|<)(.+)/);
                     if (!match) return null;
                     return {
                        lhs: match[1].trim(),
                        operator: match[2],
                        rhs: match[3].trim()
                     };
                  };



                  const evalExpression = (expr, pool) => {

                     //console.log("evalExpression",expr, pool)

                     // Literal (number, boolean, etc.)
                     if (typeof expr !== 'string') return expr;

                     // Simple variable "$a"
                     //if (/^\$[a-zA-Z0-9_]+$/.test(expr)) {
                     //    return pool[expr.slice(1)];
                     //}
                     //if (/^(?:\$|variables\.)[a-zA-Z0-9_.]+$/.test(expr)) {
                     //    const key = expr
                     //        .replace(/^(?:\$|variables\.)/, "")
                     //        .replace(/\./g, "_");
                     //    return pool[key];
                     //}
                     if (/^(?:\$|variables\.)[a-zA-Z0-9_.]+$/.test(expr)) {
                        const key = expr
                           .replace(/^(?:\$|variables\.)/, "");
                        return pool[key];
                     }


                     // No variables and no arrays ? plain literal
                     if (!expr.includes('$') && !expr.includes('[')) {
                        return Function(`return (${expr})`)();
                     }

                     const exprVars = extractVars(expr);
                     const arrayVars = exprVars.filter(v => Array.isArray(pool[v]));
                     const arrayLiterals = extractArrayLiterals(expr);

                     //console.log("exprVars,arrayVars,arrayLiterals", exprVars, arrayVars, arrayLiterals)

                     // Create synthetic variable names for array literals
                     let rewrittenExpr = expr;
                     const literalVars = [];

                     arrayLiterals.forEach((a, i) => {
                        const name = `__arrLit${i}`;
                        rewrittenExpr = rewrittenExpr.replace(a.literal, name);
                        literalVars.push({ name, value: a.value });
                     });

                     const allVars = [...exprVars, ...literalVars.map(l => l.name)];
                     const hasArrays =
                        arrayVars.length > 0 || literalVars.length > 0;

                     //console.log("allVars,rewrittenExpr", allVars,rewrittenExpr)

                     const exprFn = Function(
                        ...allVars,
                        `return (${rewrittenExpr.replace(/\$/g, '')})`
                     );

                     //console.log("allVars,hasArrays", allVars, hasArrays)

                     // Scalar expression
                     if (!hasArrays) {
                        return exprFn(
                           ...allVars.map(v =>
                              pool[v] ?? literalVars.find(l => l.name === v)?.value
                           )
                        );
                     }

                     // Vectorized expression
                     const refArray =
                        arrayVars.length
                           ? pool[arrayVars[0]]
                           : literalVars[0].value;

                     //console.log('[Guard] Vectorized expression:', expr,allVars,pool);

                     return refArray.map((_, i) => {
                        const args = allVars.map(v => {
                           if (pool[v] !== undefined) {
                              return Array.isArray(pool[v]) ? pool[v][i] : pool[v];
                           }
                           const lit = literalVars.find(l => l.name === v);
                           return Array.isArray(lit.value) ? lit.value[i] : lit.value;
                        });
                        const val = exprFn(...args);
                        //console.log(`  [${i}] expr =>`, val);
                        return val;
                     });
                  };

                  //const pool = { ...ctx.variables, ...(evt.payload || evt) };
                  const payloadVars = normalizePayload(evt.payload);
                  const pool = { ...ctx.variables, ...payloadVars };

                  const resolve = v =>
                     typeof v === 'string' && v.startsWith('$') ? pool[v.slice(1)] : v;

                  //console.log("evaluateExpression", ctx, evt, cond )
                  //console.log("  pool", pool)

                  const ops = {
                     '>': (a, b) => a > b,
                     '<': (a, b) => a < b,
                     '>=': (a, b) => a >= b,
                     '<=': (a, b) => a <= b,
                     '==': (a, b) => a == b
                  };


                  try {
                     // Evaluate LEFT SIDE (expression) -  Scalar OR vectorized (array-safe)
                     const parsed = parseComparison(cond.expr);
                     if (!parsed) {
                        console.error('[Guard] Invalid comparison expression:', cond.expr);
                        return false;
                     }
                     const { lhs, rhs, operator } = parsed;
                     const cmp = ops[operator];
                     if (!cmp) return false;
                     const leftRaw = evalExpression(lhs, pool);
                     const rightRaw = evalExpression(rhs, pool);

                     const isLeftArr = Array.isArray(leftRaw);
                     const isRightArr = Array.isArray(rightRaw);

                     if (isLeftArr || isRightArr) {
                        const ref = isLeftArr ? leftRaw : rightRaw;
                        console.log('[Guard] Array comparison', leftRaw, rightRaw);

                        return ref.every((_, i) => {
                           const l = isLeftArr ? leftRaw[i] : leftRaw;
                           const r = isRightArr ? rightRaw[i] : rightRaw;
                           const ok = cmp(l, r);
                           console.log(`  [${i}]`, l, operator, r, '=>', ok);
                           return ok;
                        });
                     }
                     return cmp(leftRaw, rightRaw);

                  } catch (err) {
                     console.error('[Guard] Evaluation Error:', err);
                     return false;
                  }
               }
            },

            actions: {
               updatePlacement: assign({
                  variables: (ctx, event) => {
                     const nextVars = { ...ctx.variables };
                     let assetIds = []
                     //let assetId = this.id
                     // console.log("updatePlacement - event", event.payload)
                     if (event.payload) {
                        const updates = Array.isArray(event.payload) ? event.payload : [event.payload];
                        //console.log("updates", updates)
                        for (const { assetId } of updates) {
                           if (assetId) {
                              console.log("updatePlacement -  assetId:", assetId)
                              assetIds.push(assetId)
                           }
                        }
                     }
                     if (!assetIds.length)
                        assetIds.push(this.id)
                     for (const id of assetIds) {
                        console.log("* updatePlacement of id:", id)
                        // get position & rotation
                        let asset = updateAsset(id, this.scene);
                        //console.log("   ", asset, asset.position)
                        if (asset.position)
                           nextVars[replaceDots(getLocalUri(id) + ".position")] = asset.position;
                        if (asset.rotation)
                           nextVars[replaceDots(getLocalUri(id) + ".rotation")] = asset.rotation;
                        console.log("ACTION updatePlacement of Asset ID:", id, asset.position)
                     }

                     return nextVars;
                  }
               }),
               updateVariableAdd: assign({
                  variables: (ctx, event) => {
                     if (!event.payload) throw new Error("Missing payload");
                     const updates = Array.isArray(event.payload) ? event.payload : [event.payload];
                     const nextVars = { ...ctx.variables };
                     for (const { variable, value } of updates) {
                        if (!variable) throw new Error("Missing payload.variable");
                        const name = normalizeVarName(variable);
                        if (!(name in nextVars)) throw new Error(`Missing variable in context: ${name}`);

                        const delta = normalizeToArray(value, "payload.value");
                        const currentRaw = nextVars[name] ?? 0;
                        const current = normalizeCurrent(currentRaw, delta.length);

                        if (current.length !== delta.length)
                           throw new Error(`SUB length mismatch for '${name}': ${current.length} vs ${delta.length}`);

                        const updated = current.map((v, i) => v + delta[i]);
                        console.log("[ADD]", name, ":", current, "->", updated);
                        nextVars[name] = Array.isArray(currentRaw) ? updated : updated[0];
                     }
                     return nextVars;
                  }
               }),
               updateVariableSub: assign({
                  variables: (ctx, event) => {
                     if (!event.payload) throw new Error("Missing payload");
                     const updates = Array.isArray(event.payload) ? event.payload : [event.payload];
                     const nextVars = { ...ctx.variables };
                     for (const { variable, value } of updates) {
                        if (!variable) throw new Error("Missing payload.variable");
                        const name = normalizeVarName(variable);
                        if (!(name in nextVars)) throw new Error(`Missing variable in context: ${name}`);

                        const delta = normalizeToArray(value, "payload.value");
                        const currentRaw = nextVars[name] ?? 0;
                        const current = normalizeCurrent(currentRaw, delta.length);

                        if (current.length !== delta.length)
                           throw new Error(`SUB length mismatch for '${name}': ${current.length} vs ${delta.length}`);

                        const updated = current.map((v, i) => v - delta[i]);
                        console.log("[SUB]", name, ":", current, "->", updated);
                        nextVars[name] = Array.isArray(currentRaw) ? updated : updated[0];
                     }
                     return nextVars;
                  }
               }),
               updateVariableSet: assign({
                  variables: (ctx, event) => {
                     if (!event.payload) throw new Error("Missing payload");
                     const updates = Array.isArray(event.payload) ? event.payload : [event.payload];
                     const nextVars = { ...ctx.variables };
                     for (const { variable, value } of updates) {
                        if (!variable) throw new Error("Missing payload.variable");
                        const name = normalizeVarName(variable);
                        if (!(name in nextVars)) throw new Error(`Missing variable in context: ${name}`);
                        normalizeToArray(value, "payload.value");
                        console.log("[SET]", name, ":", nextVars[name], "->", value);
                        nextVars[name] = value;
                     }
                     return nextVars;
                  }
               }),
                //CAMBIAMENTO 1.3: cosa fa l'action
                updateMotionType: assign({
                  variables: (ctx, event) => {
                     if (!event.payload) throw new Error("Missing payload for updateMotionType");
                     const updates = Array.isArray(event.payload) ? event.payload : [event.payload];
                     const nextVars = { ...ctx.variables }; //copiate dalla funzione precedente
                     for (const item of updates) { //item sono gli elementi dentro la lista updates
                        const targetId = item.assetId || item.target || this.id;
                        const newType = item.motionType || item.MotionType;
                        setAssetMotionType(this.scene, targetId, newType);
                     }
                     return nextVars;
                  }
               }),
                  //CAMBIAMENTO 2.3: cosa fa l'action
                  updateParent: assign({
                  variables: (ctx, event) => {
                     if (!event.payload) throw new Error("Missing payload for updateParent");
                     const updates = Array.isArray(event.payload) ? event.payload : [event.payload];
                     const nextVars = { ...ctx.variables };
                     for (const item of updates) {
                        const childId = item.target || item.assetId || item.child || this.id;
                        const parentId = item.parent || item.parentObject;
                        setAssetParent(this.scene, childId, parentId);
                     }
                     return nextVars;
                  }
               })
            }
         });
   }
   executeStateActions(actions, context) {

      if (!actions)
         return;

      actions.forEach((action) => {
         let varError = false;
         let actionUpdated = JSON.parse(JSON.stringify(action));
         for (const [key, value] of Object.entries(action)) {
            if (typeof value === "string" && (value.startsWith("$") || value.startsWith("variables."))) {
               let variable = value.replace(/^\$/, '').replace(/^variables\./, '');
               if (variable in context.variables) {
                  actionUpdated[key] = context.variables[variable];
               }
               else {
                  console.log(" --> NOT found in context:", variable, context.variables);
                  varError = true;
               }
            }
         }

         if (varError)
            console.log("ACTION NOT interpreted. Action CANNOT be updated because of missing variable value");
         else
            this.interpretAction(actionUpdated);
      });
   }
   attachActorSubscription() {

      // Listen for changes
      this.actor.subscribe((state) => {
         // Generate an MQTT message when the state changes
         //console.log("#", state); // 'inactive' or 'active'

         // Track state change
         if (this.previousState != state.value) {
            console.log("*", this.id, " hasChangedState:", state.value); // 'inactive' or 'active'
            const topic = this.scene.mqtt.base_topic + '/' + this.scene.sceneId + '/controller/sensors';
            this.scene.mqtt.publish(topic, JSON.stringify({ id: this.id, state: state.value }));

            // Update previous state
            this.previousState = state.value;
         }
         // Apply actions
         this.scene.dynamicRendering();
         this.executeStateActions(state.actions, state.context);

         // Context variables
         console.log(" * Context", state.context);
      });


   }
   executeStatechart(initialState = null) {

      if (!this.statechart)
         return;
      if (this.actor) {
         this.actor.stop();
      }

      //console.log("### this.statechart:", this.statechart)
      this.actor = interpret(this.statechart, { devTools: this.controller.isInspectAvailable });
      this.controller.activeServices.set(this.id, this.actor);
      let previous = this.previousState;

      this.attachActorSubscription();

      // this.actor.start(previous ?? undefined);
      let startState = initialState ?? this.previousState;
      this.actor.start(startState ?? undefined);

      this.previousState = this.actor.getSnapshot().value;

   }

   // Function to interpret actions from JSON
   interpretAction(action) {

      // target of action
      let actionTargetNode = null;
      //console.log("action.target", action.target)
      if (action.target) {
         actionTargetNode = getNodeByID(this.scene, action.target)
      }
      //console.log("**** actionTargetNode", actionTargetNode)
      //if (!actionTargetNode)
      //    console.warn("actionTargetNode is null", action.target)

      // delay
      let delay = 0;
      if (action.delay)
         delay = action.delay;
      // relTo
      let actionRelTo = null;
      if (actionTargetNode && actionTargetNode.parent)
         actionRelTo = actionTargetNode.parent.id
      if (action.placementRelTo)
         actionRelTo = action.placementRelTo

      let actionType = action.action?.toLowerCase()
      if ("type" in action)
         actionType = action.type.toLowerCase()
      //console.log(" actionType", actionType)



      // SEND EVENT
      if (actionType === "actionsendevent" || actionType === "sendevent" || actionType === "eventgeneration") {
         console.log("ACTION sendevent", action)
         //console.log(" interpretAction-node.position", node.position)
         let toStatechart = null;
         if (action.to) {
            toStatechart = action.to
         }
         else if (action.targetStatechart) {
            toStatechart = action.targetStatechart
         }
         if (!toStatechart) {
            // send to its statechart
            toStatechart = this.statechartID
         }

         let event;
         if (action.event) {
            event = action.event
         }
         if (action.target) {
            event = { "type": action.target }
         }
         if (action.payload) event["payload"] = action.payload;

         console.log("SEND EVENT to statechart:", toStatechart)
         console.log(" - EVENT:", event)

         setTimeout(() => {
            this.controller.handleEventOfStatechart(toStatechart, event)
         }, delay);
      }
      // ASSIGN
      else if (actionType === "assign") {
         console.log("Action ASSIGN")
         assign({
            //speed: (ctx) =>
            //    Math.min(ctx.speed + ctx.step, ctx.maxSpeed)
            speed: 155
         })
      }
      // GENERATE ASSET
      else if (actionType === "actiongenerateasset" || actionType === "genasset") {
         //console.log(" interpretAction-node.position", node.position)
         //console.log("ActionGenerateAsset")
         let template = actionTargetNode
         setTimeout(() => {
            generateAsset(this.scene, template, action.position, action.rotation)
         }, delay);
      }
      // CHANGE REPRESENTATION
      else if (actionType === "actionsetrepresentation" || actionType === "setrepresentation") {
         //let template = actionTargetNode
         setTimeout(() => {
            //console.log('setRepresentation', actionTargetNode, action.reprref, action.intensity, action.color, action.blink)
            if ("reprref" in action) {
               disposeNodeChildren(this.scene, actionTargetNode)
               loadMesh3D(this.scene, actionTargetNode, action.reprref)
            }
            else if ("blink" in action) {
               let interval = parseFloat(action.blink)
               //console.log('  set blinking:', interval)
               if (interval > 0) {
                  let maxintensity = ("intensity" in action) ? parseFloat(action.intensity) : 1;
                  this.blinkingEffect = actionBlinkingEffect(actionTargetNode, interval, 0.1, maxintensity)
               }
               else if (this.blinkingEffect) {
                  this.blinkingEffect.stop();
                  //this.blinkingEffect = null;
                  if ("intensity" in action) {
                     let intensity = ("intensity" in action) ? parseFloat(action.intensity) : 1;
                     let color = ("color" in action) ? BABYLON.Color3.FromArray(action.color) : null;
                     actionSetMeshAppearance(actionTargetNode, intensity, color)
                  }
               }
            }
            else if ("intensity" in action || "color" in action) {
               let intensity = ("intensity" in action) ? parseFloat(action.intensity) : 1;
               let color = ("color" in action) ? BABYLON.Color3.FromArray(action.color) : null;
               actionSetMeshAppearance(actionTargetNode, intensity, color)
            }
         }, delay);
      }
      // SHOW
      else if (actionType === "actionshow" || actionType === "show") {
         //console.log("ELABORATE SHOW ACTION",delay)
         setTimeout(() => {
            actionShow(this.scene, 1, actionTargetNode, action.position, action.rotation, actionRelTo)
         }, delay);
      }
      // HIDE
      else if (actionType === "actionhide" || actionType === "hide") {
         setTimeout(() => {
            actionHide(this.scene, actionTargetNode)
         }, delay);
      }
      // MOVE TO
      else if (actionType === "actionmoveto" || actionType === "moveto") {
         //console.log("   current", actionTargetNode?.id, actionTargetNode?.position, actionTargetNode?.rotation)
         actionMoveTo(this.scene, 1, actionTargetNode, action.position, action.rotation, actionRelTo, action.duration, delay)
      }
      // MOVE ADDITIVE
      else if (actionType === "actionmoveadditive" || actionType === "moveadditive") {
         let loop = Boolean(action.loop)
         if (action.loop == "false") loop = false
         else if (action.loop == "true") loop = true
         actionMoveAdditive(this.scene, 1, actionTargetNode, action.position, action.rotation, action.duration, delay, loop)
      }
      // MOVE TO PHYSICS
      else if (actionType === "movetophysics") {
         actionMoveToWithPhysics(this.scene, 1, actionTargetNode, action.position, action.rotation, actionRelTo, action.duration, delay)
      }
      //CAMBIAMENTO 1.4: SET MOTION TYPE
      else if (actionType === "actionsetmotiontype" || actionType === "setmotiontype") {
         const targetId = action.target || action.assetId || this.id;
         const newType = action.motionType || action.MotionType;
         setTimeout(() => {
            setAssetMotionType(this.scene, targetId, newType);
         }, delay); // Questa parte serve per supportare un eventuale utilizzo della funzione delay
      }
      // CAMBIAMENTO 2.4: SET PARENT
      else if (actionType === "actionsetparent" || actionType === "setparent") {
         const childId = action.target || action.child || action.assetId || this.id;
         const parentId = action.parent || action.parentObject || action.to;
         setTimeout(() => {
            setAssetParent(this.scene, childId, parentId);
         }, delay);
      }
   }
   // Send an event to the statechart
   sendEvent(event) {
      if (!this.actor || !event)
         return;
      console.log(this.id, "sendEvent:", event)
      //console.log(this.id, "sendEvent (type):", { type: event, value: value })
      //this.actor.send({ type: event });
      if (this.actor && event) {
         this.actor.send(event);
         //if("type" in event)
         //    this.actor.send({ type: event, value: value });
         //else
         //    this.actor.send(event);
      }
   }
   // check loop iteration (other input can be added)
   checkStatus() {
      // Method must be implemented by subclass.

      //// update position
      ////console.log("Asset ID", this.id)
      //let asset = updateAsset(this.id, this.scene);
      ////console.log(asset, asset.position)
      //if (asset.position) {
      //    let event = {
      //        type: "updateVariableSet",
      //        payload: {
      //            variable: "position",
      //            value: asset.position || 0
      //        }
      //    }
      //    //console.log("event",event)
      //    this.actor.send(event);
      //    ////////this.actor.send({ type: "safetyCheck2"});
      //}

   }
   // Added for communication between actuators
   getCurrentState() {
      const state = this.actor?.getSnapshot?.().value ?? null;
      //console.log(`[ControlledAsset] Current state of '${this.id}':`, state);
      return state;
   }
   getCurrentState() {
      return this.actor?.getSnapshot?.().value ?? null;
   }
   forceState(stateId) {

      if (!this.statechart)
         return false;

      console.log("FORCE STATE", this.id, "->", stateId);

      // stop statechart
      if (this.actor)
         try { this.actor.stop(); }
         catch (e) { console.warn(e); }

      // restart in specified state
      this.executeStatechart(stateId);
      const stateDef = this.statechart?.states?.[stateId];
      if (!stateDef) return false;

      // apply entry actions
      if (!stateDef.onEntry)
         return true;
      const entries = Array.isArray(stateDef.onEntry) ? stateDef.onEntry : [stateDef.onEntry];
      console.log("EXECUTE ENTRY ACTIONS", this.id, stateId, entries.length, entries);
      this.executeStateActions(entries, this.actor?.getSnapshot?.()?.context);

      return true;
   }
}

// Generic Actuator class
class Actuator extends ControlledAsset {
   constructor(controller, node, statechart) {
      super(controller, node, statechart); // Call the parent constructor
   }

   ////// Function to interpret actions from JSON
   ////interpretAction(action, context) {
   ////    super.interpretAction(action, context)
   ////}
}
class JawGripper extends Actuator {
   constructor(controller, node, statechart) {
      super(controller, node, statechart); // Call the parent constructor

      console.log("### JawGripper Constructor:", this.id)

      this.fingers = []
      this.fingersDetectedBodies = []; // Maps physicsBody -> shape count detected by sensor

      this.fingersMeshes = []
      this.fingersLowerEnd = []
      this.fingersCollided = []

      this.ray = null;
      this.rayLine = null;

      this.pickedobj = null;
      this.pickedContents = [];      // assets contained in picked object
      this.pickedSetup = new Map();  // original physics/parent state

      this.triggerMode = false; // if true, the collision detection is based on trigger

      // find fingers
      //console.log("  all children:", getChildrenAll(this.node))
      for (const child of getChildrenAll(this.node)) {
         if (child.type?.includes("JawFinger")) {
            this.fingers.push(child)
            let allmeshes = getChildrenAllMesh(child, true);
            this.fingersMeshes.push(allmeshes)
            if (this.fingers.length == 2)
               break
         }
      }
      //console.log("  all fingers:", this.fingers)

      // characterize fingers
      if (this.fingers.length == 2) {
         console.log("### Created JawGripper:", this.id)

         // find lower end
         let closest = findClosestLowerPoints(getOverallBoundingBox(this.fingersMeshes[0]), getOverallBoundingBox(this.fingersMeshes[1]))
         for (let i = 0; i < this.fingers.length; i++) {
            this.fingersCollided.push(false)
            this.fingersDetectedBodies.push(new Map())

            let lowerEnd = new BABYLON.TransformNode(this.fingers[i].id + "_lowerEnd", this.scene)
            lowerEnd.position = closest[i].clone();
            lowerEnd.setParent(this.fingers[i]);
            lowerEnd.reservedDataStore = { hidden: true } // NOT show in Scene Explorer
            lowerEnd.donotserialize = true;
            this.fingersLowerEnd.push(lowerEnd)
         }
         //console.log("  finger1:", this.fingers[0].id, this.fingersMeshes[0])
         //console.log("  finger2:", this.fingers[1].id, this.fingersMeshes[1])

         // Create ray
         const pointA = this.fingersLowerEnd[0].getAbsolutePosition()
         const pointB = this.fingersLowerEnd[1].getAbsolutePosition()
         const direction = pointB.subtract(pointA).normalize();
         const length = BABYLON.Vector3.Distance(pointA, pointB);
         this.ray = new BABYLON.Ray(pointA, direction, length);

         // Create the line
         let start = this.ray.origin;
         let end = start.add(this.ray.direction.scale(this.ray.length || 10));
         this.rayLine = BABYLON.MeshBuilder.CreateLines(this.node.id + "_rayLine", { points: [start, end], updatable: true }, this.scene);
         this.rayLine.color = BABYLON.Color3.Red();
         this.rayLine.reservedDataStore = { hidden: true } // NOT show in Scene Explorer
         this.rayLine.donotserialize = true;
         this.rayLine.isVisible = false;


         // When Finger starts colliding with the object
         for (let i = 0; i < this.fingers.length; i++) {
            if (this.fingers[i].physicsBody) {

               this.fingers[i].physicsBody.setCollisionCallbackEnabled(true);
               this.fingers[i].physicsBody.setCollisionEndedCallbackEnabled(true);
               //this.fingers[i].physicsBody.shape.isTrigger = true;

               // NOT TRIGGER MODE
               const observable1 = this.scene.getPhysicsEngine().getPhysicsPlugin().onCollisionObservable;
               const observer1 = observable1.add((collisionEvent) => {
                  let collider1 = (collisionEvent.collidedAgainst.transformNode.id === this.fingers[i].id)
                  let collider2 = (collisionEvent.collider.transformNode.id === this.fingers[i].id)
                  if (collider1 || collider2) {

                     const type = collisionEvent.type; // COLLISION_STARTED

                     let partBody = null;
                     if (collider1)
                        partBody = collisionEvent.collider;
                     else if (collider2)
                        partBody = collisionEvent.collidedAgainst;

                     if (collisionEvent.type == "COLLISION_STARTED") {
                        //console.log("onCollisionObservable:", collisionEvent.collidedAgainst.transformNode.id, collisionEvent.collider.transformNode.id, collisionEvent.type)

                        // Stop animation
                        let anims = this.scene.animatables.filter(animatable => animatable.target === this.fingers[i]);
                        if (anims) {
                           anims.forEach((anim) => {
                              if (anim.target.id == this.fingers[i].id) {
                                 anim.stop()
                                 //console.log("STOP active animation", anim)
                              }
                           });
                        }
                        this.fingersCollided[i] = true;

                        if (!this.pickedobj && this.fingersCollided[0] && this.fingersCollided[1]) {
                           this.pickupObject(partBody.transformNode);
                           // this.pickedobj = partBody.transformNode
                           // console.log("* Gripper", this.node.id, "picks object", this.pickedobj.id)
                           // if (this.pickedobj && this.pickedobj.physicsBody) {
                           //    console.log("   ** Make STATIC", this.pickedobj.id)
                           //    this.pickedobj.physicsBody.setMotionType(BABYLON.PhysicsMotionType.STATIC);
                           //    this.pickedobj.physicsBody.disablePreStep = false; // Enable automatic pre-step sync
                           //    // Ensure the mesh's transform is up-to-date before the physics step
                           //    this.scene.onBeforePhysicsObservable.add(() => {
                           //       if (this.pickedobj)
                           //          this.pickedobj.computeWorldMatrix(true); // Force world matrix update
                           //    });
                           // }
                           // this.pickedobj.setParent(this.node)
                        }
                     }
                  }
               });

               // TRIGGER MODE
               this.scene.getPhysicsEngine().getPhysicsPlugin().onTriggerCollisionObservable.add((collisionEvent) => {
                  //console.log("onTriggerCollisionObservable A:", collisionEvent.collidedAgainst.transformNode.id, collisionEvent.collider.transformNode.id)

                  let collider1 = (collisionEvent.collidedAgainst.transformNode.id === this.fingers[i].id)
                  let collider2 = (collisionEvent.collider.transformNode.id === this.fingers[i].id)
                  if (collider1 || collider2) {

                     this.triggerMode = true;

                     const type = collisionEvent.type; // TRIGGER_ENTERED or TRIGGER_EXITED

                     //console.log("onTriggerCollisionObservable:", collider1, collider2, collisionEvent.type)


                     let partBody = null;
                     if (collider1)
                        partBody = collisionEvent.collider;
                     else if (collider2)
                        partBody = collisionEvent.collidedAgainst;

                     if (partBody.motionType === BABYLON.PhysicsMotionType.DYNAMIC) {
                        if (!this.fingersDetectedBodies[i].has(partBody.transformNode.id))
                           this.fingersDetectedBodies[i].set(partBody.transformNode.id, 0);
                     }

                     // Detect only bodies with PhysicsMotionType.DYNAMIC
                     if (this.fingersDetectedBodies[i].has(partBody.transformNode.id)) {
                        //console.log("onTriggerCollisionObservable:", collisionEvent.collidedAgainst.transformNode.id, collisionEvent.collider.transformNode.id, collisionEvent.type)

                        if (type === "TRIGGER_ENTERED") {
                           // Increment the shape count for this body
                           const count = this.fingersDetectedBodies[i].get(partBody.transformNode.id) || 0;
                           if (count === 0) {
                              let anims = this.scene.animatables.filter(animatable => animatable.target === this.fingers[i]);
                              if (anims) {
                                 anims.forEach((anim) => {
                                    if (anim.target.id == this.fingers[i].id) {
                                       anim.stop()
                                       //console.log("STOP active animation", anim)
                                    }
                                 });
                              }
                           }
                           this.fingersCollided[i] = true;
                           // console.log("    * Finger", i, "COLLIDED", partBody.transformNode.id, type)

                           if (!this.pickedobj && this.fingersCollided[0] && this.fingersCollided[1]) {
                              this.pickupObject(partBody.transformNode);
                              // this.pickedobj = partBody.transformNode
                              // console.log("* Gripper", this.node.id, "picks object", this.pickedobj.id)
                              // console.log("   ** Make STATIC", this.pickedobj.id)
                              // this.pickedobj.physicsBody.setMotionType(BABYLON.PhysicsMotionType.STATIC);
                              // this.pickedobj.physicsBody.disablePreStep = false; // Enable automatic pre-step sync
                              // // Ensure the mesh's transform is up-to-date before the physics step
                              // this.scene.onBeforePhysicsObservable.add(() => {
                              //    if (this.pickedobj)
                              //       this.pickedobj.computeWorldMatrix(true); // Force world matrix update
                              // });
                              // this.pickedobj.setParent(this.node)
                           }
                           this.fingersDetectedBodies[i].set(partBody.transformNode.id, count + 1);

                        } else if (type === "TRIGGER_EXITED") {
                           // Decrement the shape count for this body
                           const count = this.fingersDetectedBodies[i].get(partBody.transformNode.id);
                           if (count === 1) {

                              // Release part
                              this.fingersCollided[i] = false;
                              // console.log("    * Finger", i, "NOT COLLIDED", partBody.transformNode.id, type)

                              if (this.pickedobj && !this.fingersCollided[0] && !this.fingersCollided[1]) { // && !check
                                 this.releaseObject();
                                 // this.fingersCollided[0] = false;
                                 // this.fingersCollided[1] = false;
                                 // console.log("* Gripper", this.node.id, "releases object", this.pickedobj.id)
                                 // console.log("   ** Make DYNAMIC", this.pickedobj.id)
                                 // this.pickedobj.physicsBody.setMotionType(BABYLON.PhysicsMotionType.DYNAMIC);
                                 // this.pickedobj.physicsBody.setGravityFactor(1);
                                 // this.pickedobj.physicsBody.disablePreStep = true; // Enable automatic pre-step sync
                                 // //// Ensure the mesh's transform is up-to-date before the physics step
                                 // //this.scene.onBeforePhysicsObservable.add(() => {
                                 // //    this.pickedobj.computeWorldMatrix(true); // Force world matrix update
                                 // //});
                                 // this.pickedobj.setParent(null)
                                 // this.pickedobj = null;
                              }
                           }
                           this.fingersDetectedBodies[i].set(partBody.transformNode.id, count - 1);
                        }
                        // console.log("    * counter", this.fingersDetectedBodies[i].get(partBody.transformNode.id))
                     }
                  }
               });
            }
         }
      }
      else
         console.log("### Missing fingers of JawGripper:", this.id)
   }
   //////// Function to interpret actions from JSON
   //////interpretAction(action, context) {
   //////    super.interpretAction(action, context);
   //////}
   checkStatus() {

      if (this.triggerMode)
         return

      // update ray
      const pointA = this.fingersLowerEnd[0].getAbsolutePosition()
      const pointB = this.fingersLowerEnd[1].getAbsolutePosition()
      this.ray.origin = pointA;
      this.ray.direction = pointB.subtract(pointA).normalize();
      this.ray.length = BABYLON.Vector3.Distance(pointA, pointB);;

      // Update line to represent the ray
      let start = this.ray.origin;
      let end = start.add(this.ray.direction.scale(this.ray.length)); // Default length = 10
      BABYLON.MeshBuilder.CreateLines(this.node.id + "_rayLine", { points: [start, end], instance: this.rayLine });

      // get meshes between fingers
      let rayInterceptedMeshes = this.scene.multiPickWithRay(this.ray).map(pick => pick.pickedMesh);

      // check intersection between fingers and meshes between fingers
      rayInterceptedMeshes.forEach((inmesh) => {
         //inmesh.showBoundingBox = true;
         inmesh.computeWorldMatrix(true);
         for (let i = 0; i < this.fingersMeshes.length; i++) {
            let fingerIntersects = false;
            this.fingersMeshes[i].forEach((fingermesh) => {
               // if (inmesh === fingermesh)
               //    return;
               if (fingermesh.intersectsMesh(inmesh, false)) {
                  // console.log(inmesh.id, "INTERSECTS", fingermesh.id)
                  fingerIntersects = true;
               }
            })
            if (this.fingersCollided[i] && !fingerIntersects) {
               // console.log("Finger", i, "does NOT intersects anymore")
               this.fingersCollided[i] = false;
            }
         }
      })
      if (this.pickedobj) { // && !check
         if (!this.fingersCollided[0] && !this.fingersCollided[1]) { // && !check
            this.releaseObject();
            // this.fingersCollided[0] = false;
            // this.fingersCollided[1] = false;
            // console.log("* Gripper", this.node.id, "releases object", this.pickedobj.id)
            // if (this.pickedobj.physicsBody) {
            //    console.log("   ** Make DYNAMIC", this.pickedobj.id)
            //    this.pickedobj.physicsBody.setMotionType(BABYLON.PhysicsMotionType.DYNAMIC);
            //    this.pickedobj.physicsBody.setGravityFactor(1);
            //    this.pickedobj.physicsBody.disablePreStep = true; // Enable automatic pre-step sync
            //    //// Ensure the mesh's transform is up-to-date before the physics step
            //    //this.scene.onBeforePhysicsObservable.add(() => {
            //    //    this.pickedobj.computeWorldMatrix(true); // Force world matrix update
            //    //});
            //    this.pickedobj.setParent(null)
            //    this.pickedobj = null;
            // }
         }
      }
   }
   getContainedAssets(containerNode) {

      const result = [];

      if (!containerNode)
         return result;

      containerNode.computeWorldMatrix(true);

      const bbox = containerNode.getHierarchyBoundingVectors();

      const min = bbox.min;
      const max = bbox.max;

      // All nodes belonging to the gripper hierarchy
      const gripperNodes = new Set(
         getChildrenAll(this.node, true).map(n => n.id)
      );

      const isInside = (point) => {
         return (
            point.x >= min.x &&
            point.x <= max.x &&
            point.y >= min.y &&
            point.y <= max.y &&
            point.z >= min.z &&
            point.z <= max.z
         );
      };

      this.scene.assets.forEach(asset => {

         const node = getNodeByID(this.scene, asset.id);

         if (!node)
            return;

         // Skip picked container itself
         if (node === containerNode)
            return;

         // Skip direct children of picked container
         if (node.parent === containerNode)
            return;

         // Skip the entire gripper hierarchy
         if (gripperNodes.has(node.id))
            return;

         // Skip helper meshes
         if (node.donotserialize === true)
            return;

         // Only physics-enabled assets
         if (!node.physicsBody)
            return;

         const pos = node.getAbsolutePosition();

         if (isInside(pos)) {
            result.push(node);
         }
      });
      console.log(containerNode.id, "CONTAINS assets:", result.map(n => n.id));
      return result;
   }
   pickupObject(rootNode) {

      if (!rootNode)
         return;

      this.pickedobj = rootNode;
      this.pickedContents = [];

      const pickupList = [
         rootNode,
         ...this.getContainedAssets(rootNode)
      ];

      console.log(
         "* Gripper",
         this.node.id,
         "picks object",
         rootNode.id,
         "with",
         pickupList.length - 1,
         "contained assets"
      );

      pickupList.forEach(node => {

         this.pickedContents.push(node);

         const originalMotionType =
            node.physicsBody ?
               node.physicsBody.getMotionType() :
               null;

         this.pickedSetup.set(node.id, {
            parent: node.parent,
            hasPhysics: !!node.physicsBody,
            motionType: originalMotionType,
            gravityFactor:
               node.physicsBody ?
                  node.physicsBody.getGravityFactor?.() :
                  null
         });

         if (node.physicsBody) {

            // Only alter bodies that are actually simulated
            if (
               originalMotionType === BABYLON.PhysicsMotionType.DYNAMIC
               // || originalMotionType === BABYLON.PhysicsMotionType.ANIMATED
            ) {

               console.log(
                  "   ** Make STATIC",
                  node.id
               );

               node.physicsBody.setMotionType(
                  BABYLON.PhysicsMotionType.STATIC
               );

               node.physicsBody.disablePreStep = false;
            }
         }

         node.setParent(this.node);
      });

      if (!this._pickupObserver) {

         this._pickupObserver =
            this.scene.onBeforePhysicsObservable.add(() => {

               this.pickedContents.forEach(node => {

                  if (node)
                     node.computeWorldMatrix(true);

               });

            });
      }
   }
   releaseObject() {

      if (!this.pickedobj)
         return;

      console.log(
         "* Gripper",
         this.node.id,
         "releases object",
         this.pickedobj.id
      );

      this.pickedContents.forEach(node => {

         const original =
            this.pickedSetup.get(node.id);

         if (!original)
            return;

         node.setParent(original.parent || null);

         if (node.physicsBody) {

            // Restore the original motion type
            if (original.motionType !== null) {
               console.log("   ** Restore", node.id, "to", original.motionType);
               node.physicsBody.setMotionType(original.motionType);
            }

            // Restore original gravity factor if available
            if (
               original.gravityFactor !== undefined &&
               original.gravityFactor !== null &&
               node.physicsBody.setGravityFactor
            ) {
               node.physicsBody.setGravityFactor(
                  original.gravityFactor
               );
            }

            // Restore prestep behavior only for bodies
            // that we actually modified during pickup
            if (
               original.motionType === BABYLON.PhysicsMotionType.DYNAMIC
               // ||  original.motionType === BABYLON.PhysicsMotionType.ANIMATED
            ) {
               node.physicsBody.disablePreStep = true;
            }
         }

      });
      this.pickedContents = [];
      this.pickedSetup.clear();
      this.pickedobj = null;
   }
}
class Conveyor extends Actuator {
   constructor(controller, node, statechart) {
      super(controller, node, statechart); // Call the parent constructor

      this.gravity = this.scene.getPhysicsEngine().gravity;

      this.itsMeshes = []

      this.alreadyStarted = false

      this.detectedMeshes = []
      this.detectedAssets = []
      this.prevDetectedAssets = []

      this.belt = null;
      this.localSpeed = new BABYLON.Vector3(0, 0, 0);
      this.localSpeedMod = Math.sqrt(this.localSpeed.x * this.localSpeed.x + this.localSpeed.y * this.localSpeed.y + this.localSpeed.z * this.localSpeed.z);

      //this.node.computeWorldMatrix(true);
      //this.conveyorRotationMatrix = this.node.getWorldMatrix().getRotationMatrix();
      //this.worldSpeed = BABYLON.Vector3.TransformNormal(this.localSpeed, this.conveyorRotationMatrix);
      this.calcWorldSpeed();

      this.angularSpeed = new BABYLON.Vector3(0, 0, 0);


      //// world callback
      const observable = this.scene.getPhysicsEngine().getPhysicsPlugin().onCollisionObservable;
      const observer = observable.add((collisionEvent) => {

         //console.log("Observable loop:", this.belt);
         if (this.belt) {

            //console.log("ADDING Observable:", this.belt.id);
            //console.log("Current contacts:", this.belt.physicsBody.getNumCollisions?.() ?? "n/a");


            let collider1 = (collisionEvent.collidedAgainst.transformNode.id === this.belt.id)
            let collider2 = (collisionEvent.collider.transformNode.id === this.belt.id)
            //console.log("Collision", collisionEvent.collidedAgainst.transformNode.id, collisionEvent.collider.transformNode.id)
            //console.log("   ", collider1, collider2)
            if (collider1 || collider2) {

               let partBody = null;
               if (collider1)
                  partBody = collisionEvent.collider;
               else if (collider2)
                  partBody = collisionEvent.collidedAgainst;

               //console.log("localSpeedMod", this.localSpeedMod)

               // add to set of updated assets (NOT neeeded)
               //this.scene.changed.add(partBody.transformNode.id);

               if (this.localSpeedMod > 0.01) {
                  //if (this.velocityBelowThreshold(partBody, this.worldSpeed, 0.99)) {
                  //console.log(`Moving ${partBody.transformNode.id}`, {
                  ////    position: partBody.transformNode.position.asArray(),
                  ////    //currentvel: currentVelocity.asArray(),
                  ////    //velocity: targetVelocity.asArray()
                  //});
                  partBody.setLinearDamping(0.7)
                  partBody.setLinearVelocity(this.worldSpeed);
                  partBody.setAngularVelocity(this.angularSpeed); // Stop all rotation
                  partBody.setGravityFactor(0.6); // 0.55

                  //const mass = partBody.getMassProperties().mass;
                  //partBody.applyForce(this.gravity.scale(mass)); // apply weight
                  //}
               }
               else {
                  //console.log(`Stopping ${partBody.transformNode.id}`, {
                  //    position: partBody.transformNode.position.asArray(),
                  //    //currentvel: currentVelocity.asArray(),
                  //    //velocity: targetVelocity.asArray()
                  //});
                  partBody.setLinearDamping(1)
                  partBody.setLinearVelocity(this.worldSpeed);
                  partBody.setAngularVelocity(this.angularSpeed); // Stop all rotation
                  partBody.setGravityFactor(1);
               }
            }
         }
      });
      //this.scene.render();

      //const observableEnded = this.scene.getPhysicsEngine().getPhysicsPlugin().onCollisionEndedObservable;
      //const observerEnded = observableEnded.add((collisionEvent) => {
      //    if (this.belt) {
      //        let collider1 = (collisionEvent.collidedAgainst.transformNode.id === this.belt.id)
      //        let collider2 = (collisionEvent.collider.transformNode.id === this.belt.id)
      //        //console.log(" * Colliers", collider1, collider2)
      //        //console.log("   *Belt:", this.belt.id)
      //        if (collider1 || collider2) {
      //            //console.log("BELT:", this.belt.id)
      //            //const currentVelocity = collisionEvent.collider.getLinearVelocity();
      //            //console.log("  Collider:", collisionEvent.collider.transformNode.id, currentVelocity)
      //            let partBody = null;
      //            if (collider1)
      //                partBody = collisionEvent.collider;
      //            else if (collider2)
      //                partBody = collisionEvent.collidedAgainst;
      ////            //console.log("*** Collision ENDED:", partBody.transformNode.id, this.belt.id)
      ////            // Check if the player is involved in the collision
      ////            //console.log("*** Collision Type:", collisionEvent.type)       
      ////            //console.log("   * getMotionType", node.physicsBody.getMotionType())
      ////            //const currentVelocity = node.physicsBody.getLinearVelocity(); //, currentVelocity.asArray()
      ////            partBody.setGravityFactor(1);
      //            partBody.setLinearVelocity(BABYLON.Vector3.Zero());
      ////            partBody.setAngularVelocity(this.angularSpeed); // Stop all rotation
      ////            partBody.setLinearDamping(1)
      //        }
      //    }
      //});
   }
   // Function to interpret actions from JSON
   interpretAction(action) {
      super.interpretAction(action);

      // target of action
      let actionTargetNode = null;
      if (action.target) {
         actionTargetNode = getNodeByID(this.scene, action.target)
      }

      let actionType = action.action?.toLowerCase()
      if ("type" in action)
         actionType = action.type.toLowerCase()
      let delay = 0;
      if (action.delay)
         delay = action.delay;

      // SURFACE VELOCITY
      if (actionType === "actionsurfacevelocity" || actionType === "surfacevelocity") {
         if (!action.velocity) {
            console.log("surfacevelocity - missing velocity")
            return;
         }
         setTimeout(() => {
            //console.log(" surfaceVelocity", action.velocity, actionTargetNode)
            this.belt = actionTargetNode;
            this.localSpeed = new BABYLON.Vector3(action.velocity[0], action.velocity[1], action.velocity[2]);
            this.localSpeedMod = Math.sqrt(this.localSpeed.x * this.localSpeed.x + this.localSpeed.y * this.localSpeed.y + this.localSpeed.z * this.localSpeed.z);

            //this.node.computeWorldMatrix(true);
            //this.conveyorRotationMatrix = this.node.getWorldMatrix().getRotationMatrix();
            //this.worldSpeed = BABYLON.Vector3.TransformNormal(this.localSpeed, this.conveyorRotationMatrix);
            ////console.log(this.worldSpeed)
            //this.worldSpeed = truncateVec3(this.worldSpeed, 3); // circumvent side effects if there are too many decimals in the rotation
            ////console.log(this.worldSpeed)

            this.calcWorldSpeed()

            // Force detection of collisions already in place
            //console.log("BELT body", this.belt.physicsBody)
            if (this.belt.physicsBody) {
               this.belt.physicsBody.applyForce(new BABYLON.Vector3(0, 0, 0), this.belt.physicsBody.transformNode.getAbsolutePosition());
            }
            if (this.node.physicsBody)
               this.node.physicsBody.applyForce(new BABYLON.Vector3(0, 0, 0), this.node.physicsBody.transformNode.getAbsolutePosition());
            //this.scene.render();
         }, delay);
      }
   }
   calcWorldSpeed() {
      // Force update world matrix
      this.node.computeWorldMatrix(true);

      // Get full world matrix
      const worldMatrix = this.node.getWorldMatrix();

      // Extract the rotation matrix directly
      const rotationMatrix = new BABYLON.Matrix();
      worldMatrix.getRotationMatrixToRef(rotationMatrix);

      // Truncate each element of the matrix to reduce floating point noise
      const truncatedRotationMatrix = truncateMatrix(rotationMatrix, 6);
      this.conveyorRotationMatrix = truncatedRotationMatrix;

      // Apply truncated rotation to the local speed vector
      this.worldSpeed = BABYLON.Vector3.TransformNormal(this.localSpeed, this.conveyorRotationMatrix);
   }


   //calcWorldSpeed() {

   //    this.node.computeWorldMatrix(true);

   //    //this.conveyorRotationMatrix = this.node.getWorldMatrix().getRotationMatrix();
   //    //this.worldSpeed = BABYLON.Vector3.TransformNormal(this.localSpeed, this.conveyorRotationMatrix);
   //    //this.worldSpeed = truncateVec3(this.worldSpeed, 3); 

   //    // revised with additional steps to circumvent side effects if there are too many decimals in the rotation
   //    const worldMatrix = this.node.getWorldMatrix();

   //    // 2. Extract and truncate rotation
   //    const scale = new BABYLON.Vector3();
   //    const rotationQuat = new BABYLON.Quaternion();
   //    const position = new BABYLON.Vector3();
   //    worldMatrix.decompose(scale, rotationQuat, position);

   //    // 3. Convert to Euler, truncate, then back to quaternion
   //    const truncatedEuler = truncateVec3(rotationQuat.toEulerAngles(), 6);
   //    const truncatedRotation = BABYLON.Quaternion.FromEulerVector(truncatedEuler);

   //    // 4. Get rotation matrix from the truncated quaternion
   //    const rotationMatrix = new BABYLON.Matrix();
   //    truncatedRotation.toRotationMatrix(rotationMatrix);
   //    //rotationQuat.toRotationMatrix(rotationMatrix);
   //    this.conveyorRotationMatrix = rotationMatrix;

   //    // 5. Use the rotation matrix to compute worldSpeed
   //    this.worldSpeed = BABYLON.Vector3.TransformNormal(this.localSpeed, this.conveyorRotationMatrix);
   //    //console.log("worldSpeed",this.worldSpeed)
   //}
   velocityBelowThreshold(physicsBody, targetVelocity, threshold = 0.9) {
      // Get the current linear velocity vector
      let velocity = physicsBody.getLinearVelocity();

      // Compute the speed threshold (90% of the target velocity for each component)
      let thresholdX = Math.abs(targetVelocity.x) * threshold;
      let thresholdY = Math.abs(targetVelocity.y) * threshold;
      let thresholdZ = Math.abs(targetVelocity.z) * threshold;

      // Check if any component is below the threshold
      let isXSlow = Math.abs(velocity.x) < thresholdX;
      let isYSlow = Math.abs(velocity.y) < thresholdY;
      let isZSlow = Math.abs(velocity.z) < thresholdZ;

      //if (isXSlow || isYSlow || isZSlow)
      //    console.log("speed below threshold", velocity.x, velocity.y, velocity.z)

      // Return true if any component is below the threshold
      return isXSlow || isYSlow || isZSlow;
   }
}

// Generic Sensor class
class Sensor extends ControlledAsset {
   constructor(controller, node, statechart) {
      super(controller, node, statechart); // Call the parent constructor
      this.detectedBodies = new Map(); // Maps physicsBody -> shape count detected by sensor
      this.neglectDetection = new Set(); // Id of assets to neglect for detection
   }
}

// Generic Sensor class
class SensorDetection extends Sensor {
   constructor(controller, node, statechart) {
      super(controller, node, statechart); // Call the parent constructor

      // find relevant states and transitions
      let statesIdle = findStatesByType(statechart, "sensorIdle");
      let statesDetecting = findStatesByType(statechart, "sensorDetecting");
      //console.log("# Sensor states:", statesIdle, statesDetecting)
      if (statesIdle && statesDetecting) {
         if (statesIdle.length && statesDetecting.length) {
            this.idleState = statesIdle[0];
            this.detectingState = statesDetecting[0];
            this.startDetectionEvent = findTransitionEvent(statechart, this.idleState, this.detectingState)
            this.endDetectionEvent = findTransitionEvent(statechart, this.detectingState, this.idleState)
            //console.log("# Sensor transition events:", this.startDetectionEvent, this.endDetectionEvent)
         }
      }
   }
}

class SensorBarrier extends SensorDetection {
   constructor(controller, node, statechart) {
      super(controller, node, statechart); // Call the parent constructor
      //console.log("SensorBarrier", node.id)
      this.receiver = null;
      this.barrier = null;

      // find receiver
      for (const child of getChildrenAll(this.node)) {
         if (child.type && child.type.includes("Receiver")) {
            //console.log("   * child (receiver?):", child.id, child.type)
            this.receiver = child;
            break;
         }
      }
      if (this.receiver)
         this.createBarrier();
   }
   createBarrier() {

      //console.log("CreateBarrier", this.node.id, this.receiver.id)

      // Compute bounding box centers for sensor and receiver (nodes)
      const bboxA = getNodeMaximalBoundingBox(this.node, [this.receiver]);
      const bboxB = getNodeMaximalBoundingBox(this.receiver);
      const centerA = BABYLON.Vector3.Center(bboxA.minimum, bboxA.maximum);
      const centerB = BABYLON.Vector3.Center(bboxB.minimum, bboxB.maximum);

      // Calculate direction and midpoint
      const direction = centerB.subtract(centerA);
      const distance = direction.length();
      const midpoint = centerA.add(direction.scale(0.5));
      const height = Math.max(bboxA.maximum.y, bboxB.maximum.y) - Math.min(bboxA.minimum.y, bboxB.minimum.y);

      //// Create the line
      //const line = BABYLON.MeshBuilder.CreateLines("line", {
      //    points: [centerA, centerB], // Array of points
      //    updatable: false // Set to true if you want to update the line later
      //}, scene);
      //// Set the color of the line
      //line.color = new BABYLON.Color3(1, 0, 0); // Red color

      // Create a box mesh to link the two bounding box centers
      this.barrier = BABYLON.MeshBuilder.CreateBox(this.node.id + "_barrier", {
         height: height,    // Adjust height (thickness) as needed
         width: distance,     // Adjust width (thickness) as needed
         depth: 0.3 // Depth will match the distance between the two centers
      }, this.scene);
      this.barrier.metadata = {};
      this.barrier.metadata.datagenRenderable = false; // ignore mesh when generating synthetic data


      // Position&Rotation of the box
      this.barrier.position = midpoint;
      this.barrier.rotation.y = -Math.atan2(
         centerB.z - centerA.z,
         centerB.x - centerA.x
      );

      //// Make the box a child of sensor
      this.barrier.setParent(this.node);

      // GET DEFAULT INTERSECTIONS
      this.scene.meshes.forEach((mesh) => {
         if (this.barrier.intersectsMesh(mesh, false)) {
            //console.log(this.barrier.id, "INTERSECTS", mesh.id)
            let nodeup = getSerializeableNodeUp(mesh, true)
            //console.log(" nodeup", nodeup.id, nodeup.properties);
            this.neglectDetection.add(nodeup.id)
         }
      })
      //console.log("Neglected collisions for", this.node.id, this.neglectDetection);

      // Optional: Apply material for visualization
      const material = new BABYLON.StandardMaterial("barrierMaterial", this.scene);
      material.diffuseColor = new BABYLON.Color3(1, 1, 0); // Giallo    
      material.alpha = 0.02;
      this.barrier.material = material;

      //barrier.reservedDataStore = { hidden: true } // NOT show in Scene Explorer
      this.barrier.donotserialize = true;

      // ADD PHYSICS BODY of sensor that detects collision but does not block meshes
      var triggerShape = new BABYLON.PhysicsShapeConvexHull(this.barrier, this.scene);
      triggerShape.isTrigger = true;
      var triggerBody = new BABYLON.PhysicsBody(this.barrier, BABYLON.PhysicsMotionType.STATIC, false, this.scene);
      triggerBody.shape = triggerShape;

      let t0 = performance.now();

      // Trigger collision
      this.scene.getPhysicsEngine().getPhysicsPlugin().onTriggerCollisionObservable.add((collisionEvent) => {

         let collider1 = (collisionEvent.collidedAgainst.transformNode.id === this.barrier.id)
         let collider2 = (collisionEvent.collider.transformNode.id === this.barrier.id)
         if (collider1 || collider2) {

            const type = collisionEvent.type; // TRIGGER_ENTERED or TRIGGER_EXITED

            let partBody = null;
            if (collider1)
               partBody = collisionEvent.collider;
            else if (collider2)
               partBody = collisionEvent.collidedAgainst;

            ////console.log(this.node.id, "detectedbodies", this.detectedBodies, "collided with:", partBody.transformNode.id)
            //// ignore excluded nodes
            if (this.neglectDetection.has(partBody.transformNode.id)) {
               //console.log("Detection to be NEGLECTED:", partBody.transformNode.id)
               return;
            }
            //else
            //    console.log("Detection to be elaborated:", partBody.transformNode.id, this.detectedBodies)
            ////let t1 = performance.now();
            ////console.log("Detection count-START", (t1 - t0).toFixed(1), this.detectedBodies.get(partBody))

            // Detect only bodies with PhysicsMotionType.DYNAMIC
            if ((partBody.motionType === BABYLON.PhysicsMotionType.DYNAMIC) ||
               (partBody.motionType === BABYLON.PhysicsMotionType.ANIMATED)) {
               if (type === "TRIGGER_ENTERED") {
                  // Increment the shape count for this body
                  const count = this.detectedBodies.get(partBody.transformNode.id) || 0;
                  this.detectedBodies.set(partBody.transformNode.id, count + 1);
                  if (count === 0) {
                     this.sendEvent(this.startDetectionEvent);
                  }
                  //console.log("Detection count-2", this.detectedBodies)
               } else if (type === "TRIGGER_EXITED") {
                  // Decrement the shape count for this body
                  const count = this.detectedBodies.get(partBody.transformNode.id) || 1;
                  if (count === 1) {
                     this.detectedBodies.delete(partBody.transformNode.id);
                     this.sendEvent(this.endDetectionEvent);
                  } else {
                     this.detectedBodies.set(partBody.transformNode.id, count - 1);
                  }
                  //console.log("Detection count-3", this.detectedBodies)
               }
            }
            //let t2 = performance.now();
            //console.log("Detection count-END", (t2 - t0).toFixed(1), this.detectedBodies.get(partBody.transformNode.id))
         }
      });
   }
}

class SensorVolume extends SensorDetection {
   constructor(controller, node, statechart) {
      super(controller, node, statechart); // Call the parent constructor
      console.log("SensorVolume", node.id)


      // Compute bounding box centers for sensor (nodes)
      const bboxA = getNodeMaximalBoundingBox(this.node);
      //console.log(" - MaximalBoundingBox", bboxA)

      // get mesh of volume sensor (box)
      for (const child of getChildrenAll(this.node)) {
         if (child &&
            child.getClassName &&
            child.getClassName() === "Mesh" &&
            child.getTotalVertices?.() > 0) {
            //console.log("   * child (receiver?):", child.id, child.type)
            this.volumeMesh = child;
            break;
         }
      }
      //console.log(" - volumeMesh", this.volumeMesh?.id)

      // GET DEFAULT INTERSECTIONS
      this.scene.meshes.forEach((mesh) => {
         if (this.volumeMesh.intersectsMesh(mesh, false)) {
            //console.log(" - ", this.volumeMesh.id, "INTERSECTS", mesh.id)
            let nodeup = getSerializeableNodeUp(mesh, true)
            //console.log(" - nodeup", nodeup.id, nodeup.properties);
            this.neglectDetection.add(nodeup.id)
         }
      })
      console.log(" - Neglected collisions for", this.node.id, this.neglectDetection);


      //// ADD PHYSICS BODY of sensor that detects collision but does not block meshes
      //var triggerShape = new BABYLON.PhysicsShapeConvexHull(this.barrier, this.scene);
      //triggerShape.isTrigger = true;
      //var triggerBody = new BABYLON.PhysicsBody(this.barrier, BABYLON.PhysicsMotionType.STATIC, false, this.scene);
      //triggerBody.shape = triggerShape;

      //let t0 = performance.now();

      // Trigger collision
      this.scene.getPhysicsEngine().getPhysicsPlugin().onTriggerCollisionObservable.add((collisionEvent) => {

         let collider1 = (collisionEvent.collidedAgainst.transformNode.id === this.node.id)
         let collider2 = (collisionEvent.collider.transformNode.id === this.node.id)
         if (collider1 || collider2) {

            const type = collisionEvent.type; // TRIGGER_ENTERED or TRIGGER_EXITED

            let partBody = null;
            if (collider1)
               partBody = collisionEvent.collider;
            else if (collider2)
               partBody = collisionEvent.collidedAgainst;

            console.log(this.node.id, "detectedbodies", this.detectedBodies, "collided with:", partBody.transformNode.id)

            //// ignore excluded nodes
            if (this.neglectDetection.has(partBody.transformNode.id)) {
               //console.log("Detection to be NEGLECTED:", partBody.transformNode.id)
               return;
            }
            //else
            //    console.log("Detection to be elaborated:", partBody.transformNode.id, this.detectedBodies)
            ////let t1 = performance.now();
            ////console.log("Detection count-START", (t1 - t0).toFixed(1), this.detectedBodies.get(partBody))

            // Detect only bodies with PhysicsMotionType DYNAMIC or ANIMATED
            if ((partBody.motionType === BABYLON.PhysicsMotionType.DYNAMIC) ||
               (partBody.motionType === BABYLON.PhysicsMotionType.ANIMATED)) {
               if (type === "TRIGGER_ENTERED") {
                  // Increment the shape count for this body
                  const count = this.detectedBodies.get(partBody.transformNode.id) || 0;
                  const totalDetected = Array.from(this.detectedBodies.values()).reduce((sum, value) => sum + value, 0);
                  this.detectedBodies.set(partBody.transformNode.id, count + 1);
                  //if (count === 0) {
                  if (totalDetected === 0) {
                     this.sendEvent(this.startDetectionEvent);
                  }
                  //console.log("Detection count-2", this.detectedBodies)
               } else if (type === "TRIGGER_EXITED") {
                  // Decrement the shape count for this body
                  const count = this.detectedBodies.get(partBody.transformNode.id) || 1;
                  const totalDetected = Array.from(this.detectedBodies.values()).reduce((sum, value) => sum + value, 0);
                  //if (count === 1) {
                  if (totalDetected === 1) {
                     this.detectedBodies.delete(partBody.transformNode.id);
                     this.sendEvent(this.endDetectionEvent);
                  } else {
                     this.detectedBodies.set(partBody.transformNode.id, count - 1);
                  }
                  //console.log("Detection count-3", this.detectedBodies)
               }
            }
            //let t2 = performance.now();
            //console.log("Detection count-END", (t2 - t0).toFixed(1), this.detectedBodies.get(partBody.transformNode.id))
         }
      });
   }
}





// ---------------------------------------------------------------------------------------------------------------------------
// CLICK SOUND EFFECT:
// This function generates a short "click" sound effect using the Web Audio API.
// - Uses an oscillator to generate a sine wave at a specified frequency.
// - Adjusts the volume and applies an exponential decay for a smooth fade-out.
// - The sound parameters (type, frequency, duration, volume, decay) are configurable.
// - Creates a new AudioContext for each call to ensure compatibility across browsers.
// ---------------------------------------------------------------------------------------------------------------------------

const soundParams = {
   type: "sine",
   frequency: 200,
   duration: 0.01,
   volume: 0.1,
   decay: 0.02
};

function playClickSound() {
   let { type, frequency, duration, volume, decay } = soundParams;
   let audioContext = new (window.AudioContext || window.webkitAudioContext)();
   let oscillator = audioContext.createOscillator();
   let gainNode = audioContext.createGain();

   oscillator.type = type;
   oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);

   gainNode.gain.setValueAtTime(volume, audioContext.currentTime);
   gainNode.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + decay);

   oscillator.connect(gainNode);
   gainNode.connect(audioContext.destination);

   oscillator.start();
   oscillator.stop(audioContext.currentTime + duration);
}


// -----------------------------------------------------------------------------------------------------
// ButtonActuator class (Interactive Button extending Actuator with moveTo animation)
// -----------------------------------------------------------------------------------------------------

class ButtonActuator extends Actuator {
   constructor(controller, node, statechart) {
      super(controller, node, statechart);

      this.originalPosition = this.node.position.clone();
      this.node.isPickable = true;

      if (!this.scene.highlightLayer) {
         this.scene.highlightLayer = new BABYLON.HighlightLayer("highlightLayer", this.scene);
      }
      this.highlightLayer = this.scene.highlightLayer;
   }

   interpretAction(action, payload = {}) {
      if (typeof action === "string") {
         if (action === "trigger") {
            //console.log(`[ButtonActuator] Received trigger ? sending "trigger" event to statechart`);
            this.send("trigger");
            return;
         } else {
            console.warn(`[ButtonActuator] Unknown string action: "${action}"`);
            return;
         }
      }

      super.interpretAction(action);

      // target of action
      let actionTargetNode = null;
      if (action.target) {
         actionTargetNode = getNodeByID(this.scene, action.target)
      }

      if (!actionTargetNode) {
         console.warn(`[ButtonActuator] actionTargetNode not defined on ${this.id}, using node as fallback.`);
         actionTargetNode = this.node;
      }

      if (!action || !action.action) return;

      switch (action.action) {
         case "press": {
            const offset = payload.offset || { x: 0, y: -0.1, z: 0 };
            const newPosition = this.originalPosition.add(new BABYLON.Vector3(offset.x, offset.y, offset.z));

            super.interpretAction({
               action: "moveTo",
               target: this.id,
               position: [newPosition.x, newPosition.y, newPosition.z],
               duration: payload.duration || 150
            });
            break;
         }

         case "release": {
            super.interpretAction({
               action: "moveTo",
               target: this.id,
               position: [this.originalPosition.x, this.originalPosition.y, this.originalPosition.z],
               duration: payload.duration || 150
            });
            break;
         }

         case "playSound":
            if (typeof playClickSound === "function") {
               playClickSound();
            }
            break;

         case "send": {
            const targetId = action.target;
            const eventName = action.event;

            if (!targetId || !eventName) {
               console.warn(`[ButtonActuator] Malformed 'send' action: target=${targetId}, event=${eventName}`);
               break;
            }

            const target = this.controller?.controlledAssets?.get?.(targetId);
            if (!target || typeof target.send !== "function") {
               console.warn(`[ButtonActuator] Invalid target '${targetId}' or missing send() method.`);
               break;
            }

            //console.log(`[ButtonActuator] Sending event '${eventName}' to '${targetId}'`);
            target.send(eventName);
            break;
         }

         case "if": {
            const condition = action.condition;
            const thenAction = action.then;

            if (!condition || !condition.targetState || !condition.state) {
               console.warn(`[ButtonActuator] Malformed 'if' condition:`, condition);
               break;
            }

            const targetAsset = this.controller?.controlledAssets?.get(condition.targetState);
            if (!targetAsset || typeof targetAsset.getCurrentState !== "function") {
               console.warn(`[ButtonActuator] Asset '${condition.targetState}' not found or missing getCurrentState().`);
               break;
            }

            const currentState = targetAsset.getCurrentState();
            //console.log(`[ButtonActuator] Current state of '${condition.targetState}':`, currentState);

            if (currentState === condition.state) {
               //console.log(`[ButtonActuator] Condition met (== ${condition.state}) ? executing THEN`);
               this.interpretAction(thenAction);
            } else {
               //console.warn(`[ButtonActuator] Condition failed: expected '${condition.state}', got '${currentState}'`);
            }

            break;
         }

         case "startLoopEvent": {
            const targetId = action.target;
            const eventName = action.event;
            const interval = action.interval || 3000;

            if (!targetId || !eventName) {
               console.warn(`[ButtonActuator] Malformed 'startLoopEvent'.`);
               break;
            }

            if (!this._loopIntervals) this._loopIntervals = {};

            if (this._loopIntervals[targetId]) {
               clearInterval(this._loopIntervals[targetId]);
               //console.log(`[ButtonActuator] Restarting existing loop for '${targetId}'.`);
            }

            const target = this.controller?.controlledAssets?.get(targetId);
            if (!target) {
               console.warn(`[ButtonActuator] No controlled asset found with id '${targetId}'`);
               break;
            }

            this._loopIntervals[targetId] = setInterval(() => {
               //console.log(`[ButtonActuator] Loop sending '${eventName}' to '${targetId}'`);
               target.send?.(eventName);
            }, interval);

            break;
         }

         case "sequence": {
            if (!Array.isArray(action.steps)) {
               console.warn(`[ButtonActuator] Malformed 'sequence' action: missing steps.`);
               break;
            }

            let totalDelay = 0;

            for (const step of action.steps) {
               const stepDelay = step.delay || 0;
               totalDelay += stepDelay;

               setTimeout(() => {
                  this.interpretAction(step);
               }, totalDelay);
            }

            break;
         }

         default:
            // console.warn(`[ButtonActuator] Unknown custom action: '${action.action}' on ${this.id}`);
            break;
      }
   }
}

// -----------------------------------------------------------------------------------------------------
// RotarySwitchActuator class (Rotary Switch extending Actuator)
// -----------------------------------------------------------------------------------------------------

class RotarySwitchActuator extends Actuator {
   constructor(controller, node, statechart, rotationAxis = "x", inputTarget = null, direction = 1) {
      super(controller, node, statechart);

      this.rotationAxis = (rotationAxis || "x").toLowerCase();
      this.direction = (typeof direction === "number" ? direction : 1);
      this.currentAngle = 0;

      if (!this.node) {
         console.error("[RotarySwitchActuator] Node not defined in constructor!");
         return;
      }

      // Select visible child mesh (with geometry)
      const meshWithGeometry = this.node.getChildMeshes().find(m => m.getTotalVertices?.() > 0);
      if (!meshWithGeometry) {
         console.error("[RotarySwitchActuator] No child mesh with geometry found!");
         return;
      }

      let actionTargetNode = meshWithGeometry;
      this.inputTarget = meshWithGeometry;
      this.inputTarget.isPickable = true;

      // Create pivot node at the node's original position
      this.pivotNode = new BABYLON.TransformNode(`${this.id}_pivotNode`, this.scene);
      this.node.computeWorldMatrix(true);
      const worldMatrix = this.node.getWorldMatrix().clone();
      const absolutePosition = this.node.getAbsolutePosition().clone();
      this.pivotNode.position.copyFrom(absolutePosition);

      // Reparent while preserving world transforms
      this._reparentPreserveWorldMatrix(this.node, this.pivotNode, worldMatrix);

      //console.log(`[RotarySwitchActuator] pivotNode '${this.pivotNode.name}' created`);
      //console.log(`[RotarySwitchActuator] Using mesh '${this.inputTarget.name}' for interaction`);

      this.setupInteraction();
   }

   setupInteraction() {
      if (!this.inputTarget.actionManager) {
         this.inputTarget.actionManager = new BABYLON.ActionManager(this.scene);
      }

      this.inputTarget.actionManager.registerAction(
         new BABYLON.ExecuteCodeAction(BABYLON.ActionManager.OnPickUpTrigger, () => {
            //console.log(`[RotarySwitchActuator] Manual trigger on '${this.id}'`);
            this.send("NEXT");
         })
      );
   }

   interpretAction(action, payload = {}) {
      if (typeof action === "string" && action === "trigger") {
         //console.log(`[RotarySwitchActuator] Trigger received ? sending "NEXT" event to statechart`);
         this.send("NEXT");
         return;
      }

      super.interpretAction(action);

      if (!action || !action.action) return;

      switch (action.action) {
         case "rotateTo": {
            const angle = action.angle ?? 0;
            const axisName = (this.rotationAxis || "y").toLowerCase();

            if (!this.pivotNode) {
               //console.error("[RotarySwitchActuator] pivotNode not defined!");
               return;
            }

            const before = this.pivotNode.rotation.clone();
            switch (axisName) {
               case "x": this.pivotNode.rotation.x = angle; break;
               case "y": this.pivotNode.rotation.y = angle; break;
               case "z": this.pivotNode.rotation.z = angle; break;
               default:
                  console.warn(`[RotarySwitchActuator] Invalid axis '${axisName}', using Y`);
                  this.pivotNode.rotation.y = angle;
            }

            this.currentAngle = angle;
            //console.log(`[RotarySwitchActuator] Rotated pivotNode: ${before.toString()} ? ${this.pivotNode.rotation.toString()}`);
            break;
         }

         case "playSound":
            if (typeof playClickSound === "function") {
               playClickSound();
            } else {
               console.warn("[RotarySwitchActuator] playClickSound function not defined.");
            }
            break;

         case "send": {
            const targetId = action.target;
            const eventName = action.event;

            if (!targetId || !eventName) {
               console.warn(`[RotarySwitchActuator] Malformed 'send' action: target=${targetId}, event=${eventName}`);
               break;
            }

            const target = this.controller?.controlledAssets?.get?.(targetId);
            if (!target) {
               console.warn(`[RotarySwitchActuator] No controlled asset found with id '${targetId}'`);
               break;
            }

            //console.log(`[RotarySwitchActuator] Sending event '${eventName}' to '${targetId}'`);
            target.send?.(eventName);
            break;
         }

         default:
            console.warn(`[RotarySwitchActuator] Unhandled action: '${action.action}'`);
            break;
      }
   }

   _reparentPreserveWorldMatrix(child, newParent, oldWorldMatrix) {
      child.setParent(newParent);
      const invParentWorldMatrix = newParent.getWorldMatrix().clone().invert();
      const newLocalMatrix = oldWorldMatrix.multiply(invParentWorldMatrix);
      newLocalMatrix.decompose(child.scaling, child.rotationQuaternion ?? BABYLON.Quaternion.Identity(), child.position);
      //console.log("[RotarySwitchActuator] Safe reparenting completed.");
   }
}



// -----------------------------------------------------------------------------------------------------
// SnapZoneActuator class
// -----------------------------------------------------------------------------------------------------

class SnapZoneActuator extends Actuator {
   constructor(controller, node, statechart) {
      super(controller, node, statechart);

      this.snapPosition = node.properties?.SnapPosition;
      this.snapRotation = node.properties?.SnapRotation;
      this._snapCheckInterval = null;

      if (!this.snapPosition || !this.snapRotation) {
         //console.warn(`[SnapZoneActuator] Missing SnapPosition or SnapRotation in properties of node '${node.name}'`);
      }

      this.scene.snapZones = this.scene.snapZones || [];
      this.scene.snapZones.push(this);

      this.actor?.subscribe?.((snapshot) => {
         const currentState = snapshot.value;
         const mesh = this.node;

         //console.log(`[SnapZoneActuator] State changed to: '${currentState}'`);

         if (currentState === "active") {
            mesh.setEnabled(true);

            if (!mesh.physicsBody) {
               const size = mesh.getBoundingInfo().boundingBox.extendSize.scale(2);
               const body = new BABYLON.PhysicsBody(mesh, BABYLON.PhysicsMotionType.STATIC, false, this.scene);
               const shape = new BABYLON.PhysicsShapeBox(BABYLON.Vector3.Zero(), BABYLON.Quaternion.Identity(), size, this.scene);
               body.shape = shape;
               mesh.physicsBody = body;
            }

            if (!this._snapCheckInterval) {
               this._snapCheckInterval = setInterval(() => {
                  const sceneMeshes = this.scene.meshes;
                  for (const otherMesh of sceneMeshes) {
                     if (otherMesh === mesh || !otherMesh.isPickable || !otherMesh.metadata?.gripping) continue;
                     this.trySnapIfOverlapping(otherMesh);
                  }
               }, 600);
            }

         } else if (currentState === "inactive") {
            mesh.setEnabled(false);

            if (mesh.physicsBody) {
               mesh.physicsBody.dispose();
               mesh.physicsBody = null;
            }

            if (this._snapCheckInterval) {
               clearInterval(this._snapCheckInterval);
               this._snapCheckInterval = null;
            }
         }
      });
   }

   interpretAction(action, payload = {}) {
      const mesh = this.node;

      if (typeof action === "string") {
         if (action === "AttractTo") {
            this.attractObject(payload.mesh);
            return;
         }

         if (action === "activate") {
            this.send("activate");
            return;
         }

         if (action === "deactivate") {
            this.send("deactivate");
            return;
         }
      }

      super.interpretAction(action, payload);
   }

   attractObject(mesh) {
      if (!this.getCurrentState || this.getCurrentState() !== "active") {
         console.warn(`[SnapZoneActuator] Skipping snapping: current state is not 'active'`);
         return;
      }

      // Determine snap target position and rotation
      let targetPos = this.snapPosition
         ? new BABYLON.Vector3(...this.snapPosition)
         : this.node.getAbsolutePosition().add(new BABYLON.Vector3(0, 10, 0)); // fallback: center of SnapZone + 1 unit up


      let targetRotQuat = this.snapRotation
         ? BABYLON.Quaternion.FromEulerVector(new BABYLON.Vector3(...this.snapRotation))
         : this.node.rotationQuaternion || BABYLON.Quaternion.FromEulerVector(this.node.rotation || BABYLON.Vector3.Zero()); // fallback: SnapZone rotation

      // Detach the object from any parent
      mesh.setParent(null);

      // Set physics body to static before moving
      if (mesh.physicsBody) {
         mesh.physicsBody.setMotionType(BABYLON.PhysicsMotionType.STATIC);
      }

      // Apply position and rotation
      mesh.position = targetPos;
      mesh.rotationQuaternion = targetRotQuat;

      // Recreate physics body with updated transform
      if (mesh.physicsBody) {
         setTimeout(() => {
            try {
               const boundingInfo = mesh.getBoundingInfo();
               const size = boundingInfo.boundingBox.extendSize.scale(2);

               const newBody = new BABYLON.PhysicsBody(mesh, BABYLON.PhysicsMotionType.DYNAMIC, false, this.scene);
               const newShape = new BABYLON.PhysicsShapeBox(
                  BABYLON.Vector3.Zero(),
                  mesh.rotationQuaternion || BABYLON.Quaternion.Identity(),
                  size,
                  this.scene
               );

               newShape.material = {
                  friction: mesh.physicsBody?.shape?.material?.friction || 0.5,
                  restitution: mesh.physicsBody?.shape?.material?.restitution || 0.1
               };

               newBody.shape = newShape;
               mesh.physicsBody = newBody;
            } catch (err) {
               console.error(`[SnapZoneActuator] Failed to recreate physicsBody:`, err);
            }
         }, 3000);
      }

      // Deactivate SnapZone after delay
      setTimeout(() => {
         if (typeof this.send === "function") {
            this.send("deactivate");
         }
      }, 2000);
   }


   trySnapIfOverlapping(mesh) {
      if (!this.getCurrentState || this.getCurrentState() !== "active") {
         console.warn(`[SnapZoneActuator] Skipping overlap check: current state is not 'active'`);
         return;
      }

      const snapMesh = this.node;
      if (!snapMesh.getBoundingInfo) {
         console.warn(`[SnapZoneActuator] '${snapMesh.name}' does not have bounding info`);
         return;
      }

      snapMesh.computeWorldMatrix(true);
      mesh.computeWorldMatrix(true);

      const snapBox = snapMesh.getBoundingInfo().boundingBox;
      const meshBox = mesh.getBoundingInfo().boundingBox;

      const intersects = BABYLON.BoundingBox.Intersects(snapBox, meshBox);

      if (intersects) {
         this.interpretAction("AttractTo", { mesh });
      }
   }
}
