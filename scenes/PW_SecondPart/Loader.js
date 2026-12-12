// AUTHOR: WALTER TERKAJ <walter.terkaj@stiima.cnr.it>
// License: CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/)

import {
   getLocalUri,
} from './Utilities.js';
import { Matrix3, Vector3, EulerYXZ } from './MathUtilities.js';


function splitModelReference(file) {
   const value = String(file || "");
   const index = value.indexOf("#");

   if (index === -1) {
      return {
         baseFile: value,
         fragment: null
      };
   }

   return {
      baseFile: value.slice(0, index),
      fragment: value.slice(index + 1) || null
   };
}

function tagSemanticNode(node) {
   node.metadata ??= {};
   node.metadata.vebRole = "assetRoot";
   node.metadata.datagenRenderable = false;
}
function tagRenderableNode(mesh, forceSolidMask = true) {
   mesh.metadata ??= {};
   mesh.metadata.vebRole = "renderMesh";
   mesh.metadata.datagenRenderable = true;
   mesh.metadata.datagenForceSolidMask = forceSolidMask;
}
function tagHelperNode(node) {
   node.metadata ??= {};
   node.metadata.vebRole = "helper";
   node.metadata.datagenRenderable = false;
}



/******* get Local Uri ******/
export function getActualScaling(node) {

   let scaling = new BABYLON.Vector3(1, 1, 1);
   // console.log("is Camera?",node.getClassName().includes("Camera"));

   // if(!node.getClassName().includes("Camera")){
   let currentNode = node;
   while (currentNode != null) {
      if (currentNode.scaling)
         scaling.multiplyInPlace(currentNode.scaling);
      currentNode = currentNode.parent;
   }
   // }
   return scaling;
}
export function getNodeByID(scene, id) {
   // let res = scene.getNodeByID(id);
   let res = scene.getMeshByID(id);
   if (!res) {
      res = scene.getTransformNodeByID(id);
      //console.log('getTransformNodeByID:', id, res)
   }
   if (!res) {
      res = scene.getMeshByName(id);
      //console.log('getMeshByName:', id, res)
   }
   if (!res) {
      res = scene.getTransformNodeByName(id);
      //console.log('getTransformNodeByName:', id, res)
   }
   if (!res) {
      res = scene.getCameraByID(id);
      //console.log('getCameraByID:', id, res)
   }
   if (!res) {
      res = scene.getCameraByName(id);
      //console.log('getCameraByName:', id, res)
   }
   //console.log('getNodeByID:', id,res)
   return res;
}

export function getNodeRotationQuaternion(node) {

   let quat = new BABYLON.Quaternion(0, 0, 0, 1);
   if (node.rotationQuaternion) {
      quat = node.rotationQuaternion.clone();
   }
   else if (node.rotation) {
      quat = BABYLON.Quaternion.FromEulerVector(node.rotation.clone())
   }
   return quat;
}
export function setNodeRotationQuaternion(node, quat) {
   node.rotationQuaternion = quat.clone();
   //if (node.rotationQuaternion) {
   //    node.rotationQuaternion = quat.clone();
   //}
   //else if (node.rotation) {
   //    node.rotation = quat.toEulerAngles();
   //}
}

export function hasPlacementChanged(newNode, prevNode, threshold = 0.000001) {
   //if (!newNode.position.equals(prevNode.position))
   //    return true;
   if (BABYLON.Vector3.DistanceSquared(newNode.position, prevNode.position) > threshold) {
      //console.log(`   The movement distance is: `, BABYLON.Vector3.DistanceSquared(newNode.position, prevNode.position));
      return true;
   }

   let quat1 = new BABYLON.Quaternion(0, 0, 0, 1);
   let quat2 = new BABYLON.Quaternion(0, 0, 0, 1);
   if (newNode.rotationQuaternion) {
      quat1 = newNode.rotationQuaternion;
   }
   else if (newNode.rotation) {
      quat1 = BABYLON.Quaternion.FromEulerVector(newNode.rotation)
   }
   if (prevNode.rotationQuaternion) {
      quat2 = prevNode.rotationQuaternion;
   }
   else if (prevNode.rotation) {
      quat2 = BABYLON.Quaternion.FromEulerVector(prevNode.rotation)
   }
   // Compute the dot product between the current and previous quaternion
   const dot = BABYLON.Quaternion.Dot(quat1, quat2);
   // Check if the dot product indicates significant angular difference
   if (Math.abs(dot) < (1 - threshold)) {
      // Update the stored quaternion
      //console.log(newNode.id, quat1, quat2);
      //console.log(`   The rotation distance is: `, dot);
      return true; // Significant change detected
   }

   return false;
}

export function getRelativePosition(reference, relative) {

   let result = {}
   //if (!reference) return result;
   if (!relative) return result;

   //console.log("reference-relative", reference,relative)

   if (reference == relative) {
      result.rotation = new BABYLON.Vector3(0, 0, 0);
      result.position = new BABYLON.Vector3(0, 0, 0);
      //result.scaling = new BABYLON.Vector3(1, 1, 1);
   }
   else {

      let meshRef = null;
      if (reference)
         meshRef = reference.clone(reference.id + "_ref", reference.parent, true);
      let meshRelative = relative.clone(relative.id + "_rel", relative.parent, true);


      //let c = relative.parent;
      //relative.setParent(reference);

      meshRelative.setParent(meshRef);

      let itsRotation = meshRelative.rotation.clone();
      let itsPosition = meshRelative.position.clone();
      let itsScaling = meshRelative.scaling.clone();
      if (meshRelative.parent) {
         let hierchyscaling = getActualScaling(meshRelative.parent);
         itsScaling.multiplyInPlace(hierchyscaling);
         itsPosition.multiplyInPlace(hierchyscaling);
      }

      result.rotation = [itsRotation.x, itsRotation.y, itsRotation.z];
      result.position = [itsPosition.x, itsPosition.y, itsPosition.z];
      ////result.scaling = [itsScaling.x, itsScaling.y, itsScaling.z];
      //relative.setParent(c)

      if (meshRef)
         meshRef.dispose();
      meshRelative.dispose();
   }

   return result;
}




export function getChildrenAll(node, includeItself = false, excludedChildren = []) {
   //console.log("excludedChildren", excludedChildren)
   let children = [];
   if (node == null)
      return children;
   // console.log("ClassName: ", node.getClassName());
   if (!node.getClassName().includes("Material") && !node.getClassName().includes("Texture")) {
      for (const child of node.getChildren()) {
         if (excludedChildren.includes(child)) {
            //console.log(child.id +' is INCLUDED in the excludedChildren. ************');
         } else {
            //console.log(child.id +'is not included in the excludedChildren.');
            children = children.concat(child, getChildrenAll(child));
         }
      }
   }
   if (includeItself)
      children = children.concat(node);
   return children;
}
export function getChildrenAllSerializeable(node, includeItself = false, excludedChildren = []) {
   let children = getChildrenAll(node, includeItself, excludedChildren);
   let result = children.filter(node => node.donotserialize !== true);
   return result;
}
export function getChildrenAllMesh(node, includeItself = false, excludedChildren = []) {
   let children = getChildrenAll(node, includeItself, excludedChildren);
   let result = children.filter(node => "getVerticesData" in node);
   return result;
}

export function getChildrenAllPhysicsControlled(node, includeItself = false) {
   let children = [];
   if (node == null)
      return children;
   // console.log("ClassName: ", node.getClassName());
   if (!node.getClassName().includes("Material") && !node.getClassName().includes("Texture")) {
      for (const child of node.getChildren()) {
         if (!hasPhysics(child))
            children = children.concat(child, getChildrenAllPhysicsControlled(child));
      }
   }
   if (includeItself)
      children = children.concat(node);
   return children;
}
export function getSerializeableNodeUp(node, includeItself = false) {
   //console.log("getSerializeableNodeUp:", node.id);
   if (!node.donotserialize && includeItself && !node.parentObject) {
      return node;
   }
   else {
      // console.log("parent:",'parent' in node);
      if (node.parent == null) {
         return node;
      }
      if (node.parentObject) {
         if (node.parentObject != node.parent.id) {
            return node;
         }
      }
      return getSerializeableNodeUp(node.parent, true);
   }
}
export function getFirstSerializeableNodeUp(node, includeItself = false) {
   //console.log("getFirstSerializeableNodeUp:", node.id);
   if (!node.donotserialize && includeItself) {
      return node;
   }
   else {
      // console.log("parent:",'parent' in node);
      if (node.parent == null) {
         return node;
      }
      if (node.parentObject) {
         if (node.parentObject != node.parent.id) {
            return node;
         }
      }
      return getFirstSerializeableNodeUp(node.parent, true);
   }
}
export function getFirstNodeUpWithStatechart(scene, node, includeItself = true) {
   let asset = getAssetFromNode(scene, node);
   //console.log("getFirstNodeUpWithStatechart:", node,asset );
   if (asset && asset.statechart && includeItself) {
      return node;
   }
   else {
      if (node.parent == null) {
         return node;
      }
      if (node.parentObject) {
         if (node.parentObject != node.parent.id) {
            return node;
         }
      }
      return getFirstNodeUpWithStatechart(scene, node.parent, true);
   }
   return null;
}
export function getAssetFromNode(scene, node) {
   const result = scene.assets.find(item => item.id == node.id);
   return result;
}

export function replaceMesh(scene, meshOld, meshNew, deleteOld) {

   meshNew.id = meshOld.id;
   meshNew.name = meshOld.name;
   meshNew.parent = meshOld.parent;
   meshNew.position = meshOld.position;
   meshNew.scaling = meshOld.scaling;
   meshNew.rotation = meshOld.rotation;
   meshNew.type = meshOld.type;
   meshNew.model = meshOld.model;
   meshNew.descr = meshOld.descr;
   meshNew.parentObject = meshOld.parentObject;
   meshNew.checkCollisions = meshOld.checkCollisions;
   meshNew.isPickable = meshOld.isPickable;
   // console.log(" ****** " + meshNew.id + " pickable = ",meshNew.isPickable);

   meshNew.scalingOrig = meshOld.scalingOrig;
   // meshNew.inScene = meshOld.inScene;
   meshNew.reservedDataStore = meshOld.reservedDataStore

   meshNew.filepath = meshOld.filepath;
   meshNew.donotserialize = false;

   meshNew.defaultPos = meshOld.defaultPos;
   meshNew.defaultRot = meshOld.defaultRot;
   meshNew.defaultSca = meshOld.defaultSca;

   if ("properties" in meshOld)
      meshNew.properties = meshOld.properties;


   // additional properties shown in INSPECTOR
   meshNew.inspectableCustomProperties = [
      {
         label: "OWL class",
         propertyName: "type",
         type: BABYLON.InspectableType.String,
      },
      {
         label: "Description",
         propertyName: "descr",
         type: BABYLON.InspectableType.String,
      },
      {
         label: "Link",
         propertyName: "link",
         type: BABYLON.InspectableType.String,
      }
   ];
   meshNew.setEnabled(meshOld.isEnabled())
   for (const child of meshOld.getChildren()) {
      child.parent = meshNew;
   }
   // console.log("   NEW mesh:", meshNew.id, " - parentObject:",meshNew.parentObject);



   if (deleteOld) {
      meshOld.dispose();
   }

   //// observer
   //meshNew.onAfterWorldMatrixUpdateObservable.add(function (evt) {
   //    console.log("Changed:", meshNew.name)
   //});

}



