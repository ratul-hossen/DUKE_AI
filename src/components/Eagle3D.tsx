"use client";

/**
 * Procedural low-poly eagle built from primitives — no model file to download.
 * It reacts to the assistant's state:
 *   idle      → slow glide, gentle sway
 *   listening → head tilts, wings half-open
 *   thinking  → fast flapping
 *   speaking  → medium flap + head bob
 * The stage around it (spotlight, floor shadow, state glow) is CSS, in Avatar.tsx.
 */
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

export type AvatarState = "idle" | "listening" | "thinking" | "speaking";

const BROWN = "#4a3323";
const DARK = "#2b1d14";
const WHITE = "#f3efe6";
const GOLD = "#f5b301";

function wingGeometry() {
  // Outline seen from above: x = outward from the shoulder, y = towards the head.
  const pts: [number, number][] = [
    [0, 0.3], [0.7, 0.45], [1.4, 0.36], [2.0, 0.08], [2.25, -0.18],
    [1.98, -0.24], [2.04, -0.42], [1.72, -0.4], [1.75, -0.56], [1.42, -0.5],
    [1.4, -0.64], [1.06, -0.52], [0.7, -0.48], [0.3, -0.42], [0, -0.3],
  ];
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
  geo.rotateX(Math.PI / 2); // lay flat, leading edge facing +z (forward)
  return geo;
}

function tailGeometry() {
  const shape = new THREE.Shape([
    new THREE.Vector2(-0.12, 0),
    new THREE.Vector2(0.12, 0),
    new THREE.Vector2(0.34, -0.62),
    new THREE.Vector2(0.12, -0.7),
    new THREE.Vector2(0, -0.66),
    new THREE.Vector2(-0.12, -0.7),
    new THREE.Vector2(-0.34, -0.62),
  ]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  return geo;
}

function Eagle({ state, accent }: { state: AvatarState; accent: string }) {
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  const wing = useMemo(() => wingGeometry(), []);
  const tail = useMemo(() => tailGeometry(), []);
  const phase = useRef(0);

  useFrame((_, dt) => {
    const t = performance.now() / 1000;
    const cfg = {
      idle: { speed: 1.4, amp: 0.18, base: 0.05 },
      listening: { speed: 1.8, amp: 0.12, base: 0.25 },
      thinking: { speed: 7, amp: 0.55, base: 0.1 },
      speaking: { speed: 3.2, amp: 0.32, base: 0.1 },
    }[state];
    phase.current += dt * cfg.speed;
    const flap = Math.sin(phase.current) * cfg.amp + cfg.base;
    if (left.current) left.current.rotation.z = flap;
    if (right.current) right.current.rotation.z = -flap;
    if (root.current) {
      root.current.position.y = Math.sin(t * 1.1) * 0.08 - Math.sin(phase.current) * cfg.amp * 0.1;
      root.current.rotation.y = -0.55 + Math.sin(t * 0.4) * 0.18;
      root.current.rotation.z = Math.sin(t * 0.7) * 0.05;
    }
    if (head.current) {
      head.current.rotation.z = state === "listening" ? 0.25 : Math.sin(t * 0.9) * 0.05;
      head.current.rotation.x = state === "speaking" ? Math.sin(t * 9) * 0.06 : 0;
    }
  });

  return (
    <group ref={root}>
      {/* body */}
      <mesh scale={[0.5, 0.45, 0.95]}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color={BROWN} flatShading roughness={0.8} />
      </mesh>
      {/* head + neck */}
      <group ref={head} position={[0, 0.32, 0.78]}>
        <mesh scale={[0.34, 0.32, 0.38]}>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color={WHITE} flatShading roughness={0.6} />
        </mesh>
        <mesh position={[0, -0.06, 0.38]} rotation={[Math.PI / 2 + 0.35, 0, 0]}>
          <coneGeometry args={[0.1, 0.32, 5]} />
          <meshStandardMaterial color={GOLD} flatShading roughness={0.4} />
        </mesh>
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.17, 0.07, 0.24]}>
            <mesh>
              <sphereGeometry args={[0.055, 10, 10]} />
              <meshStandardMaterial color={GOLD} emissive={accent} emissiveIntensity={0.35} />
            </mesh>
            <mesh position={[s * 0.012, 0, 0.035]}>
              <sphereGeometry args={[0.028, 8, 8]} />
              <meshBasicMaterial color="#000" />
            </mesh>
          </group>
        ))}
      </group>
      {/* wings, pivoting at the shoulders */}
      <group ref={right} position={[0.32, 0.12, 0.15]}>
        <mesh geometry={wing}>
          <meshStandardMaterial color={BROWN} flatShading side={THREE.DoubleSide} roughness={0.85} />
        </mesh>
      </group>
      <group ref={left} position={[-0.32, 0.12, 0.15]} scale={[-1, 1, 1]}>
        <mesh geometry={wing}>
          <meshStandardMaterial color={BROWN} flatShading side={THREE.DoubleSide} roughness={0.85} />
        </mesh>
      </group>
      {/* tail */}
      <mesh geometry={tail} position={[0, 0.02, -0.82]} rotation={[0.15, 0, 0]}>
        <meshStandardMaterial color={WHITE} flatShading side={THREE.DoubleSide} />
      </mesh>
      {/* talons */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.16, -0.42, 0.1]}>
          <coneGeometry args={[0.06, 0.18, 4]} />
          <meshStandardMaterial color={DARK} flatShading />
        </mesh>
      ))}
    </group>
  );
}

