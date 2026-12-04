"use client";

import React from "react";
import * as THREE from "three";
import { useTexture } from "@react-three/drei";
import { SCENE_CONFIG } from "@/lib/config";

export function StarField() {
    const radius = SCENE_CONFIG.starField.radius;
    const rotation = SCENE_CONFIG.starField.rotation;

    const texture = useTexture("/textures/stars_mw/stars-milkyway.jpg", (loadedTexture) => {
        loadedTexture.colorSpace = THREE.SRGBColorSpace;
        loadedTexture.mapping = THREE.EquirectangularReflectionMapping;
    });

    return (
        <mesh rotation={rotation}>
            <sphereGeometry args={[radius, 64, 64]} />
            <meshBasicMaterial
                map={texture}
                side={THREE.BackSide}
                color="#ffffff"
            />
        </mesh>
    );
}