// /**
// * Import an object to a 3D scene.
// * @param  {BABYLON.Scene} scene The scene where the object is imported
// * @param  {Mesh} objId Mesh to be replaced
// */
export function import_OBJ2(scene, file) { // mapFileId, objId, filepath, mesh

   let t0 = performance.now();

   let loader = new BABYLON.AssetsManager(scene);
   scene.mapFileLoadStarted.set(file, true);
   let ObjLoader = loader.addMeshTask(file, "", scene.repo.mod3d, file);

   ObjLoader.onError = function (task, message, exception) {
      console.log("error load file: " + file);
      scene.mapFileLoaded.set(file, true);
      console.log(message, exception);
   }

   ObjLoader.onSuccess = function (task) {

      let t1 = performance.now();

      let mesharray = [];

      for (const item of task.loadedMeshes) {

         if (item.material == null) {
            let myMaterial = new BABYLON.StandardMaterial("myMaterial", scene);
            item.material = myMaterial;
            item.material.alpha = 0.;
            item.material.diffuseColor = new BABYLON.Color3(0, 0, 0);
            item.material.specularColor = new BABYLON.Color3(0, 0, 0);
         };
         mesharray.push(item);
      }
      let mergedmesh = BABYLON.Mesh.MergeMeshes(mesharray, true, true, undefined, false, true);
      if (!mergedmesh && mesharray.length > 0) {
         mergedmesh = mesharray[0];
      }

      // completed
      mergedmesh.setEnabled(false);
      scene.mapFileTemplate.set(file, mergedmesh);
      mergedmesh.donotserialize = true;
      mergedmesh.reservedDataStore = { hidden: true } // NOT show in Scene Explorer

      let t2 = performance.now();
      console.log("Loaded: " + file, "time:", (t2 - t0).toFixed(1), (t1 - t0).toFixed(1));

      // CLONE MESH
      for (const iter in (scene.mapFileMeshes.get(file))) {
         cloneMesh(scene, scene.mapFileMeshes.get(file)[iter], mergedmesh);
         // scene.render();
      }
      scene.mapFileLoaded.set(file, true);
      let t3 = performance.now();
      console.log(" cloned #" + scene.mapFileMeshes.get(file).length, "time:", (t3 - t2).toFixed(1));
   }


   loader.load();
}

export async function import_GLTF2(scene, file) { // mapFileId, objId, filepath, mesh

   //console.log("LOAD GLTF/GLB: " + scene.repo.mod3d + file);

   scene.mapFileLoadStarted.set(file, true);
   let t0 = performance.now();

   let loader = new BABYLON.AssetsManager(scene);

   // download manuale
   //const url = scene.repo.mod3d + file;
   //const response = await fetch(url);
   //const fileSizeBytes = Number(response.headers.get("content-length")) || 0;
   //const fileSizeMB = fileSizeBytes / (1024 * 1024);
   //const arrayBuffer = await response.arrayBuffer();
   //const tDownload = performance.now();
   const url = scene.repo.mod3d + file;
   const response = await fetch(url);
   const arrayBuffer = await response.arrayBuffer();
   // compressed size (bytes)
   const compressedfileSizeBytes = Number(response.headers.get("content-length")) || 0;
   const compressedfileSizeMB = compressedfileSizeBytes / (1024 * 1024);
   // real decoded size (bytes)
   const fileSizeBytes = arrayBuffer.byteLength;
   const fileSizeMB = fileSizeBytes / (1024 * 1024);
   const tDownload = performance.now();

   // MIME
   const mime = file.toLowerCase().endsWith(".glb") ? "model/gltf-binary" : "model/gltf+json";
   // File con nome + estensione
   const gltfFile = new File([arrayBuffer], file, { type: mime });
   const ObjLoader = loader.addMeshTask(file, "", "", gltfFile); // requiring downloaded file


   //let ObjLoader = loader.addMeshTask(file, "", scene.repo.mod3d, file);  // simple version that includes download



   ObjLoader.onError = function (task, message, exception) {
      console.log("error load file: " + file);
      scene.mapFileLoaded.set(file, true);
      console.log(message, exception);
   }

   //scene.startTimer("model3d");
   ObjLoader.onSuccess = function (tasks) {

      const t1 = performance.now();

      //scene.stats.addTime("model3d.download", tDownload - t0);
      //scene.stats.addTime("model3d.parse", t1 - tDownload);
      //scene.stats.addTime("model3d", t1 - t0);

      scene.stats.addCounter("model3d.N");
      scene.stats.addCounter("model3d.size.MB", fileSizeMB);
      scene.stats.addCounter("model3d.size.compressed.MB", compressedfileSizeMB);
      //console.log("  bytes (MB): ", fileSizeBytes, fileSizeMB);


      let rootmesh = null;
      let mesharray = [];

      // find root mesh
      for (const item of ObjLoader.loadedMeshes) {
         if (!item.parent) {
            rootmesh = item;
         }
      }

      //let rootmesh = new BABYLON.TransformNode("RootPhysicsNode", scene);
      //// Attach all meshes to the new root node
      //ObjLoader.loadedMeshes.forEach(mesh => {
      //    if (mesh.parent == null) {
      //        mesh.setParent(rootmesh);
      //    }
      //});

      //// Check if the root is an empty mesh (no geometry)
      //const rootTransform = new BABYLON.TransformNode(rootmesh.name, scene);
      //if (rootmesh instanceof BABYLON.Mesh && !rootmesh.geometry) {
      //    console.log("Converting root mesh to TransformNode:", rootmesh.name);
      //    // Copy transformations
      //    rootTransform.position.copyFrom(rootmesh.position);
      //    rootTransform.rotationQuaternion = rootmesh.rotationQuaternion ? rootmesh.rotationQuaternion.clone() : null;
      //    rootTransform.rotation = rootmesh.rotation.clone();
      //    rootTransform.scaling.copyFrom(rootmesh.scaling);
      //    rootTransform.parent = rootmesh.parent;
      //    // Reparent all children to the new TransformNode
      //    rootmesh.getChildren().forEach(child => {
      //        child.parent = rootTransform;
      //    });
      //    // Dispose of the dummy root mesh
      //    rootmesh.dispose();
      //    rootmesh = rootTransform;
      //}

      // completed
      rootmesh.setEnabled(false);
      rootmesh.name = getLocalUri(file);
      rootmesh.id = getLocalUri(file) + "$TemplateGLB$";
      scene.mapFileTemplate.set(file, rootmesh);
      scene.mapFileLoaded.set(file, true);
      rootmesh.donotserialize = true
      rootmesh.reservedDataStore = { hidden: true } // NOT show in Scene Explorer
      for (const child of getChildrenAll(rootmesh)) {
         child.reservedDataStore = { hidden: true } // NOT show in Scene Explorer
         child.donotserialize = true;
         child.id = child.id + "$TemplateGLB$"
         // shadows settings
         if ("shadowGenerator" in scene) {
            if (child.material) {

               // let groundMaterial = new BABYLON.StandardMaterial("mat"+child.name, scene);
               // groundMaterial.diffuseTexture = new BABYLON.Texture("textures/Concrete.jpg", scene);
               // groundMaterial.diffuseTexture.uScale = 6;
               // groundMaterial.diffuseTexture.vScale = 6;
               // groundMaterial.specularColor = new BABYLON.Color3(0, 0, 0);
               // child.material = groundMaterial;
               // child.receiveShadows = true;	

               if (scene.materialsSet.has(child.material.id)) {
                  // console.log("Material:",child.material.id,"ALREADY ADDED");
                  continue;
               }

               if (child.material.getClassName() == "PBRMaterial") {

                  //// OPTION 1
                  //child.material.usePhysicalLightFalloff = false;
                  //child.material.environmentIntensity = scene.settings.shadow.environmentIntensity;
                  //child.material.sheen.isEnabled = true;
                  //child.material.sheen.intensity = 0.55;

                  //// OPTION 2
                  //applyImportedPbrMaterialPolicy(child.material, scene);


                  //// OPTION 3
                  // Correct imported PBR materials without forcing sheen on all surfaces.
                  const envIntensity =
                     scene.settings?.shadow?.industrialRendering?.environmentIntensity ??
                     scene.settings?.shadow?.environmentIntensity ??
                     0.28;
                  applyVebMaterialCorrections(scene, {
                     fallbackEnvironmentIntensity: envIntensity,
                     disableForcedSheen: true
                  });



                  // console.log("Material of:");
                  // console.log(child);
                  // console.log("Material:",child.material.id);
                  scene.materialsSet.add(child.material.id);
                  /////scene.materialsArray.push(child.material.id)
                  // console.log("Material sizes:",scene.materialsMap.size,scene.materialsArray.length);
                  // console.log(child.material.getClassName());
                  // // // child.material.usePhysicalLightFalloff(false);
                  // // // child.material.reflectionTexture = BABYLON.CubeTexture.CreateFromPrefilteredData("textures/environment.dds", scene);
                  ////// child.material.environmentIntensity = 0.5;
                  // child.material.useLightmapAsShadowmap = true;
                  // child.receiveShadows = true;				
                  // console.log("  - receiveShadows");

                  // let pbr = new BABYLON.PBRMetallicRoughnessMaterial("pbr", scene);
                  // child.material = pbr;	
                  // pbr.baseColor = new BABYLON.Color3(1, 1, 1);
                  // pbr.metallic = 0.5;
                  // pbr.roughness = 0.5;
                  // pbr.environmentTexture = BABYLON.CubeTexture.CreateFromPrefilteredData("/textures/environment.dds", scene);
                  // pbr.metallicRoughnessTexture = new BABYLON.Texture("/textures/mr.jpg", scene);
                  // pbr._usePhysicalLightFalloff = false;
                  // pbr._environmentIntensity = 0.1;				

                  // let pbr = new BABYLON.PBRMaterial("pbr", scene);
                  // child.material = pbr;
                  // pbr.useRoughnessFromMetallicTextureAlpha = false;
                  // pbr.useRoughnessFromMetallicTextureGreen = true;
                  // pbr.useMetallnessFromMetallicTextureBlue = true;	
                  // pbr.baseColor = new BABYLON.Color3(1, 1, 1);
                  // pbr.metallic = 0.5;
                  // pbr.roughness = 0.5;
                  // pbr.reflectionTexture = BABYLON.CubeTexture.CreateFromPrefilteredData("/textures/environment.dds", scene);
                  // pbr.metallicTexture = new BABYLON.Texture("/textures/mr.jpg", scene);
                  // pbr.usePhysicalLightFalloff = false;
                  // pbr.environmentIntensity = 0.1;
               }
            }
         }
      }

      if (rootmesh != null) {

         let t2 = performance.now();
         console.log("[Loaded: " + file, "time (s):", ((t2 - t0) / 1000).toFixed(3), ((t1 - t0) / 1000).toFixed(3), ((t2 - t1) / 1000).toFixed(3), "]", fileSizeBytes, fileSizeMB);
         //console.log("  to be cloned:", scene.mapFileMeshes.get(file))

         // CLONE MESH
         //for (const iter in (scene.mapFileMeshes.get(file))) {
         //    //console.log("CLONE from import_GLTF2", scene.mapFileMeshes.get(file)[iter])
         //    cloneMesh(scene, scene.mapFileMeshes.get(file)[iter], rootmesh, false);
         //    // scene.render();
         //}
         //for (const iter in (scene.mapFileMeshes.get(file))) {
         //    const meshId = scene.mapFileMeshes.get(file)[iter];
         for (const meshId of scene.mapFileMeshes.get(file)) {
            const mesh = getNodeByID(scene, meshId);

            if (mesh?.metadata?.gltfComponent) {
               continue;
            }
            cloneMesh(scene, meshId, rootmesh, false);
         }


         let t3 = performance.now();
         //console.log("  [cloned #" + scene.mapFileMeshes.get(file).length + ')', "time (s):", ((t3 - t2) / 1000).toFixed(3),"]");
      }
      //console.log("  bytes (MB): ", fileSizeBytes, fileSizeMB);

   };

   loader.load();
}

