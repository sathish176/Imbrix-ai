import { ChevronDown, ChevronUp, CloudRain, Droplets, Layers } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { DashboardResponse, LiveTankTick } from '../types';

interface DigitalTwin3DProps {
  dashboard: DashboardResponse | null;
  liveTanks: Record<number, LiveTankTick>;
}

type CameraPresetKey = 'overview' | 'rooftop' | 'tank' | 'pump' | 'recharge';

interface ComponentSpec {
  id: string;
  title: string;
  status: string;
  detail: string;
}

const CAMERA_PRESETS: Record<CameraPresetKey, { pos: [number, number, number]; target: [number, number, number]; label: string }> = {
  overview: { pos: [14, 10, 15], target: [0, 2.2, 0], label: 'Overview' },
  rooftop: { pos: [8, 12, 8], target: [-1.5, 6.2, 0], label: 'Rooftop' },
  tank: { pos: [9.5, 4.5, 7], target: [4.8, 2.3, 1.2], label: 'Storage Tank' },
  pump: { pos: [6.5, 2.5, 7.5], target: [2.2, 1.0, 2.8], label: 'Pump & Filter' },
  recharge: { pos: [9, 4.2, -7.5], target: [5.0, 0.4, -3.6], label: 'Recharge Pit' },
};

const _vec3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);

