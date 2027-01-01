import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { Box2, CubicBezierCurve, CurvePath, MathUtils, Vector2 } from 'three'

const tilt = 0.42
const depth = Math.sin(tilt)
const view = 2.22

// Shared tangents keep the cart rolling smoothly through every waypoint.
const route = [
  [0.12, 0.60], [0.29, 0.78], [0.50, 0.51], [0.72, 0.65],
  [0.95, 0.42], [0.84, 0.11], [0.59, 0.26], [0.33, 0.09],
  [0.06, 0.32], [0.27, 0.52], [0.53, 0.33], [0.79, 0.86],
  [0.52, 0.93], [0.26, 0.35],
]

// The cart is a page layer, so even compositor scrolling moves it with the
// ponds until the next frame. Keep the previous side of a moving bank.
function updateBanks(state, bounds, size, height) {
  const p = state.position
  const offset = window.scrollY
  const dy = offset - (state.scroll ?? offset)
  state.scroll = offset
  const pad = size * 0.5 + 2
  const ponds = []
  for (const pond of document.querySelectorAll('#hero [role="img"], #contact [role="img"]')) {
    const r = pond.getBoundingClientRect()
    if (!r.width || r.bottom + pad < -size || r.top - pad > height + size) continue
    const bank = new Box2(new Vector2(r.left - pad, r.top - pad),
      new Vector2(r.right + pad, r.bottom + pad))
    ponds.push(bank)
    if (p.x <= bank.min.x || p.x >= bank.max.x) continue
    const above = p.y <= bank.min.y + dy
    const below = p.y >= bank.max.y + dy
    if (above) p.y = Math.min(p.y, bank.min.y)
    else if (below) p.y = Math.max(p.y, bank.max.y)
  }

  // A pond can span the entire phone. Only change sides beyond the screen.
  if (p.y < -pad || p.y > height + pad) {
    const fromBottom = p.y < -pad
    const entry = fromBottom ? height + pad : -pad
    if (!ponds.some(bank => bank.containsPoint(new Vector2(p.x, entry)))) {
      p.y = entry
      state.heading.set(0, fromBottom ? -1 : 1)
    }
  }

  // Subtract the padded water bounds from the available driving space.
  const min = bounds.min.clone()
  const max = bounds.max.clone()
  min.y = Math.min(min.y, p.y)
  max.y = Math.max(max.y, p.y)
  let areas = [new Box2(min, max)]
  for (const bank of ponds) {
    areas = areas.flatMap(box => {
      if (!box.intersectsBox(bank)) return [box]
      const { min: a, max: b } = box
      return [
        new Box2(a, new Vector2(bank.min.x, b.y)),
        new Box2(new Vector2(bank.max.x, a.y), b),
        new Box2(a, new Vector2(b.x, bank.min.y)),
        new Box2(new Vector2(a.x, bank.max.y), b),
      ].filter(area => !area.isEmpty())
    })
  }
  if (!areas.length) {
    // Very short windows can leave no room between the header and the bank.
    const y = Math.min(...ponds.map(bank => bank.min.y))
    areas = [new Box2(new Vector2(min.x, y - size), new Vector2(max.x, y))]
  }
  state.areas = areas
  nearest(areas, p).clampPoint(p, p)
}

function placeCart(host, state, size) {
  const { x, y } = state.position
  host.style.transform = `translate3d(${x - size/2}px,${y + state.scroll - size/2}px,0)`
  host.style.visibility = 'visible'
}
function nearest(areas, point) {
  return areas.reduce((a, b) => a.distanceToPoint(point) <= b.distanceToPoint(point) ? a : b)
}

function segment(from, heading, to, exit, box, span) {
  const reach = Math.min(from.distanceTo(to) * 0.43, span * 0.26)
  const a = from.clone().addScaledVector(heading, reach).clamp(box.min, box.max)
  const b = to.clone().addScaledVector(exit, -reach).clamp(box.min, box.max)
  return new CubicBezierCurve(from.clone(), a, b, to)
}