function applyImportedPbrMaterialPolicy(material, scene) {
   // Applies only conservative VEB defaults, without destroying GLB-authored PBR tuning.
   if (!material || material.getClassName?.() !== "PBRMaterial") return;

   const shadow = scene.settings?.shadow || {};
   const pbr = shadow.pbr || {};

   if (typeof pbr.usePhysicalLightFalloff === "boolean") {
      material.usePhysicalLightFalloff = pbr.usePhysicalLightFalloff;
   }

   if (pbr.overrideEnvironmentIntensity === true &&
      typeof shadow.environmentIntensity === "number") {
      material.environmentIntensity = shadow.environmentIntensity;
   }

   if (pbr.forceSheen === true && material.sheen) {
      material.sheen.isEnabled = true;
      material.sheen.intensity = pbr.sheenIntensity ?? 0.55;
   } else if (material.sheen && pbr.disableForcedSheen !== false) {
      material.sheen.isEnabled = false;
      material.sheen.intensity = 0;
   }
}

function resolveVebAssetUrl(scene, path) {
   // Resolves relative industrial-rendering texture paths against the model repository.
   if (!path || path.includes("://") || path.startsWith("/")) return path;

   const base = scene?.repo?.mod3d || "./";
   return new URL(path, window.location.origin + "/" + base).href;
}

export function applyVebMaterialCorrections(scene, options = {}) {
   // Applies industrial PBR material corrections without changing scene geometry.
   const {
      fallbackEnvironmentIntensity = 0.28,
      disableForcedSheen = true
   } = options;

   for (const material of scene.materials || []) {
      if (material.getClassName?.() !== "PBRMaterial") continue;

      const profile = vebMaterialProfile(
         material.name || material.id || "",
         fallbackEnvironmentIntensity
      );

      material.usePhysicalLightFalloff = false;
      material.environmentIntensity = profile.environmentIntensity;

      if (disableForcedSheen && material.sheen) {
         material.sheen.isEnabled = false;
         material.sheen.intensity = 0;
      }

      if ("microSurface" in material && profile.microSurface !== undefined) {
         material.microSurface = profile.microSurface;
      }

      if ("specularIntensity" in material && profile.specularIntensity !== undefined) {
         material.specularIntensity = profile.specularIntensity;
      }
   }
}

function vebMaterialProfile(name, fallbackEnvironmentIntensity) {
   // Selects conservative industrial material parameters from material names.
   if (/rubber|belt/i.test(name)) {
      return {
         environmentIntensity: 0.18,
         microSurface: 0.18,
         specularIntensity: 0.12
      };
   }

   if (/matte red|red motor|motor cover/i.test(name) && /red/i.test(name)) {
      return {
         environmentIntensity: 0.18,
         microSurface: 0.16,
         specularIntensity: 0.12
      };
   }

   if (/darker motor|motor metal/i.test(name)) {
      return {
         environmentIntensity: 0.30,
         microSurface: 0.16
      };
   }

   if (/fastener|bolt|nut/i.test(name)) {
      return {
         environmentIntensity: 0.34,
         microSurface: 0.24
      };
   }

   if (/aluminum|steel|metal|brushed|satin/i.test(name)) {
      return {
         environmentIntensity: 0.34,
         microSurface: 0.20
      };
   }

   if (/polymer|plastic|support/i.test(name)) {
      return {
         environmentIntensity: 0.18,
         specularIntensity: 0.18
      };
   }

   return {
      environmentIntensity: fallbackEnvironmentIntensity
   };
}

