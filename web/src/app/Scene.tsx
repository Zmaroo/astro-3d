"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import * as THREE from "three";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { SkyObservationControls } from "@/components/SkyObservationControls";
import { useTime } from "@/components/timeContext";
import { getAllPlanetsEci } from "@/lib/ephemeris";

// Components
import { Earth } from "@/components/scene/Earth";
import { HalleyComet } from "@/components/scene/HalleyComet";
import { AsteroidBodies, AsteroidOverlayControls, useAsteroidPositions } from "@/components/scene/Asteroids";
import { ObjectLabel } from "@/components/scene/ObjectLabel";
import { Planets } from "@/components/scene/Planets";
import { ZodiacRing } from "@/components/scene/ZodiacRing";
import { SolarSystemMarkers, SkyTargetControls, type SkyFocusRequest } from "@/components/scene/SkyTargetControls";
import { StarField } from "@/components/scene/StarField";
import { useScenePlanetPositions } from "@/components/scene/useScenePlanetPositions";
import type { AsteroidName, AsteroidPositions } from "@/lib/asteroids";
import type { AsteroidVector } from "@/lib/asteroidScene";
import { findHalleyVisit, type HalleyVisitId } from "@/lib/halleyVisits";
import { eclipticToScenePosition, OPTIONAL_SCENE_BODIES, SCENE_BODIES, type OptionalSceneBody, type SceneBody, type ScenePlanetPositions, type SceneSkyRotation } from "@/lib/scenePlanetPositions";
import { isSolarSystemTarget, type SkyCategory, type SkyTargetId } from "@/lib/skyTargets";
import { skyOrientation } from "@/lib/skyOrientation";

type RenderPositions = Record<SceneBody, THREE.Vector3> & Partial<Record<OptionalSceneBody, THREE.Vector3>>;

function getRenderPositions(positions: ScenePlanetPositions | null, simDate: Date): RenderPositions {
    if (!positions) return getAllPlanetsEci(simDate);

    const rendered = Object.fromEntries(SCENE_BODIES.map((body) => [
        body, new THREE.Vector3(...eclipticToScenePosition(positions[body])),
    ])) as RenderPositions;
    for (const body of OPTIONAL_SCENE_BODIES) {
        const vector = positions[body];
        if (vector) rendered[body] = new THREE.Vector3(...eclipticToScenePosition(vector));
    }
    return rendered;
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
    skyRotation, skyCategory, markerLayer, selectedObservation, onSelectObservation, focusRequest, showOrbitTrails,
}: {
    simDate: Date;
    planetPositions: RenderPositions;
    asteroidPositions: AsteroidPositions<AsteroidVector>;
    selectedAsteroid: AsteroidName | null;
    onSelectAsteroid: (name: AsteroidName) => void;
    onModelFailure: (name: AsteroidName) => void;
    skyRotation: SceneSkyRotation | null;
    skyCategory: SkyCategory | null;
    showOrbitTrails: boolean;
    markerLayer: HTMLDivElement | null;
    selectedObservation: SkyTargetId | null;
    onSelectObservation: (id: SkyTargetId) => void;
    focusRequest: SkyFocusRequest | null;
}) {
    const portal = useMemo(() => markerLayer && { current: markerLayer }, [markerLayer]);
    const orientation = skyOrientation(skyRotation);
    const sunLightRef = useRef<THREE.DirectionalLight | null>(null);

    return (
        <>
            <color attach="background" args={["#000"]} />
            <StarField
                orientation={orientation}
                category={skyCategory}
                portal={portal}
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
            {planetPositions.Halley && (
                <HalleyComet position={planetPositions.Halley} sun={planetPositions.Sun} simDate={simDate} />
            )}
            {(skyCategory === "Planets" || skyCategory === "Comets") && portal && (
                <SolarSystemMarkers
                    category={skyCategory}
                    positions={planetPositions}
                    portal={portal}
                    selected={selectedObservation}
                    onSelect={onSelectObservation}
                />
            )}
            <ZodiacRing />
            <AsteroidBodies positions={asteroidPositions} selected={selectedAsteroid} onSelect={onSelectAsteroid} onModelFailure={onModelFailure} />

            <EffectComposer>
                <Bloom intensity={0.22} luminanceThreshold={0.75} luminanceSmoothing={0.15} />
            </EffectComposer>
            <SkyTargetControls positions={planetPositions} orientation={orientation} request={focusRequest} />
        </>
    );
}

export default function Scene({ initialHalleyVisit }: { initialHalleyVisit?: HalleyVisitId }) {
    const { simDate, setSimDate, setIsPaused } = useTime();
    const [showAsteroids, setShowAsteroids] = useState(false);
    const [selectedAsteroid, setSelectedAsteroid] = useState<AsteroidName | null>(null);
    const [modelFailures, setModelFailures] = useState<AsteroidName[]>([]);
    const [showSky, setShowSky] = useState(Boolean(initialHalleyVisit));
    const [skyCategory, setSkyCategory] = useState<SkyCategory>(initialHalleyVisit ? "Comets" : "Stars");
    const [showOrbitTrails, setShowOrbitTrails] = useState(false);
    const [markerLayer, setMarkerLayer] = useState<HTMLDivElement | null>(null);
    const toggleSky = useCallback(() => setShowSky((open) => !open), []);
    const [selectedObservation, setSelectedObservation] = useState<SkyTargetId | null>(initialHalleyVisit ? "Halley" : null);
    const [focusRequest, setFocusRequest] = useState<SkyFocusRequest | null>(initialHalleyVisit ? { id: "Halley" } : null);

    useEffect(() => {
        const visit = findHalleyVisit(initialHalleyVisit);
        if (!visit) return;
        setIsPaused(true);
        setSimDate(new Date(visit.instant));
    }, [initialHalleyVisit, setIsPaused, setSimDate]);
    const asteroids = useAsteroidPositions(showAsteroids ? simDate.getTime() : null);
    const engineFrame = useScenePlanetPositions(simDate.getTime());
    const planetPositions = getRenderPositions(engineFrame?.positions ?? null, simDate);
    const selectedPlanet = selectedObservation && isSolarSystemTarget(selectedObservation)
        ? planetPositions[selectedObservation]
        : undefined;
    const focusedId = focusRequest?.id;
    const followingPlanet = focusedId !== undefined && focusedId !== "Earth" && isSolarSystemTarget(focusedId);

    function jumpToHalley(visitId: HalleyVisitId) {
        const visit = findHalleyVisit(visitId);
        if (!visit) return;
        setIsPaused(true);
        setSimDate(new Date(visit.instant));
        setSelectedObservation("Halley");
        setFocusRequest({ id: "Halley" });
    }

    function locateObservation(id: SkyTargetId) {
        setSelectedObservation(id);
        if (id === "Halley" || !isSolarSystemTarget(id) || planetPositions[id]) setFocusRequest({ id });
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
                        skyCategory={showSky ? skyCategory : null}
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
                category={skyCategory}
                onCategoryChange={(category) => {
                    setSkyCategory(category);
                    setSelectedObservation(null);
                }}
                selected={selectedObservation}
                plutoAvailable={Boolean(planetPositions.Pluto)}
                halleyAvailable={Boolean(planetPositions.Halley)}
                onJumpToHalley={jumpToHalley}
                distanceAu={selectedPlanet?.length()}
                followingPlanet={followingPlanet}
                onReturnToEarth={() => setFocusRequest({ id: "Earth" })}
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