export const DigitalTwin3D: React.FC<DigitalTwin3DProps> = ({ dashboard, liveTanks }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<CameraPresetKey>('overview');
  const [exploded, setExploded] = useState(0);
  const [rainActive, setRainActive] = useState(true);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [selectedSpec, setSelectedSpec] = useState<ComponentSpec>({
    id: 'overview',
    title: 'Interactive 3D Hydrological Twin',
    status: 'Live Telemetry Synced',
    detail: 'Click any 3D component (Rooftop, Gutters, Filter, Storage Tank, Pump/Valve, Recharge Pit) to inspect sensor telemetry.',
  });

  const primaryTank = dashboard?.tanks?.[0];
  const live = primaryTank ? liveTanks[primaryTank.id] : undefined;
  const tankPct = live ? live.pct : primaryTank ? (primaryTank.current_level_litres / primaryTank.capacity_litres) * 100 : 71;
  const pumpRunning = (live ? live.pumpStatus : primaryTank?.pump_status) === 'running';
  const valveState = live ? live.valveStatus : primaryTank?.valve_status || 'open';
  const inflowLpm = live ? live.inflowLpm : dashboard?.latestReading?.inflow_lpm ?? 8.4;

  // Mutable refs for animation loop without tearing down WebGL
  const stateRef = useRef({
    tankPct,
    pumpRunning,
    valveState,
    inflowLpm,
    exploded: 0,
    rainActive: true,
    targetCamPos: new THREE.Vector3(...CAMERA_PRESETS.overview.pos),
    targetControls: new THREE.Vector3(...CAMERA_PRESETS.overview.target),
    cameraTransitioning: false,
  });

  useEffect(() => {
    stateRef.current.tankPct = tankPct;
    stateRef.current.pumpRunning = pumpRunning;
    stateRef.current.valveState = valveState;
    stateRef.current.inflowLpm = inflowLpm;
  }, [tankPct, pumpRunning, valveState, inflowLpm]);

  useEffect(() => {
    stateRef.current.exploded = exploded;
  }, [exploded]);

  useEffect(() => {
    stateRef.current.rainActive = rainActive;
  }, [rainActive]);

  const selectPreset = (key: CameraPresetKey) => {
    setPreset(key);
    const p = CAMERA_PRESETS[key];
    stateRef.current.targetCamPos.set(...p.pos);
    stateRef.current.targetControls.set(...p.target);
    stateRef.current.cameraTransitioning = true;
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Software WebGL detection
    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL context could not be initialized on this device.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D WebGL context was suspended.');
    };
    const handleContextRestored = () => setWebglError(null);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#071426');
    scene.fog = new THREE.FogExp2('#071426', 0.018);

    // Mandatory studio environment reflection
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 150);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 5;
    controls.maxDistance = 32;
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.addEventListener('start', () => {
      stateRef.current.cameraTransitioning = false;
    });

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemi = new THREE.HemisphereLight('#75E7FF', '#0a192f', 0.7);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff4e6', 2.0);
    keyLight.position.set(12, 18, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -14;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#00D9FF', 0.9);
    rimLight.position.set(-10, 8, -10);
    scene.add(rimLight);

    // Ground & Architectural Plinth
    const groundGeo = new THREE.PlaneGeometry(60, 60);
    const groundMat = new THREE.MeshStandardMaterial({ color: '#091a30', roughness: 0.9, metalness: 0.1 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(36, 36, '#123A58', '#0c243c');
    grid.position.y = 0.02;
    scene.add(grid);

    const clickableMeshes: THREE.Object3D[] = [];
    const registerClickable = (mesh: THREE.Object3D, spec: ComponentSpec) => {
      mesh.userData.spec = spec;
      clickableMeshes.push(mesh);
    };

    // 1. MULTI-PART ECO-BUILDING GROUP
    const buildingGroup = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#1e324a', roughness: 0.75, metalness: 0.1 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#1b5f8a',
      roughness: 0.1,
      metalness: 0.15,
      transmission: isSoftwareGl ? 0 : 0.45,
      transparent: true,
      opacity: 0.8,
    });
    const slabMat = new THREE.MeshStandardMaterial({ color: '#2b4766', roughness: 0.6, metalness: 0.25 });

    // Base plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.35, 5.8), slabMat);
    plinth.position.set(-1.5, 0.175, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    buildingGroup.add(plinth);

    // 3 Floors with glass core & concrete floor slabs
    for (let floor = 0; floor < 3; floor++) {
      const yBase = 0.35 + floor * 1.75;
      const glassCore = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.55, 4.8), glassMat);
      glassCore.position.set(-1.5, yBase + 0.775, 0);
      buildingGroup.add(glassCore);

      const floorPlate = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.22, 5.3), concreteMat);
      floorPlate.position.set(-1.5, yBase + 1.64, 0);
      floorPlate.castShadow = true;
      buildingGroup.add(floorPlate);
    }
    registerClickable(buildingGroup, {
      id: 'building',
      title: dashboard?.building?.name || 'Smart Catchment Building',
      status: 'Structural Envelope Nominal',
      detail: `${dashboard?.building?.floors || 3}-story eco-campus structure in ${dashboard?.building?.city || 'Coimbatore'}.`,
    });
    scene.add(buildingGroup);

    // 2. ROOFTOP CATCHMENT GROUP (separates upward on Exploded View)
    const rooftopGroup = new THREE.Group();
    const roofBase = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.25, 5.4), slabMat);
    roofBase.position.set(-1.5, 5.75, 0);
    roofBase.castShadow = true;
    rooftopGroup.add(roofBase);

    // Parapet walls + catchment basin
    const catchmentSurface = new THREE.Mesh(
      new THREE.BoxGeometry(5.9, 0.08, 4.9),
      new THREE.MeshStandardMaterial({ color: '#00a8cc', roughness: 0.3, metalness: 0.35 })
    );
    catchmentSurface.position.set(-1.5, 5.91, 0);
    rooftopGroup.add(catchmentSurface);

    // Gutters along east edge
    const metalMat = new THREE.MeshStandardMaterial({ color: '#7fa8c9', roughness: 0.25, metalness: 0.85 });
    const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 5.5), metalMat);
    gutter.position.set(1.78, 5.72, 0);
    rooftopGroup.add(gutter);

    registerClickable(rooftopGroup, {
      id: 'rooftop',
      title: 'Rooftop Catchment & Gutters',
      status: `${dashboard?.rooftop?.area_sqm || 640} m² · ${dashboard?.rooftop?.material || 'Concrete'}`,
      detail: `Runoff coeff ${dashboard?.rooftop?.runoff_coeff || 0.85} · Collection eff ${Math.round((dashboard?.rooftop?.collection_eff || 0.88) * 100)}%.`,
    });
    scene.add(rooftopGroup);

    // 3. PIPES & FIRST-FLUSH VORTEX FILTER
    const pipeMat = new THREE.MeshStandardMaterial({ color: '#00D9FF', roughness: 0.35, metalness: 0.65 });
    const downspoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.78, 5.65, 1.2),
      new THREE.Vector3(2.2, 4.9, 1.2),
      new THREE.Vector3(2.2, 2.7, 1.2),
      new THREE.Vector3(3.1, 2.7, 1.2),
    ]);
    const downspout = new THREE.Mesh(new THREE.TubeGeometry(downspoutCurve, 24, 0.11, 12, false), pipeMat);
    downspout.castShadow = true;
    scene.add(downspout);

    const filterGroup = new THREE.Group();
    const filterBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.35, 1.1, 20),
      new THREE.MeshStandardMaterial({ color: '#1b4965', roughness: 0.3, metalness: 0.75 })
    );
    filterBody.position.set(2.2, 3.3, 1.2);
    const filterCap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 20), metalMat);
    filterCap.position.set(2.2, 3.88, 1.2);
    filterGroup.add(filterBody, filterCap);
    registerClickable(filterGroup, {
      id: 'filter',
      title: 'First-Flush Vortex Filter',
      status: 'Vortex Screen Nominal',
      detail: 'Separates initial roof sediment and leaves before routing clean rainwater to the primary cistern.',
    });
    scene.add(filterGroup);

    // 4. STORAGE CISTERN WITH LIVE ANIMATED LIQUID LEVEL
    const tankGroup = new THREE.Group();
    const tankBase = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.25, 32), slabMat);
    tankBase.position.set(4.8, 0.125, 1.2);
    tankGroup.add(tankBase);

    const tankTopRing = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.08, 12, 36), metalMat);
    tankTopRing.rotation.x = Math.PI / 2;
    tankTopRing.position.set(4.8, 4.1, 1.2);
    tankGroup.add(tankTopRing);

    const tankShell = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 3.85, 32, 1, true),
      new THREE.MeshPhysicalMaterial({
        color: '#a8e6ff',
        roughness: 0.08,
        metalness: 0.05,
        transmission: isSoftwareGl ? 0 : 0.85,
        transparent: true,
        opacity: isSoftwareGl ? 0.32 : 0.42,
        depthWrite: false,
      })
    );
    tankShell.position.set(4.8, 2.18, 1.2);
    tankShell.renderOrder = 3;
    tankGroup.add(tankShell);

    const liquidHeightMax = 3.7;
    const liquidGeo = new THREE.CylinderGeometry(1.58, 1.58, 1, 32);
    const liquidMat = new THREE.MeshStandardMaterial({
      color: '#00D9FF',
      emissive: '#004e66',
      emissiveIntensity: 0.45,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.88,
    });
    const liquidMesh = new THREE.Mesh(liquidGeo, liquidMat);
    liquidMesh.position.set(4.8, 0.25, 1.2);
    tankGroup.add(liquidMesh);

    registerClickable(tankGroup, {
      id: 'tank',
      title: primaryTank?.name || 'Primary Cistern Alpha',
      status: `${Math.round(tankPct)}% Full`,
      detail: `Capacity ${(primaryTank?.capacity_litres || 25000).toLocaleString()} L · Ultrasonic ESP32 telemetry active.`,
    });
    scene.add(tankGroup);

    // 5. PUMP & MOTORIZED VALVE ASSEMBLY
    const pumpGroup = new THREE.Group();
    const pumpPipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(3.15, 0.5, 1.2),
      new THREE.Vector3(2.2, 0.5, 2.8),
      new THREE.Vector3(-0.2, 0.5, 2.8),
    ]);
    const pumpPipe = new THREE.Mesh(new THREE.TubeGeometry(pumpPipeCurve, 20, 0.09, 12, false), pipeMat);
    pumpGroup.add(pumpPipe);

    const pumpHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.68, 18),
      new THREE.MeshStandardMaterial({ color: '#00D69A', roughness: 0.3, metalness: 0.6 })
    );
    pumpHousing.rotation.z = Math.PI / 2;
    pumpHousing.position.set(2.2, 0.5, 2.8);
    pumpGroup.add(pumpHousing);

    const valveHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.08, 0.12),
      new THREE.MeshStandardMaterial({ color: '#FFAA33', roughness: 0.3, metalness: 0.7 })
    );
    valveHandle.position.set(3.2, 0.72, 1.2);
    pumpGroup.add(valveHandle);

    registerClickable(pumpGroup, {
      id: 'pump',
      title: 'Booster Pump & Motorized Valve',
      status: pumpRunning ? 'Pump Running' : 'Pump Standby',
      detail: `Valve state: ${valveState.replace('_', ' ')} · Hardware dry-run & overflow cutoffs locked.`,
    });
    scene.add(pumpGroup);

    // 6. SUBSURFACE RECHARGE PIT
    const rechargeGroup = new THREE.Group();
    const pitRim = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.25, 2.4), slabMat);
    pitRim.position.set(4.8, 0.125, -3.4);
    const pitGravel = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.18, 1.9),
      new THREE.MeshStandardMaterial({ color: '#00D69A', roughness: 0.85, metalness: 0.1 })
    );
    pitGravel.position.set(4.8, 0.2, -3.4);

    const overflowPipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(4.8, 3.6, -0.5),
      new THREE.Vector3(4.8, 3.6, -3.4),
      new THREE.Vector3(4.8, 0.5, -3.4),
    ]);
    const overflowPipe = new THREE.Mesh(
      new THREE.TubeGeometry(overflowPipeCurve, 20, 0.08, 10, false),
      new THREE.MeshStandardMaterial({ color: '#FFAA33', roughness: 0.4, metalness: 0.5 })
    );
    rechargeGroup.add(pitRim, pitGravel, overflowPipe);
    registerClickable(rechargeGroup, {
      id: 'recharge',
      title: 'Aquifer Recharge Pit & Overflow Weir',
      status: 'Infiltration Ready',
      detail: 'Diverts surplus storm runoff safely into permeable gravel strata to replenish groundwater.',
    });
    scene.add(rechargeGroup);

    // 7. INSTANCED RAIN & WATER FLOW PARTICLES (Zero GC in render loop)
    const rainCount = 120;
    const rainGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.45, 5);
    const rainMat = new THREE.MeshBasicMaterial({ color: '#75E7FF', transparent: true, opacity: 0.65 });
    const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
    rainMesh.frustumCulled = false;
    const rainOffsets = Array.from({ length: rainCount }, () => ({
      x: (Math.random() - 0.5) * 20,
      y: Math.random() * 14,
      z: (Math.random() - 0.5) * 16,
      speed: 7 + Math.random() * 5,
    }));
    scene.add(rainMesh);

    const flowCount = 30;
    const flowGeo = new THREE.SphereGeometry(0.09, 8, 8);
    const flowMat = new THREE.MeshBasicMaterial({ color: '#00D9FF' });
    const flowMesh = new THREE.InstancedMesh(flowGeo, flowMat, flowCount);
    flowMesh.frustumCulled = false;
    scene.add(flowMesh);

    // Raycaster click handler
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData.spec) {
          obj = obj.parent;
        }
        if (obj?.userData.spec) {
          setSelectedSpec(obj.userData.spec as ComponentSpec);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    // Resize handler
    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Continuous Animation Loop with Software-WebGL Pacing
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const st = stateRef.current;

      // Smooth camera transition
      if (st.cameraTransitioning) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, st.targetCamPos.x, 5, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, st.targetCamPos.y, 5, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, st.targetCamPos.z, 5, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, st.targetControls.x, 5, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, st.targetControls.y, 5, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, st.targetControls.z, 5, delta);
        if (camera.position.distanceTo(st.targetCamPos) < 0.08) {
          st.cameraTransitioning = false;
        }
      }

      // Exploded cutaway offset
      rooftopGroup.position.y = THREE.MathUtils.damp(rooftopGroup.position.y, st.exploded * 2.4, 6, delta);

      // Liquid tank level scaling
      const targetH = Math.max(0.12, (st.tankPct / 100) * liquidHeightMax);
      liquidMesh.scale.y = THREE.MathUtils.damp(liquidMesh.scale.y, targetH, 5, delta);
      liquidMesh.position.y = 0.25 + liquidMesh.scale.y * 0.5;
      liquidMat.color.set(st.tankPct >= 90 ? '#FFAA33' : st.tankPct <= 18 ? '#FF4D5A' : '#00D9FF');

      // Pump & Valve visual state
      (pumpHousing.material as THREE.MeshStandardMaterial).color.set(st.pumpRunning ? '#00D69A' : '#355c7d');
      valveHandle.rotation.y = THREE.MathUtils.damp(
        valveHandle.rotation.y,
        st.valveState === 'open' ? 0 : Math.PI / 2,
        8,
        delta
      );

      // Rain droplets instanced update
      rainMesh.visible = st.rainActive;
      if (st.rainActive) {
        for (let i = 0; i < rainCount; i++) {
          const r = rainOffsets[i];
          r.y -= r.speed * delta;
          if (r.y < 0.2) r.y = 13 + Math.random() * 2;
          _vec3.set(r.x, r.y, r.z);
          _mat4.compose(_vec3, _quat, _scale);
          rainMesh.setMatrixAt(i, _mat4);
        }
        rainMesh.instanceMatrix.needsUpdate = true;
      }

      // Flow droplets along downspout curve
      flowMesh.visible = st.inflowLpm > 0.2 || st.rainActive;
      if (flowMesh.visible) {
        for (let i = 0; i < flowCount; i++) {
          const t = ((elapsed * 0.35 + i / flowCount) % 1);
          downspoutCurve.getPointAt(t, _vec3);
          _mat4.compose(_vec3, _quat, _scale);
          flowMesh.setMatrixAt(i, _mat4);
        }
        flowMesh.instanceMatrix.needsUpdate = true;
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative h-[calc(100vh-7.5rem)] min-h-[540px] w-full overflow-hidden rounded-2xl border border-cyan-400/20 bg-[#071426]">
      {/* Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="h-full w-full" />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#071426]/95 p-6 text-center text-sm text-slate-300">
          {webglError}
        </div>
      )}

      {/* Top-Left Minimal Spec Inspector (No backdrop-blur over WebGL) */}
      <div className="pointer-events-auto absolute left-4 top-4 max-w-sm rounded-xl border border-cyan-400/25 bg-[#071426]/90 p-4">
        <div className="text-xs font-medium text-[#00D9FF]">{selectedSpec.status}</div>
        <h3 className="font-display mt-0.5 text-base font-bold text-white">{selectedSpec.title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-300">{selectedSpec.detail}</p>
        <div className="mt-2.5 flex items-center gap-4 border-t border-white/10 pt-2 font-mono text-xs tabular-nums text-slate-200">
          <span>Level: {tankPct.toFixed(1)}%</span>
          <span>Inflow: {inflowLpm} L/min</span>
          <span>Pump: {pumpRunning ? 'ON' : 'IDLE'}</span>
        </div>
      </div>

      {/* Collapsible Unified Bottom Control Dock */}
      <div
        className="pointer-events-auto absolute bottom-4 left-1/2 w-[min(900px,94%)] -translate-x-1/2 transition-transform duration-300"
        style={{ transform: hudCollapsed ? 'translate(-50%, calc(100% - 34px))' : 'translate(-50%, 0)' }}
      >
        <div className="flex justify-center">
          <button
            onClick={() => setHudCollapsed((c) => !c)}
            className="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-cyan-400/25 bg-[#0D223B]/95 px-4 py-1 text-xs font-medium text-cyan-200 hover:text-white"
          >
            {hudCollapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" /> Show Controls
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" /> Hide Controls
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-400/25 bg-[#0D223B]/95 px-4 py-3">
          {/* Camera View Presets */}
          <div className="flex flex-wrap items-center gap-1">
            {(Object.keys(CAMERA_PRESETS) as CameraPresetKey[]).map((k) => (
              <button
                key={k}
                onClick={() => selectPreset(k)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  preset === k ? 'bg-[#00D9FF] text-[#071426]' : 'bg-[#071426] text-slate-300 hover:text-white'
                }`}
              >
                {CAMERA_PRESETS[k].label}
              </button>
            ))}
          </div>

          {/* Cutaway Slider + Rain Toggle */}
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <Layers className="h-3.5 w-3.5 text-cyan-300" />
              <span>Explode</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={exploded}
                onChange={(e) => setExploded(Number(e.target.value))}
                className="w-20 accent-[#00D9FF]"
              />
            </label>

            <button
              onClick={() => setRainActive((r) => !r)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                rainActive
                  ? 'border-[#00D9FF]/50 bg-[#00D9FF]/15 text-[#00D9FF]'
                  : 'border-white/15 bg-[#071426] text-slate-300'
              }`}
            >
              {rainActive ? <CloudRain className="h-3.5 w-3.5" /> : <Droplets className="h-3.5 w-3.5" />}
              {rainActive ? 'Rain Active' : 'Rain Off'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