export function applyVebIndustrialRendering(scene, options = {}) {
   // Applies the full industrial rendering preset: ground, image processing, and PBR corrections.
   const {
      floorWidthMeters = 24,
      floorHeightMeters = 24,
      floorAssetMeters = 24,
      unitsPerMeter = 1000,
      floorY = 0,
      albedoUrl = "assets/industrial_concrete_floor_24m_2m.png",
      normalUrl = "assets/industrial_concrete_floor_24m_2m_normal.png",
      bumpLevel = 0.03,
      specular = 0.06,
      specularPower = 34,
      exposure = 1,
      contrast = 1,
      environmentIntensity = 0.34
   } = options;

   const ground = scene.ground || scene.getMeshByName?.("ground");

   if (ground) {
      ground.position.y = floorY;
      ground.receiveShadows = true;

      const material = new BABYLON.StandardMaterial("industrialGroundMaterial", scene);
      const albedo = new BABYLON.Texture(resolveVebAssetUrl(scene, albedoUrl), scene, false, false, BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
      const normal = new BABYLON.Texture(resolveVebAssetUrl(scene, normalUrl), scene, false, false, BABYLON.Texture.TRILINEAR_SAMPLINGMODE);

      const uScale = floorWidthMeters / floorAssetMeters;
      const vScale = floorHeightMeters / floorAssetMeters;

      for (const texture of [albedo, normal]) {
         texture.wrapU = BABYLON.Texture.WRAP_ADDRESSMODE;
         texture.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
         texture.uScale = uScale;
         texture.vScale = vScale;
      }

      normal.gammaSpace = false;
      normal.level = bumpLevel;

      material.diffuseTexture = albedo;
      material.bumpTexture = normal;
      material.diffuseColor = new BABYLON.Color3(0.92, 0.90, 0.85);
      material.emissiveColor = new BABYLON.Color3(0.16, 0.16, 0.15);
      material.specularColor = new BABYLON.Color3(specular, specular, specular * 0.92);
      material.specularPower = specularPower;
      material.backFaceCulling = false;

      ground.material = material;

      if (floorWidthMeters && floorHeightMeters && unitsPerMeter) {
         ground.scaling.setAll(1);

         const width = floorWidthMeters * unitsPerMeter;
         const height = floorHeightMeters * unitsPerMeter;
         const bounds = ground.getBoundingInfo().boundingBox;

         const currentWidth = Math.max(1e-6, bounds.maximum.x - bounds.minimum.x);
         const currentHeight = Math.max(1e-6, bounds.maximum.z - bounds.minimum.z);

         ground.scaling.x = width / currentWidth;
         ground.scaling.z = height / currentHeight;
      }
   }

   const image = scene.imageProcessingConfiguration;
   if (image) {
      image.toneMappingEnabled = false;
      image.exposure = exposure;
      image.contrast = contrast;
   }

   scene.settings ??= {};
   scene.settings.shadow ??= {};
   scene.settings.shadow.environmentIntensity = environmentIntensity;

   applyVebMaterialCorrections(scene, {
      fallbackEnvironmentIntensity: environmentIntensity
   });

   return ground;
}


export async function cloneMesh(scene, newMeshId, sourceMesh, doNotCloneChildren = true, callback) { // sourceMeshId

   //console.log("### cloneMesh", newMeshId, sourceMesh);

   //console.log("ALL ASSETS1:", scene.assets);

   let replacedMesh = scene.getMeshByID(newMeshId) || scene.getTransformNodeByID(newMeshId);
   if (!replacedMesh) {
      console.error("cloneMesh: target not found", newMeshId);
      return;
   }

   let newCopy = sourceMesh.clone(replacedMesh.id, null, doNotCloneChildren);
   newCopy.setEnabled(true)

   newCopy.filepath = sourceMesh.filepath;
   newCopy.donotserialize = false;
   newCopy.inspectableCustomProperties = sourceMesh.inspectableCustomProperties;

   tagSemanticNode(newCopy);

   let allchildrenOld = getChildrenAll(replacedMesh);

   let allchildrenNew = getChildrenAll(newCopy);

   // check if node is hidden
   let inExplorer = true;
   if ('inExplorer' in replacedMesh) {
      inExplorer = replacedMesh.inExplorer
   }


   // REPLACE NODE
   replaceMesh(scene, replacedMesh, newCopy, true);
   //console.log(" * replaceMesh: " + replacedMesh.id);


   //console.log(" ****** " + newCopy.id + " pickable = ",newCopy.isPickable);

   // FIX CHILDREN
   let customPos = new Object();
   let customRot = new Object();
   let customSca = new Object();
   const customMesh = new Map();
   for (const child of allchildrenOld) {
      if (child.filepath) {
         let gltfNode = getLocalUri(child.filepath);
         if (gltfNode.length) {
            //customMesh[gltfNode] = child;
            customMesh.set(gltfNode, child);
            if (!child.defaultPos) {
               customPos[gltfNode] = child.position;
            }
            if (!child.defaultRot) {
               customRot[gltfNode] = child.rotation;
            }
            if (!child.defaultSca) {
               customSca[gltfNode] = child.scaling;
            }
         }
      }
   }
   //console.log("ALL ASSETS2:", scene.assets);
   let toBeRemoved = []
   if (!doNotCloneChildren) {
      for (const child of allchildrenNew) {

         //console.log(" * Process child " + child.id);

         child.setEnabled(true)
         let origId;
         if (!inExplorer)
            child.reservedDataStore = { hidden: true }
         if (child.name.includes(child.parent.id)) {
            origId = child.name.replace(child.parent.id + ".", "");
            child.newId = replacedMesh.id + child.name.replace(child.parent.id, "");
         }
         else {
            origId = child.name.replace(child.parent.name + ".", "");
            child.newId = replacedMesh.id + child.name.replace(child.parent.name, "");
         }

         // if root mesh is not pickable then apply to all children
         if (!newCopy.isPickable) {
            child.isPickable = false;
            // console.log(" ****** " + child.newId + " is NOT pickable");
         }

         //console.log("   * newId (1) " + child.newId);
         // Check if new ID is already in assets
         let origAsset = scene.assets.find(o => o.id === child.newId);
         if (origAsset) {
            let tmpnode = getNodeByID(scene, origAsset.id)
            //let existingChildren = tmpnode.getChildren();
            //console.warn("#### newId is already used in ASSETS:", child.newId);

            //customMesh[origId] = tmpnode;
            customMesh.set(origId, tmpnode);
            if (!tmpnode.defaultPos) {
               customPos[origId] = tmpnode.position;
            }
            if (!tmpnode.defaultRot) {
               customRot[origId] = tmpnode.rotation;
            }
            if (!tmpnode.defaultSca) {
               customSca[origId] = tmpnode.scaling;
            }
         }

         //if (origId in customMesh) {
         //    let orginalNode = customMesh[origId];
         if (customMesh.has(origId)) {

            let orginalNode = customMesh.get(origId);

            child.newId = orginalNode.id;

            //console.log("   * newId (2) " + child.newId);

            // Updated child-parent relations
            for (const directchild of orginalNode.getChildren()) {
               //console.log(directchild.id, "1_of", origId)
               if (directchild.filepath && directchild.filepath.includes("#"))
                  continue;
               //console.log(directchild.id, "2_of", origId)
               let hierchyscaling1 = getActualScaling(directchild.parent);
               directchild.parent = child;
               let hierchyscaling2 = getActualScaling(directchild.parent);
               let tmpscale = new BABYLON.Vector3(1, 1, 1);
               tmpscale.divideInPlace(hierchyscaling1);
               tmpscale.multiplyInPlace(hierchyscaling2);
               directchild.scalingOrig = directchild.scalingOrig * tmpscale.x;
               directchild.position.multiplyInPlace(hierchyscaling1);
               directchild.position.divideInPlace(hierchyscaling2);
            }



            // parentObject
            if (!orginalNode.parentObject) {
               //console.warn("   * NO parentObject");
               child.setParent(null);
               delete child.parentObject;
            }
            if (orginalNode.parentObject) {
               child.parentObject = orginalNode.parentObject;
            }


            // Position
            if (origId in customPos) {
               // console.log(" ** " + child.newId + " has CUSTOM POSITION:" + `${customPos[origId]}`);
               let hierchyscaling1 = getActualScaling(orginalNode);
               var hierchyscaling2 = getActualScaling(child);
               child.scalingOrig = orginalNode.scalingOrig;
               child.position = customPos[origId];
               child.position.multiplyInPlace(hierchyscaling1);
               child.position.divideInPlace(hierchyscaling2);
            }


            // Rotation
            if (origId in customRot) {
               child.rotation = customRot[origId];
               // console.log(" ** " + child.newId + " has CUSTOM ROTATION:" + `${customRot[origId]}`);
            }

            // TO DO: ADD SCALING

            child.type = orginalNode.type;
            child.model = orginalNode.model;
            child.descr = orginalNode.descr;
            child.checkCollisions = orginalNode.checkCollisions;

            if ("properties" in orginalNode)
               child.properties = orginalNode.properties;

            child.isPickable = orginalNode.isPickable;

            child.scalingOrig = orginalNode.scalingOrig;
            child.inspectableCustomProperties = [
               {
                  label: "OWL class",
                  propertyName: "type",
                  type: BABYLON.InspectableType.String,
               },
               {
                  label: "Description",
                  propertyName: "descr",
                  type: BABYLON.InspectableType.String,
               },
               {
                  label: "Link",
                  propertyName: "link",
                  type: BABYLON.InspectableType.String,
               }
            ]
            child.donotserialize = false;
            child.setEnabled(orginalNode.isEnabled())
            if (child.getVerticesData && child.getTotalVertices?.() > 0) {
               tagRenderableNode(child, true);
            }
            else {
               tagSemanticNode(child);
            }

            toBeRemoved.push(orginalNode);
         }
         else {
            child.donotserialize = true;

            if (child.getVerticesData && child.getTotalVertices?.() > 0) {
               tagRenderableNode(child, true);
            }
            else {
               child.metadata ??= {};
               child.metadata.vebRole = "helper";
               child.metadata.datagenRenderable = false;
            }
         }
      }
      for (const child of allchildrenNew) {
         child.id = child.newId;
         child.name = getLocalUri(child.newId);

         //// APPLY PHYSICS to children
         //if (hasPhysics(child)) {
         //    //console.log(" ****** ", scene.getPhysicsEngine());
         //    //if (!scene.getPhysicsEngine())
         //    //    await scene.setupPhysicsEngine();
         //    //console.log(" ****** ", scene.getPhysicsEngine().getPhysicsPlugin().name);
         //    console.log("  ** ", newCopy.id, child.id, hasPhysics(child));
         //    const plugin = scene.getPhysicsEngine()?.getPhysicsPlugin();
         //    //if (scene.getPhysicsEngine().getPhysicsPlugin().name == "HavokPlugin") {
         //    if (plugin instanceof BABYLON.HavokPlugin) {
         //        applyPhysicsv2(scene, child, callback)
         //    }
         //    else applyPhysics(scene, child)
         //}
      }
   }
   for (const item of toBeRemoved) {
      item.dispose();
   }
   //// shadow
   //if("shadowGenerator" in scene){
   //	var allchildrenFinal = getChildrenAll(newCopy, true);
   //	for (const child of allchildrenFinal) {
   //		if (child.getClassName() == 'Mesh') {
   //			// console.log(newCopy.id + " -> " + child.getClassName());
   //			for (const shadowgen of scene.shadowGenerator) {
   //				shadowgen.addShadowCaster(child);
   //				child.receiveShadows = true
   //				// console.log(child.id, "  - addShadowCaster");
   //			}
   //		}
   //	}
   //}
   if (scene.shadowGenerator?.length) {
      const allchildrenFinal = getChildrenAll(newCopy, true);
      for (const child of allchildrenFinal) {
         // Register any renderable mesh-like object, including cloned GLB parts.
         if (!child.getTotalVertices?.() || child.getTotalVertices() === 0) continue;
         if (child.metadata?.datagenRenderable === false) continue;
         if (child.reservedDataStore?.hidden === true) continue;

         for (const shadowgen of scene.shadowGenerator) {
            shadowgen.addShadowCaster(child, true);
         }
         child.receiveShadows = true;
      }
   }

   // APPLY PHYSICS
   //applyPhysics(scene, newCopy)
   //scene.physicsViewer = new BABYLON.Debug.PhysicsViewer(scene);
   //if (hasPhysics(newCopy)){      
   //    const plugin = scene.getPhysicsEngine()?.getPhysicsPlugin();
   //    if (plugin instanceof BABYLON.HavokPlugin) {
   //        applyPhysicsv2(scene, newCopy, callback)
   //    }
   //    else applyPhysics(scene, newCopy)
   //}
   //{
   //    var allchildrenFinal = getChildrenAll(newCopy, true);
   //    //console.log("AllChildren of", newCopy.id);
   //    //console.log("   ", allchildrenFinal);
   //    for (const child of allchildrenFinal) {
   //        //console.log("  * ", child.id, hasPhysics(child));
   //        if (hasPhysics(child)) {
   //            //console.log(" ****** ", scene.getPhysicsEngine());
   //            //if (!scene.getPhysicsEngine())
   //            //    await scene.setupPhysicsEngine();
   //            //console.log(" ****** ", scene.getPhysicsEngine().getPhysicsPlugin().name);
   //            console.log("  ** ", newCopy.id, child.id, hasPhysics(child));
   //            const plugin = scene.getPhysicsEngine()?.getPhysicsPlugin();
   //            //if (scene.getPhysicsEngine().getPhysicsPlugin().name == "HavokPlugin") {
   //            if (plugin instanceof BABYLON.HavokPlugin) {
   //                applyPhysicsv2(scene, child, callback)
   //            }
   //            else applyPhysics(scene, child)
   //        }
   //    }
   //}


   // cleaning to support masking for synthetic data generation
   for (const child of getChildrenAllMesh(newCopy, true)) {
      normalizeClonedRenderableMesh(child);
   }


   // Update rendering
   // console.log("RENDER",newMeshId);
   scene.dynamicRendering();


   return;
}

function normalizeClonedRenderableMesh(mesh) {
   if (!mesh || !mesh.getVerticesData || mesh.getTotalVertices?.() === 0) return;

   mesh.computeWorldMatrix(true);
   mesh.refreshBoundingInfo(true);

   mesh.renderOutline = false;
   mesh.renderOverlay = false;
   mesh.occlusionType = BABYLON.AbstractMesh.OCCLUSION_TYPE_NONE;

   if (mesh.edgesRenderer) {
      mesh.edgesRenderer.isEnabled = false;
   }

   tagRenderableNode(mesh, true);

   if (mesh.material) {
      mesh.material.backFaceCulling = false;
   }
}



export function hasPhysics(asset) {
   if (!asset)
      return false;
   let flag = false
   if ("properties" in asset && asset.properties) {
      //console.log("properties", asset.properties);
      if ("mass" in asset.properties || "friction" in asset.properties || "restitution" in asset.properties || "velocity" in asset.properties) {
         //console.log("properties", asset.properties.mass);
         flag = true
      }
   }
   return flag;
}




export function mergeNodesIntoOverlappingMesh(scene, rootNode, childMeshes = null) {
   try {
      // Collect all child meshes
      if (!childMeshes) {
         childMeshes = rootNode.getChildMeshes(false).filter(
            mesh => mesh.getClassName() === "Mesh" && mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind)
         );
      }

      //console.log("   Original child meshes", childMeshes.map(m => ({
      //    id: m.id,
      //    position: m.position.asArray(),
      //    absolutePosition: m.getAbsolutePosition().asArray()
      //})));

      if (childMeshes.length === 0) {
         console.warn("   No valid meshes found in hierarchy for", rootNode.id);
         childMeshes.push(rootNode)
         //return null;
      }


      // store placement of rootNode
      let originalPosition = rootNode.position.clone();
      let originalRotation = rootNode.rotation.clone();
      let originalRotationQuaternion = rootNode.rotationQuaternion ? rootNode.rotationQuaternion.clone() : null;

      // Set the position to the world origin
      rootNode.position.set(0, 0, 0);
      // Set the rotation to zero
      rootNode.rotation.set(0, 0, 0);
      if (rootNode.rotationQuaternion) {
         rootNode.rotationQuaternion = BABYLON.Quaternion.Identity();
      }

      // Clone child meshes and set absolute positions
      const clonedMeshes = childMeshes.map((mesh, index) => {
         const clone = mesh.clone(`${mesh.id}_clone_${index}`);
         //clone.setAbsolutePosition(mesh.getAbsolutePosition());
         //if (mesh.rotationQuaternion) {
         //    clone.rotationQuaternion = mesh.rotationQuaternion.clone();
         //} else {
         //    clone.rotation = mesh.rotation.clone();
         //}
         //clone.computeWorldMatrix(true);
         return clone;
      });


      //console.log("   Cloned meshes", clonedMeshes.map(m => ({
      //    id: m.id,
      //    absolutePosition: m.getAbsolutePosition().asArray(),
      //    rotation: m.rotationQuaternion ? m.rotationQuaternion.asArray() : m.rotation.asArray()
      //})));

      // Merge cloned meshes
      const mergedMesh = BABYLON.Mesh.MergeMeshes(
         clonedMeshes,
         true,  // dispose cloned meshes after merging
         true,  // allow 32-bit indices
         undefined, // no target mesh
         false, // don�t merge multimaterials
         false  // don�t preserve hierarchy (absolute positions set)
      );

      // Restore the original position and rotation
      rootNode.position.copyFrom(originalPosition);
      if (originalRotationQuaternion) {
         rootNode.rotationQuaternion.copyFrom(originalRotationQuaternion);
      } else {
         rootNode.rotation.copyFrom(originalRotation);
      }

      if (!mergedMesh) {
         console.error("   Failed to create merged mesh for", rootNode.id);
         return null;
      }

      mergedMesh.id = `${rootNode.id}_merged`;
      mergedMesh.name = `${rootNode.id}_merged`;
      //mergedMesh.isVisible = false; // Hide for physics; set to true to see it

      // safe for data generation
      tagHelperNode(mergedMesh);
      mergedMesh.isVisible = false;
      mergedMesh.visibility = 0;
      mergedMesh.isPickable = false;
      mergedMesh.donotserialize = true;
      mergedMesh.reservedDataStore = { hidden: true };


      // Bake the current transform into vertices (locks geometry at world positions)
      mergedMesh.bakeCurrentTransformIntoVertices();
      mergedMesh.computeWorldMatrix(true);

      // Move merged mesh to rootNode�s position with rootNode�s rotation
      mergedMesh.position = rootNode.position.clone();
      if (rootNode.rotationQuaternion) {
         mergedMesh.rotationQuaternion = rootNode.rotationQuaternion.clone();
      } else {
         mergedMesh.rotation = rootNode.rotation.clone();
      }
      mergedMesh.computeWorldMatrix(true);

      //console.log("   Created merged mesh", {
      //    id: mergedMesh.id,
      //    position: mergedMesh.position.asArray(),
      //    rotation: mergedMesh.rotationQuaternion ? mergedMesh.rotationQuaternion.asArray() : mergedMesh.rotation.asArray(),
      //    boundingCenter: mergedMesh.getBoundingInfo().boundingBox.centerWorld.asArray()
      //});

      return mergedMesh;
   } catch (error) {
      console.error("Error in mergeNodesIntoOverlappingMesh:", error);
      throw error;
   }
}

