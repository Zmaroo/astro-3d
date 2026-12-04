"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, useTexture } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import * as THREE from "three";
import { useCallback, useRef, useState, type ComponentRef } from "react";

import { SkyObservationControls } from "@/components/SkyObservationControls";
import { useTime } from "@/components/timeContext";
import { getAllPlanetsEci } from "@/lib/ephemeris";

// Components
import { Earth } from "@/components/scene/Earth";
import { AsteroidBodies, AsteroidOverlayControls, useAsteroidPositions } from "@/components/scene/Asteroids";
import { ObjectLabel } from "@/components/scene/ObjectLabel";
import { Planets } from "@/components/scene/Planets";
import { ZodiacRing } from "@/components/scene/ZodiacRing";
import { directionToObservation, StarField } from "@/components/scene/StarField";
import { useScenePlanetPositions } from "@/components/scene/useScenePlanetPositions";
import type { AsteroidName, AsteroidPositions } from "@/lib/asteroids";
import type { AsteroidVector } from "@/lib/asteroidScene";
import { eclipticToScenePosition, SCENE_BODIES, type SceneBody, type ScenePlanetPositions, type SceneSkyRotation } from "@/lib/scenePlanetPositions";
import type { SkyObservationId } from "@/lib/skyObservations";
import { skyOrientation } from "@/lib/skyOrientation";

type RenderPositions = Record<SceneBody, THREE.Vector3>;
type SkyFocusRequest = { id: SkyObservationId };

function getRenderPositions(positions: ScenePlanetPositions | null, simDate: Date): RenderPositions {
    if (!positions) return getAllPlanetsEci(simDate);

    return Object.fromEntries(SCENE_BODIES.map((body) => [
        body, new THREE.Vector3(...eclipticToScenePosition(positions[body])),
    ])) as RenderPositions;
}

function MoonWithLogic({ position }: { position: THREE.Vector3 }) {
    const [hovered, setHovered] = useState(false);
    const moonRef = useRef<THREE.Mesh>(null!);
    const [moonAlbedo] = useTexture(["/textures/moon/moon_albedo.jpg"], (t) => {
        (t as unknown as THREE.Texture[])[0].colorSpace = THREE.SRGBColorSpace;
    });

    useFrame(() => {
        // Scale logic duplicated from original Scene.tsx
        // Moon is at ~0.00257 AU. Scale * 1000 = 2.57 units.
        const scale = 1000;
        if (moonRef.current) {
            moonRef.current.position.copy(position).multiplyScalar(scale);
            moonRef.current.rotation.y += 0.001;
        }
    });

    return (
        <mesh
            ref={moonRef}
            castShadow
            receiveShadow
            onPointerOver={(event) => {
                event.stopPropagation();
                setHovered(true);
            }}
            onPointerOut={(event) => {
                event.stopPropagation();
                setHovered(false);
            }}
        >
            <sphereGeometry args={[0.27, 64, 64]} />
            <meshStandardMaterial map={moonAlbedo} bumpMap={moonAlbedo} bumpScale={0.03} roughness={0.95} />
            <ObjectLabel name="Moon" visible={hovered} offset={[0, 0.6, 0]} />
        </mesh>
    );
}

function SceneContent({
    simDate, planetPositions, asteroidPositions, selectedAsteroid, onSelectAsteroid, onModelFailure,
    skyRotation, showSky, markerLayer, selectedObservation, onSelectObservation, focusRequest, showOrbitTrails,
}: {
    simDate: Date;
    planetPositions: RenderPositions;
    asteroidPositions: AsteroidPositions<AsteroidVector>;
    selectedAsteroid: AsteroidName | null;
    onSelectAsteroid: (name: AsteroidName) => void;
    onModelFailure: (name: AsteroidName) => void;
    skyRotation: SceneSkyRotation | null;
    showSky: boolean;
    showOrbitTrails: boolean;
    markerLayer: HTMLDivElement | null;
    selectedObservation: SkyObservationId | null;
    onSelectObservation: (id: SkyObservationId) => void;
    focusRequest: SkyFocusRequest | null;
}) {
    const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
    const lastFocus = useRef<SkyFocusRequest | null>(null);
    const orientation = skyOrientation(skyRotation);
    const sunLightRef = useRef<THREE.DirectionalLight | null>(null);

    useFrame(({ camera, size }) => {
        const orbit = controls.current;
        if (!orbit || !focusRequest || lastFocus.current === focusRequest) return;
        lastFocus.current = focusRequest;
        const direction = directionToObservation(focusRequest.id, orientation);
        if (!direction) return;
        // Keep the marker clear of the Earth in the middle of the orbit view.
        const up = camera.up.clone().addScaledVector(direction, -camera.up.dot(direction)).normalize();
        const offset = THREE.MathUtils.degToRad(size.width < 640 ? 8 : 12);
        direction.multiplyScalar(Math.cos(offset)).addScaledVector(up, Math.sin(offset));
        const distance = camera.position.distanceTo(orbit.target);
        camera.position.copy(orbit.target).addScaledVector(direction, -distance);
        orbit.update();
    }, -0.5);

    return (
        <>
            <color attach="background" args={["#000"]} />
            <StarField
                orientation={orientation}
                showMarkers={showSky}
                markerLayer={markerLayer}
                selected={selectedObservation}
                onSelect={onSelectObservation}
            />

            <ambientLight intensity={0.05} />
            <directionalLight ref={sunLightRef} position={[20, 0, 0]} intensity={2.8} />

            <Earth sunLight={sunLightRef} simDate={simDate} />
            <MoonWithLogic position={planetPositions.Moon} />
            <Planets
                simDate={simDate}
                positions={planetPositions}
                sunLightRef={sunLightRef}
                showOrbitTrails={showOrbitTrails}
            />
            <ZodiacRing />
            <AsteroidBodies positions={asteroidPositions} selected={selectedAsteroid} onSelect={onSelectAsteroid} onModelFailure={onModelFailure} />

            <EffectComposer>
                <Bloom intensity={0.22} luminanceThreshold={0.75} luminanceSmoothing={0.15} />
            </EffectComposer>
            <OrbitControls ref={controls} enableDamping />
        </>
    );
}

