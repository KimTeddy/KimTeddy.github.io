// three-r170.js — Three.js r170 ES Modules bridge (exposes window.THREE + addons for page scripts)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

window.THREE = Object.assign({}, THREE, {
  OrbitControls,
  GLTFLoader,
  DRACOLoader,
  Reflector,
  CSS3DRenderer,
  CSS3DObject,
  mergeGeometries
});