export function setBodyMass(node) {
   if (!node)
      return;
   if (node.physicsBody) {
      console.log("  setBodyMass", node.id)
      node.physicsBody.setMassProperties({
         mass: node.properties.mass,
         centerOfMass: new BABYLON.Vector3(0, 0, 0) // Relative to the body's local origin
      });
   }
}
export function applyPhysicsv2(scene, mesh, callback) {
   try {
      //console.log("#### applyPhysics (v2 Havok)", mesh.id);
      //console.log("#### applyPhysics (v2 Havok)", mesh.id, callback);


      if (!("properties" in mesh)) {
         console.log("   No physics properties defined for", mesh.id);
         return;
      }
      if (!scene.getPhysicsEngine()) {
         throw new Error("Physics engine not enabled in the scene");
      }

      // check
      if (scene.mapAssetPhysics.has(mesh.id)) {
         console.log("************* ALREADY APPLIED PHYSICS:", mesh.id);
         return
      }
      scene.mapAssetPhysics.set(mesh.id, true);

      // Extract physics properties
      const properties = mesh.properties;
      const mass = properties.mass !== undefined ? properties.mass : 0;
      const friction = properties.friction !== undefined ? properties.friction : 0;
      const restitution = properties.restitution !== undefined ? properties.restitution : 0;
      const velocity = properties.velocity ? new BABYLON.Vector3(properties.velocity[0], properties.velocity[1], properties.velocity[2]) : null;

      // Collect child meshes
      const childMeshes = [];
      const allChildrenControlled = getChildrenAllPhysicsControlled(mesh, false);
      for (const child of allChildrenControlled) {
         if (child.getClassName() === "Mesh" && child.getVerticesData(BABYLON.VertexBuffer.PositionKind)) {
            const volume = child.getBoundingInfo().boundingBox.extendSize.scale(2).multiply(new BABYLON.Vector3(1, 1, 1)).length();
            if (volume > 0.0000000001 && !hasPhysics(child) && !child.id.includes("_boxC")) {
               childMeshes.push(child);
            }
         }
      }

      //console.log("**** ", mesh.id, childMeshes)


      // CREATE PYSICS BODY
      let bodyall = null;
      let mergedMesh = null;
      if ("MotionType" in properties) {
         if (properties.MotionType == "DYNAMIC") {
            bodyall = new BABYLON.PhysicsBody(mesh, BABYLON.PhysicsMotionType.DYNAMIC, false, scene);

            //console.log("*** setCollisionCallbackEnabled (DYNAMIC):", mesh.id)
            bodyall.setCollisionCallbackEnabled(true);
            bodyall.setCollisionEndedCallbackEnabled(true);

            // add to set of updated assets
            scene.changed.add(mesh.id);
         }
         else if (properties.MotionType == "ANIMATED") {
            bodyall = new BABYLON.PhysicsBody(mesh, BABYLON.PhysicsMotionType.ANIMATED, false, scene);

            //console.log("*** setCollisionCallbackEnabled (ANIMATED):", mesh.id)
            bodyall.setCollisionCallbackEnabled(true);
            bodyall.setCollisionEndedCallbackEnabled(true);

            //bodyall.disablePreStep = false;
            bodyall.disablePreStep = false; // Enable automatic pre-step sync

            // Ensure the mesh's transform is up-to-date before the physics step
            scene.onBeforePhysicsObservable.add(() => {
               mesh.computeWorldMatrix(true); // Force world matrix update
            });

            //bodyall.setPrestepType(BABYLON.PhysicsPrestepType.ACTION)

            //scene.onBeforeRenderObservable.add(() => {
            //    if (bodyall) {
            //        // Get absolute (world) position
            //        const absolutePosition = mesh.getAbsolutePosition();
            //        // Get absolute (world) rotation
            //        let absoluteRotation;
            //        if (mesh.rotationQuaternion) {
            //            absoluteRotation = mesh.absoluteRotationQuaternion; // Requires computeWorldMatrix()
            //        } else {
            //            // If using Euler angles, convert to quaternion from world matrix
            //            mesh.computeWorldMatrix(true); // Ensure the world matrix is up-to-date
            //            absoluteRotation = BABYLON.Quaternion.FromRotationMatrix(mesh.getWorldMatrix());
            //        }
            //        // Update the physics body with absolute transform
            //        bodyall.setTargetTransform(absolutePosition, absoluteRotation);
            //    }
            //});
         }
         else if (properties.MotionType == "KINEMATIC")
            bodyall = new BABYLON.PhysicsBody(mesh, BABYLON.PhysicsMotionType.KINEMATIC, false, scene);
         else if (properties.MotionType == "STATIC")
            bodyall = new BABYLON.PhysicsBody(mesh, BABYLON.PhysicsMotionType.STATIC, false, scene);
         else
            bodyall = new BABYLON.PhysicsBody(mesh, BABYLON.PhysicsMotionType.STATIC, false, scene);
      }
      else {
         if (mesh.properties.mass) {
            mesh.properties.MotionType = "DYNAMIC";

            bodyall = new BABYLON.PhysicsBody(mesh, BABYLON.PhysicsMotionType.DYNAMIC, false, scene);

            //console.log("*** setCollisionCallbackEnabled (DYNAMIC):", mesh.id)
            bodyall.setCollisionCallbackEnabled(true);
            bodyall.setCollisionEndedCallbackEnabled(true);

            // add to set of updated assets
            scene.changed.add(mesh.id);
         }
         else {
            mesh.properties.MotionType = "STATIC";
            bodyall = new BABYLON.PhysicsBody(mesh, BABYLON.PhysicsMotionType.STATIC, false, scene);
         }
      }



      // SHAPE CONTAINER
      let isTrigger = false;
      if ("isTrigger" in properties) {
         isTrigger = properties.isTrigger;
         //console.log("* TRIGGER mesh:", mesh.id, isTrigger)
      }

      // ADD CHILD SHAPE
      if (childMeshes.length === 0) {
         const shape = new BABYLON.PhysicsShapeMesh(mesh, scene);
         shape.material = { friction: mesh.properties.friction, restitution: mesh.properties.restitution };
         shape.name = mesh.id + "_shape"
         if (isTrigger) {
            shape.isTrigger = isTrigger;
            //console.log("+++",shape.name, "isTrigger", isTrigger)
         }
         //contShape.addChild(shape);
         bodyall.shape = shape;
      }
      else if (childMeshes.length > 0) {
         const contShape = new BABYLON.PhysicsShapeContainer(scene);
         //console.log("CHILDREN meshes of:", mesh.id, childMeshes)
         childMeshes.forEach((singlemesh) => {
            //let shape = new BABYLON.PhysicsShapeConvexHull(singlemesh, scene);
            //contShape.addChild(shape);
            let clonedemesh = mergeNodesIntoOverlappingMesh(scene, mesh, [singlemesh])

            // safe generation, even if temporary mesh
            if (!clonedemesh) {
               return;
            }
            tagHelperNode(clonedemesh);
            clonedemesh.isVisible = false;
            clonedemesh.visibility = 0;
            clonedemesh.isPickable = false;
            clonedemesh.donotserialize = true;
            clonedemesh.reservedDataStore = { hidden: true };

            //let shape = new BABYLON.PhysicsShapeConvexHull(clonedemesh, scene);
            //shape.material = { friction: mesh.properties.friction, restitution: mesh.properties.restitution };
            //contShape.addChild(shape);

            let shape = null;
            if ("ShapeType" in properties) {
               console.log("* ", mesh.id, "ShapeType", properties.ShapeType)
               if (properties.ShapeType == "MESH")
                  shape = new BABYLON.PhysicsShapeMesh(clonedemesh, scene);
               else if (properties.ShapeType == "CONVEX_HULL")
                  shape = new BABYLON.PhysicsShapeConvexHull(clonedemesh, scene);
               else if (properties.ShapeType == "BOX") {
                  // Ensure the clonedemesh's world matrix is up-to-date
                  clonedemesh.computeWorldMatrix(true);
                  // Get the bounding box of the clonedemesh
                  const boundingInfo = clonedemesh.getBoundingInfo();
                  const boundingBox = boundingInfo.boundingBox;
                  // Calculate the dimensions of the bounding box
                  const extents = boundingBox.extendSize.scale(2); // Full size (width, height, depth)
                  const width = extents.x;
                  const height = extents.y;
                  const depth = extents.z;
                  // Get the bounding box center in world space
                  const centerWorld = boundingBox.centerWorld;
                  // Convert the world-space center to local space relative to the clonedemesh
                  const inverseWorldMatrix = clonedemesh.getWorldMatrix().invert();
                  const centerLocal = BABYLON.Vector3.TransformCoordinates(centerWorld, inverseWorldMatrix);
                  // Create a box physics shape with an offset to match the bounding box center
                  shape = new BABYLON.PhysicsShapeBox(
                     centerLocal,                  // Offset to the barycenter in local space
                     new BABYLON.Quaternion(0, 0, 0, 1), // Identity quaternion (no rotation)
                     new BABYLON.Vector3(width, height, depth), // Extents of the box
                     scene
                  );
               }
               else
                  shape = new BABYLON.PhysicsShapeConvexHull(clonedemesh, scene);
            }
            else {
               shape = new BABYLON.PhysicsShapeConvexHull(clonedemesh, scene);
            }
            shape.material = { friction: mesh.properties.friction, restitution: mesh.properties.restitution };
            shape.name = singlemesh.id + "_shape"
            shape.isTrigger = isTrigger;
            contShape.addChild(shape);
            clonedemesh.dispose()
         });
         bodyall.shape = contShape;
      }
      else {
         // Get merged meshes
         mergedMesh = mergeNodesIntoOverlappingMesh(scene, mesh, childMeshes)

         if (!mergedMesh) {
            return;
         }
         tagHelperNode(mergedMesh);
         mergedMesh.isVisible = false;
         mergedMesh.visibility = 0;
         mergedMesh.isPickable = false;
         mergedMesh.donotserialize = true;
         mergedMesh.reservedDataStore = { hidden: true };

         // Create a physics shape from the merged mesh
         let mergedShape = null;
         if ("ShapeType" in properties) {
            console.log("**** ", mesh.id, "ShapeType", properties.ShapeType)
            if (properties.ShapeType == "MESH")
               mergedShape = new BABYLON.PhysicsShapeMesh(mergedMesh, scene);
            else if (properties.ShapeType == "CONVEX_HULL")
               mergedShape = new BABYLON.PhysicsShapeConvexHull(mergedMesh, scene);
            else if (properties.ShapeType == "BOX") {
               // Ensure the mergedMesh's world matrix is up-to-date
               mergedMesh.computeWorldMatrix(true);
               // Get the bounding box of the mergedMesh
               const boundingInfo = mergedMesh.getBoundingInfo();
               const boundingBox = boundingInfo.boundingBox;
               // Calculate the dimensions of the bounding box
               const extents = boundingBox.extendSize.scale(2); // Full size (width, height, depth)
               const width = extents.x;
               const height = extents.y;
               const depth = extents.z;
               // Get the bounding box center in world space
               const centerWorld = boundingBox.centerWorld;
               // Convert the world-space center to local space relative to the mergedMesh
               const inverseWorldMatrix = mergedMesh.getWorldMatrix().invert();
               const centerLocal = BABYLON.Vector3.TransformCoordinates(centerWorld, inverseWorldMatrix);
               // Create a box physics shape with an offset to match the bounding box center
               mergedShape = new BABYLON.PhysicsShapeBox(
                  centerLocal,                  // Offset to the barycenter in local space
                  new BABYLON.Quaternion(0, 0, 0, 1), // Identity quaternion (no rotation)
                  new BABYLON.Vector3(width, height, depth), // Extents of the box
                  scene
               );
            }
            else
               mergedShape = new BABYLON.PhysicsShapeConvexHull(mergedMesh, scene);
         }
         else {
            mergedShape = new BABYLON.PhysicsShapeConvexHull(mergedMesh, scene);
         }

         if (!mergedShape) {
            console.error("   Failed to create physics shape from merged mesh");
            mergedMesh.dispose();
            return;
         }
         else {
            //mergedShape.isTrigger = isTrigger;
            mergedShape.material = { friction: mesh.properties.friction, restitution: mesh.properties.restitution };
            mergedShape.name = mesh.id + "_shape"
         }

         console.log("   Created physics shape from merged mesh");

         //mergedMesh.position.z += 40;

         //mergedShape.isTrigger = isTrigger;
         //contShape.addChild(mergedShape);
         bodyall.shape = mergedShape;

         mergedMesh.dispose()
      }

      //if (isTrigger) {
      //    contShape.isTrigger = isTrigger;
      //}        



      //contShape.material = { friction: mesh.properties.friction, restitution: mesh.properties.restitution };

      //bodyall.shape = contShape;
      //bodyall.shape = mergedShape;

      //bodyall.setMassProperties({ mass: mesh.properties.mass });
      bodyall.setMassProperties({
         mass: 0,
         centerOfMass: new BABYLON.Vector3(0, 0, 0) // Relative to the body's local origin
      });

      if (scene.physicsSettings.viewer)
         scene.physicsViewer.showBody(bodyall);

      if (callback) {
         console.log("Callback in applyPhysics2")
         callback(mesh);
      }

      //// disable if not visible
      //if (!mesh.isVisible)
      //    if (bodyall.shape)
      //        bodyall.shape.setShapeEnabled(false);


      //const aggregate = new BABYLON.PhysicsAggregate(
      //    mergedMesh,
      //    BABYLON.PhysicsShapeType.MESH,
      //    //BABYLON.PhysicsShapeType.CONVEX_HULL,
      //    { mass, friction, restitution },
      //    scene
      //);
      //scene.physicsViewer.showBody(aggregate.body);


      //console.log("Physics applied successfully to mesh:", mesh.id, mesh.physicsBody);
      // console.log("Physics applied successfully to mesh:", mesh.id);
      return

   } catch (error) {
      console.error("Error in applyPhysics (v2 Havok):", error);
      throw error;
   }
}