// A Bezier curve stays inside the box containing its control points.
// Join two curves in their shared dry corner when rounding a pond.
function plan(state, bounds, goal, exit) {
  const { heading, areas } = state
  const path = new CurvePath()
  const position = state.position
  const start = areas.filter(box => box.containsPoint(position))
  const end = areas.filter(box => start.some(a => a.intersectsBox(box)))
  const dest = nearest(end, goal)
  const target = dest.clampPoint(goal, new Vector2())
  const shared = start.find(box => box.containsPoint(target))
  if (shared) {
    path.add(segment(position, heading, target, exit, shared, bounds.span))
  } else {
    const first = start.find(box => box.intersectsBox(dest))
    const overlap = first.clone().intersect(dest)
    const corner = overlap.clampPoint(position.clone().lerp(target, 0.5), new Vector2())
    corner.lerp(overlap.getCenter(new Vector2()), 0.22)
    const tangent = target.clone().sub(position).normalize()
    path.add(segment(position, heading, corner, tangent, first, bounds.span))
    path.add(segment(corner, tangent, target, exit, dest, bounds.span))
  }
  state.goal = goal
  state.exit = exit
  state.curve = path
  state.travel = 0
}
function nextCurve(state, bounds) {
  const { points } = bounds
  const i = state.index
  const next = (i + 1) % points.length
  const after = (next + 1) % points.length
  const exit = points[after].clone().sub(points[i]).normalize()
  state.index = next
  state.manual = false
  plan(state, bounds, points[next], exit)
}