export default function Scene() {
    const { simDate } = useTime();
    const [showAsteroids, setShowAsteroids] = useState(false);
    const [selectedAsteroid, setSelectedAsteroid] = useState<AsteroidName | null>(null);
    const [modelFailures, setModelFailures] = useState<AsteroidName[]>([]);
    const [showSky, setShowSky] = useState(false);
    const [showOrbitTrails, setShowOrbitTrails] = useState(false);
    const [markerLayer, setMarkerLayer] = useState<HTMLDivElement | null>(null);
    const toggleSky = useCallback(() => setShowSky((open) => !open), []);
    const [selectedObservation, setSelectedObservation] = useState<SkyObservationId | null>(null);
    const [focusRequest, setFocusRequest] = useState<SkyFocusRequest | null>(null);
    const asteroids = useAsteroidPositions(showAsteroids ? simDate.getTime() : null);
    const engineFrame = useScenePlanetPositions(simDate.getTime());
    const planetPositions = getRenderPositions(engineFrame?.positions ?? null, simDate);

    function locateObservation(id: SkyObservationId) {
        setSelectedObservation(id);
        setFocusRequest({ id });
    }

    function toggleAsteroids() {
        setShowAsteroids(!showAsteroids);
        if (showAsteroids) setSelectedAsteroid(null);
    }

    function handleModelFailure(name: AsteroidName) {
        setModelFailures((failed) => failed.includes(name) ? failed : [...failed, name]);
    }

    return (
        <>
            <div className="fixed inset-0" data-scene-ephemeris={engineFrame ? "engine" : "browser"}>
                <Canvas
                    shadows
                    camera={{ position: [0, 6, 12], fov: 45 }}
                    onCreated={({ gl }) => {
                        gl.outputColorSpace = THREE.SRGBColorSpace;
                        gl.toneMapping = THREE.ACESFilmicToneMapping;
                        gl.toneMappingExposure = 1.15;
                    }}
                >
                    <SceneContent
                        simDate={simDate}
                        planetPositions={planetPositions}
                        asteroidPositions={asteroids.positions}
                        selectedAsteroid={selectedAsteroid}
                        onSelectAsteroid={setSelectedAsteroid}
                        onModelFailure={handleModelFailure}
                        skyRotation={engineFrame?.skyRotation ?? null}
                        showSky={showSky}
                        showOrbitTrails={showOrbitTrails}
                        markerLayer={markerLayer}
                        selectedObservation={selectedObservation}
                        onSelectObservation={setSelectedObservation}
                        focusRequest={focusRequest}
                    />
                </Canvas>
            </div>
            <div ref={setMarkerLayer} className="pointer-events-none fixed inset-0 z-[45]" />
            <SkyObservationControls
                open={showSky}
                selected={selectedObservation}
                onToggle={toggleSky}
                onLocate={locateObservation}
                showOrbitTrails={showOrbitTrails}
                onToggleOrbitTrails={() => setShowOrbitTrails((show) => !show)}
            />
            <AsteroidOverlayControls
                enabled={showAsteroids}
                selected={selectedAsteroid}
                modelFailures={modelFailures}
                onToggle={toggleAsteroids}
                onSelect={setSelectedAsteroid}
                onRetry={asteroids.retry}
                positions={asteroids.positions}
                pending={asteroids.pending}
                failed={asteroids.failed}
            />
        </>
    );
}