export function applyPhysics(scene, mesh) {
   console.log("#### applyPhysics v1", mesh.id);

   if ("properties" in mesh) {

      //console.log("# apply Physics:", mesh.id);
      //console.log("******* PHYSICS properties", mesh.id, mesh.properties.mass, mesh.properties.restitution, mesh.properties.friction);

      let velocity = null;
      if ("velocity" in mesh.properties) {
         velocity = mesh.properties.velocity
         //console.log("velocity", velocity)
      }
      let childMeshes = []

      //childMeshes = mesh.getChildMeshes();
      let allchildrenFinal = getChildrenAll(mesh, false);
      //console.log("   allchildrenFinal", allchildrenFinal)
      let allchildrenFinalContr = getChildrenAllPhysicsControlled(mesh, false);
      //console.log("   childMeshes-PhControlled", allchildrenFinalContr)
      for (const child of allchildrenFinalContr) {
         //console.log("   - ", child.id, child.getClassName())
         if (child.getClassName().includes('Mesh')) {
            childMeshes.push(child)
         }
      }
      //console.log("   childMeshes", childMeshes)
      let boxColliders = Array(childMeshes.length)

      {
         let meshMinRoot = mesh.getBoundingInfo().boundingBox.minimum;
         let meshMaxRoot = mesh.getBoundingInfo().boundingBox.maximum;
         let volumeRoot = (meshMaxRoot.x - meshMinRoot.x) * (meshMaxRoot.y - meshMinRoot.y) * (meshMaxRoot.z - meshMinRoot.z)
         //console.log("  VOLUME of root mesh", volumeRoot)


         for (let i = 0; i < childMeshes.length; i++) {

            //console.log("     Child", childMeshes[i].id)
            if (hasPhysics(childMeshes[i]) && childMeshes[i] != mesh) {
               console.log("       * has its own physics ", hasPhysics(childMeshes[i]));
               continue
            }
            if (childMeshes[i].id.includes("_boxC"))
               continue

            let meshMin = childMeshes[i].getBoundingInfo().boundingBox.minimum;
            let meshMax = childMeshes[i].getBoundingInfo().boundingBox.maximum;
            let volume = (meshMax.x - meshMin.x) * (meshMax.y - meshMin.y) * (meshMax.z - meshMin.z)
            //console.log("        VOLUME", volume)
            if (volume < 0.0000000001) {
               console.log("   no volume")
               continue
            }

            boxColliders[i] = BABYLON.MeshBuilder.CreateBox(childMeshes[i].name + "_boxC", { width: meshMax.x - meshMin.x, height: meshMax.y - meshMin.y, depth: meshMax.z - meshMin.z }, scene);
            boxColliders[i].setParent(childMeshes[i])
            boxColliders[i].position = childMeshes[i].getBoundingInfo().boundingBox.center
            boxColliders[i].rotation = childMeshes[i].rotation.clone();
            //boxColliders[i].scaling = childMeshes[i].scaling.clone();
            boxColliders[i].scaling = new BABYLON.Vector3(1, 1, 1);

            //mesh.addChild(boxColliders[i]);
            boxColliders[i].setParent(null)

            boxColliders[i].isVisible = false;
            boxColliders[i].isPickable = false;
            boxColliders[i].donotserialize = true;
            boxColliders[i].reservedDataStore = { hidden: true }
            tagHelperNode(boxColliders[i]);

            if (!volumeRoot) {
               mesh.addChild(boxColliders[i]);
               //childMeshes[i].addChild(boxColliders[i]);
               let impostor = boxColliders[i].physicsImpostor = new BABYLON.PhysicsImpostor(boxColliders[i], BABYLON.PhysicsImpostor.BoxImpostor, {
                  mass: 0, friction: mesh.properties.friction // , restitution: mesh.properties.restitution
               }, scene);
            }
            else {
               let impostor = boxColliders[i].physicsImpostor = new BABYLON.PhysicsImpostor(boxColliders[i], BABYLON.PhysicsImpostor.BoxImpostor, {
                  mass: 0, friction: mesh.properties.friction, restitution: mesh.properties.restitution
               }, scene);
            }
         }


         if (volumeRoot < 0.0000000001) {
            //console.log(" --> ADD ROOT NoImpostor")
            let rootimpostor = mesh.physicsImpostor = new BABYLON.PhysicsImpostor(mesh, BABYLON.PhysicsImpostor.NoImpostor, {
               mass: mesh.properties.mass, restitution: mesh.properties.restitution, friction: mesh.properties.friction
            }, scene);
            if (velocity) {
               rootimpostor.setLinearVelocity(new BABYLON.Vector3(velocity[0], velocity[1], velocity[2]));
            }
         }
         else {
            //console.log(" --> ADD ROOT BoxImpostor")
            let boxCollider = BABYLON.MeshBuilder.CreateBox(mesh.name + "_boxCS", { width: meshMaxRoot.x - meshMinRoot.x, height: meshMaxRoot.y - meshMinRoot.y, depth: meshMaxRoot.z - meshMinRoot.z }, scene);
            boxCollider.setParent(mesh)
            boxCollider.position = mesh.getBoundingInfo().boundingBox.center
            boxCollider.rotation = mesh.rotation.clone();
            //boxCollider.scaling = mesh.scaling.clone();
            boxCollider.scaling = new BABYLON.Vector3(1, 1, 1);
            boxCollider.setParent(null);

            boxCollider.isVisible = false;
            boxCollider.isPickable = false;
            boxCollider.donotserialize = true;
            boxCollider.reservedDataStore = { hidden: true }
            tagHelperNode(boxCollider);

            boxCollider.physicsImpostor = new BABYLON.PhysicsImpostor(boxCollider, BABYLON.PhysicsImpostor.BoxImpostor, {
               mass: mesh.properties.mass, friction: mesh.properties.friction, restitution: mesh.properties.restitution
            }, scene);
            if ("velocity" in mesh.properties) {
               boxCollider.physicsImpostor.setLinearVelocity(new BABYLON.Vector3(velocity[0], velocity[1], velocity[2]));
            }

            boxCollider.setParent(mesh)

         }
      }


      if (childMeshes.length) {
         for (let i = 0; i < boxColliders.length; i++) {
            //console.log("boxCollider",i, boxColliders[i])
            if (boxColliders[i]) {
               //console.log(" -> not null")
               boxColliders[i].setParent(childMeshes[i])
            }
            else {
               console.log("boxCollider", i, boxColliders[i])
               console.log("  NO boxCollider in", boxColliders[i])
            }
         }
      }

   }
}

export function disposeNodeChildren(scene, node) {

   let allchildren = getChildrenAll(node);
   for (const item of allchildren) {
      item.dispose();
   }
}

export function import_3Dmodel(scene, file, callback) {

   if (file.toUpperCase().search(".OBJ") != -1) {
      // console.log("IMPORT .OBJ: " + file);
      import_OBJ2(scene, file, callback);
   }
   else if (file.toUpperCase().search(".GLB") != -1) {
      // console.log("IMPORT .GLB: " + file);
      import_GLTF2(scene, file, callback);
   }
   else if (file.toUpperCase().search(".GLTF") != -1) {
      // console.log("IMPORT .GLTF: " + file);
      import_GLTF2(scene, file, callback);
   }
   else {
      console.log("CANNOT LOAD: " + ids[0] + ", because format not supported: " + filepath);
   }
}

////export function loadMesh3D(scene, mesh, file, callback) {
////    //console.log("loadMesh3D", mesh, file, callback);
////	// CHECK map
////	if (!scene.mapFileMeshes.get(file)) {
////		scene.mapFileMeshes.set(file, []);
////		scene.mapFileLoadStarted.set(file, false);
////	}
////	// IMPORT mesh, if needed
////	if (!scene.mapFileLoadStarted.get(file)) {
////		if (file.toUpperCase().search("#") == -1) {
////            scene.mapFileLoaded.set(file, false);
////			import_3Dmodel(scene, file, callback);
////        }
////	}
////	// direct cloning if import already completed
////    if (scene.mapFileLoaded.get(file)) {
////        //console.log("CLONE from loadMesh3D", mesh.id)
////		cloneMesh(scene, mesh.id, scene.mapFileTemplate.get(file), false, callback);
////	}
////	else {
////		// add to queue
////		scene.mapFileMeshes.get(file).push(mesh.id);
////	}
////	return;
////}

//export function loadMesh3D(scene, mesh, file, callback) {
//    const { baseFile, fragment } = splitModelReference(file);
//    mesh.filepath = baseFile;
//    mesh.gltfComponent = fragment;
//    mesh.metadata ??= {};
//    mesh.metadata.gltfComponent = fragment;
//    if (!scene.mapFileMeshes.get(baseFile)) {
//        scene.mapFileMeshes.set(baseFile, []);
//        scene.mapFileLoadStarted.set(baseFile, false);
//    }
//    if (!scene.mapFileLoadStarted.get(baseFile)) {
//        scene.mapFileLoaded.set(baseFile, false);
//        import_3Dmodel(scene, baseFile, callback);
//    }
//    if (scene.mapFileLoaded.get(baseFile)) {
//        cloneMesh(scene, mesh.id, scene.mapFileTemplate.get(baseFile), false, callback);
//    }
//    else {
//        scene.mapFileMeshes.get(baseFile).push(mesh.id);
//    }
//    return;
//}