function Driver({ host, size, width, height }) {
  const { scene, nodes } = useGLTF('/frog-cart.glb')
  const wheels = useMemo(() => Object.values(nodes).filter(n => n.name.startsWith('Wheel_')), [nodes])
  const car = useRef()
  const drive = useRef(null)
  const bounds = useMemo(() => {
    const margin = size * 0.45
    const min = new Vector2(margin, Math.min(68 + margin, height / 2))
    const max = new Vector2(width - margin, height - margin)
    const span = Math.min(max.x - min.x, max.y - min.y)
    const points = route.map(([x, y]) => {
      const uv = width < height ? new Vector2(y, x) : new Vector2(x, y)
      return min.clone().add(uv.multiply(max.clone().sub(min)))
    })
    return { min, max, span, points }
  }, [size, width, height])

  useEffect(() => {
    const { points, min, max } = bounds
    const state = drive.current ?? {
      position: points[0].clone(),
      heading: points[1].clone().sub(points.at(-1)).normalize(),
      index: 0, speed: size * 0.85,
    }
    state.position.clamp(min, max)
    updateBanks(state, bounds, size, height)
    placeCart(host.current, state, size)
    drive.current = state
    nextCurve(state, bounds)

    function onScroll() {
      if (!host.current) return
      const old = state.position.clone()
      updateBanks(state, bounds, size, height)
      const safe = state.curve.curves.every(curve => state.areas.some(area =>
        [curve.v0, curve.v1, curve.v2, curve.v3].every(v => area.containsPoint(v))))
      if (!safe || !old.equals(state.position)) plan(state, bounds, state.goal, state.exit)
      placeCart(host.current, state, size)
    }
    function moveTo(event) {
      if (event.defaultPrevented || event.detail === 0 || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      if (event.target.closest('a, button, input, textarea, select, label, summary, nav, [role="button"], [contenteditable]')) return
      if (!window.getSelection()?.isCollapsed) return
      const target = new Vector2(event.clientX, event.clientY).clamp(min, max)
      onScroll()
      if (target.distanceTo(state.position) < 3) return
      // Continue past the click towards a waypoint ahead of the cart.
      const incoming = target.clone().sub(state.position).normalize()
      const normal = new Vector2(-incoming.y, incoming.x)
      let best = -Infinity
      let exit
      points.forEach((point, i) => {
        const out = point.clone().sub(target)
        const length = out.length()
        out.normalize()
        const score = incoming.dot(out) + 0.5 * Math.abs(normal.dot(out)) +
          Math.min(1, length / bounds.span) + 0.4 * out.dot(points[(i+1) % points.length].clone().sub(point).normalize())
        if (score > best) {
          best = score
          state.index = (i + points.length - 1) % points.length
          exit = out
        }
      })
      plan(state, bounds, target, exit)
      state.manual = true
    }
    const resize = new ResizeObserver(onScroll)
    resize.observe(document.body)
    document.querySelectorAll('#hero [role="img"], #contact [role="img"]').forEach(pond => resize.observe(pond))
    window.addEventListener('click', moveTo)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      resize.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('click', moveTo)
    }
  }, [bounds, size, height, host])

  useFrame(({ clock, camera }, delta) => {
    const dt = Math.min(delta, 0.05)
    if (camera.zoom !== size / view) {
      camera.zoom = size / view
      camera.updateProjectionMatrix()
    }
    const state = drive.current
    if (!state) return
    const p = state.position
    const previous = p.clone()
    const speed = state.manual ? Math.max(240, width * 0.35) : size * 0.85
    state.speed = MathUtils.damp(state.speed, speed, 5, dt)
    state.travel += dt * state.speed
    // Carry excess distance into the next curve, including after a click.
    for (let i = 0; state.travel >= state.curve.getLength(); i++) {
      if (i > route.length) return
      const extra = state.travel - state.curve.getLength()
      if (state.curve.getLength() > 0.001) {
        state.curve.getPoint(1, p)
        state.curve.getTangent(1, state.heading)
      }
      nextCurve(state, bounds)
      state.travel = extra
    }
    const t = state.travel / state.curve.getLength()
    state.curve.getPoint(t, p)
    state.curve.getTangent(t, state.heading)
    const yaw = Math.atan2(state.heading.x, state.heading.y / depth)
    const diff = yaw - car.current.rotation.y
    const error = Math.atan2(Math.sin(diff), Math.cos(diff))
    const turn = MathUtils.clamp(error * 2, -1, 1)
    car.current.rotation.y += error * (1 - Math.exp(-14 * dt))
    const distance = Math.hypot(p.x - previous.x, (p.y - previous.y) / depth) * view / size
    for (const wheel of wheels) {
      wheel.rotation.order = 'YXZ'
      wheel.rotation.x = (wheel.rotation.x + distance / 0.16) % (2 * Math.PI)
      if (wheel.name.includes('Front')) wheel.rotation.y = turn * 0.5
    }
    const blink = clock.elapsedTime % 4.6
    nodes.Body.morphTargetInfluences[0] = Math.max(0, 1 - Math.abs(blink - 4.45) / 0.12)
    placeCart(host.current, state, size)
  })

  return (
    <group rotation-x={tilt}>
      <group ref={car} position-y={-0.64}>
        <primitive object={scene} />
        {[0.58, 0.45].map(radius => (
          <mesh key={radius} rotation-x={-Math.PI/2} scale={[1, 1.28, 1]}>
            <circleGeometry args={[radius, 40]} />
            <meshBasicMaterial color="#16391c" transparent opacity={0.09} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

function viewport() {
  return { width: innerWidth, height: innerHeight }
}

export default function Frog3D({ className }) {
  const host = useRef()
  const [{ width, height }, resize] = useState(viewport)
  const [running, setRunning] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const update = () => resize(viewport())
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const stop = () => { if (motion.matches) setRunning(false) }
    motion.addEventListener('change', stop)
    window.addEventListener('resize', update)
    return () => {
      motion.removeEventListener('change', stop)
      window.removeEventListener('resize', update)
    }
  }, [])
  const size = Math.min(width < 768 ? 98 : 154, width / 3, height / 3)
  const label = running ? 'カエルを非表示にする' : 'カエルを走らせる'
  return (
    <div className={className}>
      {running && (
        <div ref={host} aria-hidden="true" className="absolute left-0 top-0 invisible"
          style={{ width: size, height: size }}>
          <Canvas orthographic camera={{ position: [0, 0, 6], zoom: size/view }}
            dpr={[1, 2]} gl={{ antialias: true, alpha: true }} style={{ pointerEvents: 'none' }}>
            <hemisphereLight args={['#fffdf7', '#d8e5d5', 1.8]} />
            <directionalLight position={[-3, 5, 4]} intensity={2.3} />
            <Driver host={host} size={size} width={width} height={height} />
          </Canvas>
        </div>
      )}
      <button type="button" title={label} aria-label={label} onClick={() => setRunning(!running)}
        className="pointer-events-auto fixed right-3 bottom-3 flex size-10 items-center justify-center rounded-full border border-pond-line bg-pond-bg/90 text-pond-greenDark shadow-sm hover:bg-white cursor-pointer">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
          <path d={running ? 'M4 3h3v12H4zM11 3h3v12h-3z' : 'M5 2l11 7-11 7z'} />
        </svg>
      </button>
    </div>
  )
}