function Orb({ state, accent }: { state: AvatarState; accent: string }) {
  const core = useRef<THREE.Mesh>(null);
  const shell = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const t = performance.now() / 1000;
    const speed = state === "thinking" ? 2.5 : state === "speaking" ? 1.4 : 0.5;
    const pulse = state === "speaking" ? 1 + Math.sin(t * 9) * 0.06 : 1 + Math.sin(t * 1.5) * 0.03;
    core.current?.scale.setScalar(pulse);
    if (shell.current) {
      shell.current.rotation.y += dt * speed;
      shell.current.rotation.x += dt * speed * 0.4;
    }
  });
  return (
    <group>
      <mesh ref={core}>
        <icosahedronGeometry args={[0.85, 3]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.6} flatShading roughness={0.3} />
      </mesh>
      <mesh ref={shell} scale={1.35}>
        <icosahedronGeometry args={[0.85, 1]} />
        <meshBasicMaterial color={accent} wireframe transparent opacity={0.35} />
      </mesh>
    </group>
  );
}

export default function Avatar3D({
  kind,
  state,
  accent,
}: {
  kind: "eagle" | "orb";
  state: AvatarState;
  accent: string;
}) {
  return (
    <Canvas
      dpr={[1, 2]}
      // A 3/4 view from slightly above, far enough back that the full wingspan stays in frame.
      camera={{ position: [0, kind === "eagle" ? 1.5 : 0.6, kind === "eagle" ? 6.2 : 3.7], fov: kind === "eagle" ? 32 : 40 }}
      onCreated={({ camera }) => camera.lookAt(0, 0, 0)}
      gl={{ alpha: true, antialias: true }}
    >
      <ambientLight intensity={0.65} />
      {/* key light, rim light (the bright edge on product shots) and a touch of brand colour */}
      <directionalLight position={[3, 4, 5]} intensity={1.7} color="#fff6e8" />
      <directionalLight position={[-4, 3, -5]} intensity={1.4} color="#ffffff" />
      <pointLight position={[-3, 1, -3]} intensity={3} color={accent} />
      {kind === "eagle" ? <Eagle state={state} accent={accent} /> : <Orb state={state} accent={accent} />}
    </Canvas>
  );
}