export function loadMesh3D(scene, mesh, file, callback) {

   const { baseFile, fragment } = splitModelReference(file);

   mesh.metadata ??= {};
   mesh.metadata.gltfBaseFile = baseFile;
   mesh.metadata.gltfComponent = fragment;

   // Keep the original component reference on the placeholder.
   // cloneMesh() uses child.filepath + getLocalUri(...) to match GLB children.
   mesh.filepath = file;

   // A file#component asset is a semantic placeholder.
   // It must NOT clone the whole GLB template independently.
   if (fragment) {
      tagSemanticNode(mesh);

      // Ensure the base GLB is loaded, but do not enqueue this component
      // for direct cloning. The parent GLB clone will consume this placeholder.
      if (!scene.mapFileMeshes.get(baseFile)) {
         scene.mapFileMeshes.set(baseFile, []);
         scene.mapFileLoadStarted.set(baseFile, false);
      }

      if (!scene.mapFileLoadStarted.get(baseFile)) {
         scene.mapFileLoaded.set(baseFile, false);
         import_3Dmodel(scene, baseFile, callback);
      }

      return;
   }

   if (!scene.mapFileMeshes.get(baseFile)) {
      scene.mapFileMeshes.set(baseFile, []);
      scene.mapFileLoadStarted.set(baseFile, false);
   }

   if (!scene.mapFileLoadStarted.get(baseFile)) {
      scene.mapFileLoaded.set(baseFile, false);
      import_3Dmodel(scene, baseFile, callback);
   }

   if (scene.mapFileLoaded.get(baseFile)) {
      cloneMesh(scene, mesh.id, scene.mapFileTemplate.get(baseFile), false, callback);
   }
   else {
      scene.mapFileMeshes.get(baseFile).push(mesh.id);
   }

   return;
}


export function generateAsset(scene, assetTemplate, position, rotation) {

   if (!assetTemplate) {
      console.warn("missing template to duplicate")
      return;
   }

   //console.log("function generateAsset", assetTemplate, position, rotation)

   let newId = generateUniqueNodeId(assetTemplate.id, scene)
   //console.log("  newId:", newId)
   let clonedNode = duplicateNode(scene, assetTemplate, newId, position, rotation);
   //console.log("  clonedNode:", clonedNode)
   //const clonedNode = assetTemplate.clone(assetTemplate.id + ".1a", null, false); // 'null' parent, 'false' to not clone children yet
   if (clonedNode) {
      scene.changed.add(clonedNode.id);
   }
}
function generateUniqueNodeId(template, scene) {
   //console.log("generateUniqueNodeId", template)
   let n = 1;
   let newId;
   do {
      newId = `${template}.${n}`;
      n++;
   } while (scene.getNodeById(newId)); // Check if the ID is already taken
   //} while (scene.getNodeByName(newId)); // Check if the ID is already taken
   //console.log(" ->  newId", newId)
   return newId;
}
// Function to duplicate a node with all its children
export function duplicateNode(scene, sourceNode, newId, position, rotation) {

   let clonedNode = new BABYLON.Mesh(newId, scene);

   clonedNode.isVisible = true;
   clonedNode.id = newId;
   clonedNode.name = getLocalUri(newId);
   clonedNode.parentObject = null;
   clonedNode.filepath = sourceNode.filepath;
   clonedNode.scalingOrig = sourceNode.scalingOrig;

   let itsScaling = new BABYLON.Vector3(clonedNode.scalingOrig, clonedNode.scalingOrig, clonedNode.scalingOrig);
   clonedNode.scaling = itsScaling;

   clonedNode.type = sourceNode.type;
   clonedNode.descr = sourceNode.descr;
   clonedNode.model = sourceNode.model;
   //clonedNode.defaultPos = defaultPos;
   //clonedNode.defaultRot = defaultRot;
   //clonedNode.defaultSca = defaultSca;

   // if building make not pickable
   if (clonedNode.type) {
      if (clonedNode.type.includes("IfcBuilding")) {
         clonedNode.checkCollisions = true;
         clonedNode.isPickable = false;
         console.log("  Building asset: " + assetId);
         scene.building = clonedNode.id;
      };
   }

   if ("properties" in sourceNode) {
      clonedNode.properties = sourceNode.properties
   }
   console.log("Duplicate Node. sourceNode Properties:", sourceNode.properties);
   console.log("Duplicate Node. clonedNode Properties:", clonedNode.properties);
   console.log("Duplicate Node. scalingOrig:", clonedNode.scalingOrig);

   if (position) {
      clonedNode.position = new BABYLON.Vector3(position[0], position[1], position[2]);
   }
   if (rotation) {
      clonedNode.rotation = new BABYLON.Vector3(rotation[0], rotation[1], rotation[2])
   }

   loadMesh3D(scene, clonedNode, clonedNode.filepath, (clonedNode) => { setBodyMass(clonedNode); });


   return clonedNode;
};


/******* load ASSET ******/
export function loadAsset(scene, assetId) {
   // check if already loaded
   let already = getNodeByID(scene, assetId);
   //console.log("   loadAsset", assetId, already);
   if (already) {
      return already;
   }
   // find asset properties
   let asset = scene.assets.find(o => o.id === assetId);
   if (!asset) {
      console.error("ASSET NOT FOUND with full URI:", assetId);
      asset = scene.assets.find(o => getLocalUri(o.id) === assetId);
      if (asset)
         console.warn("ASSET FOUND with local URI:", asset.id, "check local URI");
      else
         return null;
   }

   // Stats
   scene.stats.addCounter("asset.N")

   // populate Hierarchy
   let reltoID = null
   let parent = null
   if ("placementRelTo" in asset) {
      //console.log(assetId, " has  reltoID", asset.placementRelTo);
      if (asset.placementRelTo == assetId) {
         console.warn("Asset:", assetId, "has recursive placementRelTo")
         reltoID = "";
      }
      else if (asset.placementRelTo != "") {
         reltoID = asset.placementRelTo;
         //console.warn("Asset:", assetId, "has placementRelTo to asset to be loaded:", reltoID)
         parent = loadAsset(scene, reltoID);
      }
   }

   let defaultPos = false;
   let defaultRot = false;
   let defaultSca = false;
   let pos = asset["position"];
   if (!pos) {
      pos = [0, 0, 0];
      defaultPos = true;
   }
   else if (scene.inputZup) {
      let vec = new Vector3(pos);
      vec = vec.convertZupYup();
      pos = vec.toArray();
   }
   let sca = asset["scale"];
   if (!sca) {
      sca = [1, 1, 1];
      defaultSca = true;
   }
   let rot = asset["rotation"];
   if (!rot) {
      // console.log("DEFAULT ROTATION:", assetId,asset["rotation"]);
      rot = [0, 0, 0];
      defaultRot = true;
   }
   else if (scene.inputZup) {
      let vec = new EulerYXZ(rot);
      vec = vec.convertZupYup();
      rot = vec.toArray();
   }
   let parentObjectID = asset["parentObject"];
   // console.log("   asset:", assetId, " - parentObject:",parentObjectID);

   // FIND FILE
   let filepath = null;
   let fileunit = null;
   let meshstring = null;
   let scalingOrig = 1;
   {
      let tmpitem = assetId;
      while (tmpitem) {
         let tmpAsset = scene.assets.find(o => o.id === tmpitem);
         if (!tmpAsset)
            break;
         for (let l in tmpAsset["representations"]) {
            let tmpfile = tmpAsset["representations"][l]["file"];
            let tmpupper = tmpfile.toUpperCase();
            //console.log(assetId, "  tmpupper", tmpupper)
            if (tmpupper.includes(".OBJ") || tmpupper.includes(".GLB") || tmpupper.includes(".GLTF")) {

               filepath = tmpfile;
               fileunit = tmpAsset["representations"][l]["unit"] || 1;
               scalingOrig = fileunit / scene.UnitOfMeasureScale;
               break;
            }
            if (tmpupper.includes("(")) {
               meshstring = tmpfile;
               break;
            }
         }
         if (filepath) {
            //console.log(assetId, "FOUND FILE", filepath)
            break;
         }
         else tmpitem = tmpAsset["model"];
      }
      //console.log(assetId, "repr file", filepath)
   }
   ////////let empty = new BABYLON.TransformNode(assetId, scene);
   //let empty = new BABYLON.Mesh(assetId, scene);
   let empty = createMeshFromString(meshstring, assetId, scene)

   //empty.isVisible = false;

   empty.id = assetId;
   empty.name = getLocalUri(assetId);
   empty.parentObject = parentObjectID;
   empty.filepath = filepath;
   empty.scalingOrig = scalingOrig;

   let itsPosition = new BABYLON.Vector3(pos[0], pos[1], pos[2]);
   let itsScaling = new BABYLON.Vector3(sca[0] * scalingOrig, sca[1] * scalingOrig, sca[2] * scalingOrig);
   if (parent != null) {
      let hierchyscaling = getActualScaling(parent);
      empty.parent = parent;
      itsScaling.divideInPlace(hierchyscaling)
      itsPosition.divideInPlace(hierchyscaling)
      empty.position = itsPosition;
      empty.scaling = itsScaling;
   }
   else {
      empty.position = itsPosition;
      empty.scaling = itsScaling;
   }

   //empty.rotation.x = rot[0];
   //empty.rotation.y = rot[1];
   //empty.rotation.z = rot[2];
   empty.rotation.x = parseFloat(rot[0]);
   empty.rotation.y = parseFloat(rot[1]);
   empty.rotation.z = parseFloat(rot[2]);
   //empty.rotation = truncateVec3(empty.rotation,3)
   empty.getWorldMatrix(); // <- forces update


   empty.type = asset["type"];
   empty.descr = asset["descr"];
   empty.model = asset["model"];

   empty.defaultPos = defaultPos;
   empty.defaultRot = defaultRot;
   empty.defaultSca = defaultSca;

   // if building make not pickable
   if (empty.type) {
      if (empty.type.includes("IfcBuilding")) {
         empty.checkCollisions = true;
         empty.isPickable = false;
         console.log("  Building asset: " + assetId);
         scene.building = empty.id;
      };
   }
   // empty.isPickable = false;


   if ("properties" in asset) {
      empty.properties = asset.properties
   }
   if (meshstring && hasPhysics(empty)) {

      const plugin = scene.getPhysicsEngine()?.getPhysicsPlugin();
      //if (scene.getPhysicsEngine().getPhysicsPlugin().name == "HavokPlugin") {
      if (plugin instanceof BABYLON.HavokPlugin) {
         applyPhysicsv2(scene, empty)
      }
      else applyPhysics(scene, empty)
   }


   return getNodeByID(scene, assetId);
}
export function truncateVec3(vec, decimals = 4) {
   const factor = 10 ** decimals;
   return new BABYLON.Vector3(
      Math.trunc(vec.x * factor) / factor,
      Math.trunc(vec.y * factor) / factor,
      Math.trunc(vec.z * factor) / factor
   );
}
export function truncateMatrix(matrix, decimals) {
   const m = matrix.m.slice(); // Copy internal array
   const factor = Math.pow(10, decimals);
   for (let i = 0; i < 16; i++) {
      m[i] = Math.round(m[i] * factor) / factor;
   }
   return BABYLON.Matrix.FromArray(m);
}
function createMeshFromString(typeString, id, scene) {
   //console.log("createMeshFromString", id)
   let mesh = null;
   const parsed = parseMeshTypeString(typeString);
   if (!parsed) {
      //console.log(`Invalid type string '${typeString}'. Creating empty mesh.`,id);
      mesh = new BABYLON.Mesh(id, scene);
      mesh.isVisible = false;
      tagSemanticNode(mesh);
      return mesh;
   }

   const template = MeshTemplates[parsed.type];
   if (!template) {
      //console.log(`Unknown mesh type '${parsed.type}'. Creating empty mesh.`,id);
      mesh = new BABYLON.Mesh(id, scene);
      mesh.isVisible = false;
      tagSemanticNode(mesh);
      return mesh;
   }

   const options = template.args(parsed.params);
   console.log('Create mesh for', id, ' -- ', template.create, options);
   mesh = template.create(id, options, scene);
   tagRenderableNode(mesh, true);
   return mesh;
}
function parseMeshTypeString(typeString) {
   if (!typeString) return null;
   const match = typeString.trim().match(/^(\w+)\s*\(([^)]*)\)$/i);
   if (!match) return null;

   const type = match[1].toLowerCase();
   const rawParams = match[2].split(",").map(s => s.trim());

   return { type, params: rawParams };
}
const MeshTemplates = {
   "box": {
      create: BABYLON.MeshBuilder.CreateBox,
      args: ([size, width, height, depth]) => {
         const opts = {};
         if (size !== undefined) opts.size = parseFloat(size);
         if (width !== undefined) opts.width = parseFloat(width);
         if (height !== undefined) opts.height = parseFloat(height);
         if (depth !== undefined) opts.depth = parseFloat(depth);
         return opts;
      }
   },

   "sphere": {
      create: BABYLON.MeshBuilder.CreateSphere,
      args: ([diameter, segments, diameterX, diameterY, diameterZ]) => {
         const opts = {};
         if (diameter !== undefined) opts.diameter = parseFloat(diameter);
         if (segments !== undefined) opts.segments = parseInt(segments);
         if (diameterX !== undefined) opts.diameterX = parseFloat(diameterX);
         if (diameterY !== undefined) opts.diameterY = parseFloat(diameterY);
         if (diameterZ !== undefined) opts.diameterZ = parseFloat(diameterZ);
         return opts;
      }
   },

   "plane": {
      create: BABYLON.MeshBuilder.CreatePlane,
      args: ([width, height]) => {
         const opts = {};
         if (width !== undefined) opts.width = parseFloat(width);
         if (height !== undefined) opts.height = parseFloat(height);
         return opts;
      }
   },

   "cylinder": {
      create: BABYLON.MeshBuilder.CreateCylinder,
      args: ([height, diameterTop, diameterBottom, tessellation]) => {
         const opts = {};
         if (height !== undefined) opts.height = parseFloat(height);
         if (diameterTop !== undefined) opts.diameterTop = parseFloat(diameterTop);
         if (diameterBottom !== undefined) opts.diameterBottom = parseFloat(diameterBottom);
         if (tessellation !== undefined) opts.tessellation = parseInt(tessellation);
         return opts;
      }
   },

   "torus": {
      create: BABYLON.MeshBuilder.CreateTorus,
      args: ([diameter, thickness, tessellation]) => {
         const opts = {};
         if (diameter !== undefined) opts.diameter = parseFloat(diameter);
         if (thickness !== undefined) opts.thickness = parseFloat(thickness);
         if (tessellation !== undefined) opts.tessellation = parseInt(tessellation);
         return opts;
      }
   }
};


export function getOverallBoundingBox(nodes) {
   let min = new BABYLON.Vector3(Infinity, Infinity, Infinity);
   let max = new BABYLON.Vector3(-Infinity, -Infinity, -Infinity);

   nodes.forEach(node => {
      if (node.getBoundingInfo) { // Ensure the node has a bounding box
         let bbox = node.getBoundingInfo().boundingBox;

         let minWorld = bbox.minimumWorld;
         let maxWorld = bbox.maximumWorld;

         // Expand overall bounding box
         min.x = Math.min(min.x, minWorld.x);
         min.y = Math.min(min.y, minWorld.y);
         min.z = Math.min(min.z, minWorld.z);

         max.x = Math.max(max.x, maxWorld.x);
         max.y = Math.max(max.y, maxWorld.y);
         max.z = Math.max(max.z, maxWorld.z);
      }
   });

   // Create a new BoundingInfo from the min/max
   let overallBoundingInfo = new BABYLON.BoundingInfo(min, max);
   let overallBoundingBox = overallBoundingInfo.boundingBox;

   //console.log("Overall Bounding Box:", overallBoundingBox);
   return overallBoundingBox;
}
export function getNodeMaximalBoundingBox(node, excluded) {

   return getOverallBoundingBox(getChildrenAll(node, true, excluded))

   //let min = new BABYLON.Vector3(Number.MAX_VALUE, Number.MAX_VALUE, Number.MAX_VALUE);
   //let max = new BABYLON.Vector3(-Number.MAX_VALUE, -Number.MAX_VALUE, -Number.MAX_VALUE);

   //getChildrenAll(node, true, excluded).forEach((mesh) => {
   //    let res = scene.getMeshByID(mesh.id);
   //    if (res) {
   //        const boundingInfo = mesh.getBoundingInfo();
   //        const meshMin = boundingInfo.boundingBox.minimumWorld;
   //        const meshMax = boundingInfo.boundingBox.maximumWorld;

   //        min = BABYLON.Vector3.Minimize(min, meshMin);
   //        max = BABYLON.Vector3.Maximize(max, meshMax);

   //    }
   //});

   ////return BABYLON.Vector3.Center(min, max);
   //return { minimum: min, maximum: max }
}





export function updateAssets(scene) {

   //console.log("ALL CHANGED ASSETS:", scene.changed);
   //console.log("ALL ASSETS:", scene.assets);
   //console.log("Scene Id:", scene.sceneId);
   //console.log("ALL CHANGED ASSETS: n. ", scene.changed.size); // scene.changed
   //console.log("UnitOfMeasureScale", scene.UnitOfMeasureScale)

   for (const assetId of scene.changed) {

      updateAsset(assetId, scene);
   }

}






export function updateAsset(assetId, scene) {

   {

      let node = getNodeByID(scene, assetId)
      if (!node) {
         console.error("NODE NOT FOUND with full URI:", assetId);
         return;
      }
      //console.log("Asset: ", assetId, node);

      let asset = scene.assets.find(o => o.id === assetId);
      if (!asset) {
         //console.log("ASSET NOT FOUND with full URI:", assetId);
         asset = scene.assets.find(o => getLocalUri(o.id) === assetId);
         //if (asset)
         //    console.log("ASSET FOUND with local URI:", asset.id, "check local URI");
      }
      if (!asset) {
         //console.log("Missing Asset:", assetId, node);
         asset = new Object();
         asset.id = assetId;
         if (node.type)
            asset.type = node.type;
         else asset.type = "";
         node.parentObject = "";
         if (node.parent) {
            node.parentObject = node.parent.id;
         }
         scene.assets.push(asset)
         if (!node.scalingOrig)
            node.scalingOrig = 1;
         //console.log("ALL ASSETS:", scene.assets);
      }

      if (asset && node) {
         let itsPosition = node.position.clone();
         let itsScaling = node.scaling.clone();
         //console.log("   itsScaling1: ", itsScaling);
         if (node.parent) {
            asset.placementRelTo = node.parent.id;
            let hierchyscaling = getActualScaling(node.parent);
            itsScaling.multiplyInPlace(hierchyscaling);
            itsPosition.multiplyInPlace(hierchyscaling);
            // console.log("   parent: ", node.parent.id);
         }
         else {
            delete asset.placementRelTo;
            delete asset.parentObject;
            delete node.parentObject;
         }
         //console.log("   itsScaling2: ", itsScaling);
         //console.log("   placementRelTo: ", asset.placementRelTo);

         if (!asset.parentObject && node.parentObject) {
            asset.parentObject = node.parent.id;
            //console.log("   parentObject: ", asset.parentObject);
         }
         //asset.parentObject = node.parentObject;

         itsScaling.divideInPlace(new BABYLON.Vector3(node.scalingOrig, node.scalingOrig, node.scalingOrig));
         //console.log("   itsScaling3: ", itsScaling);
         //console.log("   scalingOrig: ", node.scalingOrig);
         if (!itsScaling.equalsToFloats(1, 1, 1))
            asset.scale = [itsScaling.x, itsScaling.y, itsScaling.z];
         else delete asset.scale;
         if (!itsPosition.equalsToFloats(0, 0, 0))
            asset.position = [itsPosition.x, itsPosition.y, itsPosition.z];
         else delete asset.position;

         //console.log("   position: ", asset.position);

         let rot = null;
         if (node.rotationQuaternion) {
            rot = node.rotationQuaternion.toEulerAngles();
         }
         else if (node.rotation) {
            rot = node.rotation;
         }
         if (rot && !rot.equalsToFloats(0, 0, 0)) {
            asset.rotation = [rot.x, rot.y, rot.z];
            // console.log("rotY2: ", rot.y);
         }
         else delete asset.rotation;

         //console.log("   rotation: ", asset.rotation);

         //if (!node.rotation.equalsToFloats(0, 0, 0)) {
         //    scene.assets[k]["rotation"] = [node.rotation.x, node.rotation.y, node.rotation.z];
         //    // console.log("rotY2: ", node.rotation.y);
         //}
         //else delete scene.assets[k]["rotation"];
      }
      return asset;
   }

}



export function findClosestLowerPoints(boxA, boxB) {
   // Get the world-space min and max points
   let minA = boxA.minimumWorld;
   let maxA = boxA.maximumWorld;
   let minB = boxB.minimumWorld;
   let maxB = boxB.maximumWorld;

   // Define the four lower points for each bounding box
   let lowerPointsA = [
      new BABYLON.Vector3((minA.x + maxA.x) / 2, minA.y, minA.z),
      new BABYLON.Vector3((minA.x + maxA.x) / 2, minA.y, maxA.z),
      new BABYLON.Vector3(minA.x, minA.y, (minA.z + maxA.z) / 2),
      new BABYLON.Vector3(maxA.x, minA.y, (minA.z + maxA.z) / 2)
   ];

   let lowerPointsB = [
      new BABYLON.Vector3((minB.x + maxB.x) / 2, minB.y, minB.z),
      new BABYLON.Vector3((minB.x + maxB.x) / 2, minB.y, maxB.z),
      new BABYLON.Vector3(minB.x, minB.y, (minB.z + maxB.z) / 2),
      new BABYLON.Vector3(maxB.x, minB.y, (minB.z + maxB.z) / 2)
   ];

   // Find the closest pair of points
   let closestA = null, closestB = null;
   let minDistance = Infinity;

   for (let pointA of lowerPointsA) {
      for (let pointB of lowerPointsB) {
         let distance = BABYLON.Vector3.Distance(pointA, pointB);
         if (distance < minDistance) {
            minDistance = distance;
            closestA = pointA;
            closestB = pointB;
         }
      }
   }

   //console.log("Closest lower points:");
   //console.log("Box A:", closestA);
   //console.log("Box B:", closestB);
   //console.log("Minimum Distance:", minDistance);

   let result = [closestA, closestB]
   return result
   //return { closestA, closestB, minDistance };
}