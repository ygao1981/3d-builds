/**
 * Fixed-step, finite-buffer material-flow simulation.
 * Conceptual sources: airport-baggage/src/src/sim/path.js and sim/simulation.js,
 * baseline c4600b0519689b2306749142e7c5560f3303872e. See docs/DOMAIN_ENGINE.md.
 */
import { DEFAULT_CATALOG } from "./catalog.mjs";
import {
  inspectProject,
  pathFor,
  pathLength,
  portsFor,
  samplePath,
  validateProject,
} from "./project.mjs";

export const FIXED_STEP = 0.05;
const EPSILON = 1e-9;

function fail(message, code = "INVALID_SIMULATION") {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function finite(value, label, min, max, integer = false) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isInteger(value))
  )
    fail(`${label}必须是${min}至${max}之间的${integer ? "整数" : "数值"}`);
  return value;
}
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
const round = (value) => Math.round(value * 1e9) / 1e9;

// A rigid box spans the change of slope. Support its base on the upper
// envelope of the two end contacts and both break points of the belt.
function supportPose(node, points, pose, length) {
  const { landing, rise, length: span } = node.params;
  if (!rise) return pose;
  const origin = points[0];
  const x = Math.hypot(pose.x - origin.x, pose.z - origin.z);
  const surface = (u) => origin.y + rise * Math.min(1, Math.max(0, (u-landing)/(span-2*landing)));
  let half = length/2;
  let gradient = 0;
  for (let i=0; i<3; i++) {
    gradient = (surface(x+half)-surface(x-half))/(2*half);
    half = length / (2*Math.hypot(1,gradient));
  }
  let y = pose.y;
  for (const u of [x-half, x+half, landing, span-landing])
    if (Math.abs(u-x) <= half + EPSILON)
      y = Math.max(y,surface(u) - gradient*(u-x));
  return {...pose, y, pitch: Math.atan(gradient)};
}

export function createSimulation(projectInput, options = {}) {
  const project = validateProject(projectInput);
  const duration = finite(
    options.duration ?? project.simulation.duration,
    "仿真时长",
    1,
    3600,
  );
  const seed = finite(
    options.seed ?? project.simulation.seed,
    "随机种子",
    0,
    4294967295,
    true,
  );
  const maxHops = finite(
    options.maxHops ?? Math.max(100, project.nodes.length * 4),
    "最大转运次数",
    1,
    10000,
    true,
  );
  const eventLimit = finite(
    options.eventLimit ?? 300,
    "事件保留数量",
    0,
    5000,
    true,
  );
  const diagnostics = inspectProject(
    project,
    options.catalog ?? DEFAULT_CATALOG,
  );
  const errors = diagnostics.filter((issue) => issue.severity === "error");
  if (errors.length) {
    const error = new Error(`方案检查未通过：${errors[0].message}`);
    error.code = "SIMULATION_BLOCKED";
    error.diagnostics = errors;
    throw error;
  }
  const pitch = project.simulation.parcelLength + project.simulation.gap;
  const sourceWarnings = diagnostics
    .filter((issue) => issue.severity === "warning")
    .map((issue) => issue.message);
  const nodes = project.nodes.slice().sort((a, b) => a.id.localeCompare(b.id));
  const topology = new Map(
    nodes.map((node) => [node.id, { incoming: [], outgoing: new Map() }]),
  );
  for (const edge of project.connections) {
    topology.get(edge.to.nodeId).incoming.push(edge);
    topology.get(edge.from.nodeId).outgoing.set(edge.from.portId, edge);
  }
  const sourceIds = nodes
    .filter((node) => !topology.get(node.id).incoming.length)
    .map((node) => node.id);
  const states = new Map(
    nodes.map((node) => {
      const routes = new Map();
      const inputs = portsFor(node).filter((port) => port.kind === "input");
      const outputs = portsFor(node).filter((port) => port.kind === "output");
      for (const entry of inputs)
        for (const exit of outputs) {
          const points = pathFor(node, exit.id, entry.id);
          routes.set(`${entry.id}:${exit.id}`, {
            points,
            length: pathLength(points),
          });
        }
      const minLength = Math.min(
        ...[...routes.values()].map((route) => route.length),
      );
      const geometricCapacity = Math.max(
        1,
        Math.floor((minLength + project.simulation.gap + EPSILON) / pitch),
      );
      return [
        node.id,
        {
          node,
          routes,
          exits: outputs.map((port) => port.id).sort(),
          capacity: Math.min(
            node.params.capacity ?? geometricCapacity,
            geometricCapacity,
          ),
          parcels: [],
          blocked: false,
          blockedSeconds: 0,
          occupiedSeconds: 0,
          blockedThisTick: false,
        },
      ];
    }),
  );
  let random;
  let time;
  let requestedTime;
  let sumCorrection;
  let tick;
  let offered;
  let entered;
  let completed;
  let totalResidence;
  let maxQueue;
  let events;
  let warnings;
  let queues;

  function emit(event) {
    if (!eventLimit) return;
    events.push({ time: round(time), ...event });
    if (events.length > eventLimit) events.shift();
  }
  function assignRoute(parcel, state, entryPort = "in") {
    const exitPort =
      state.exits.length === 1
        ? state.exits[0]
        : state.exits[Math.floor(random() * state.exits.length)];
    parcel.serviceAt = state.node.type === "lift"
      ? state.node.params.length / 2
      : state.routes.get(`${entryPort}:${exitPort}`).length / 2;
    parcel.nodeId = state.node.id;
    parcel.entryPort = entryPort;
    parcel.exitPort = exitPort;
    parcel.route = state.routes.get(`${entryPort}:${exitPort}`);
    parcel.distance = 0;
    parcel.readyAt = null;
    parcel.serviceRemaining = state.node.assetId==="studio.dsyz" && exitPort==="branch"
      ? 0.35 : state.node.params.serviceSeconds ?? 0;
    parcel.serviceDone = parcel.serviceRemaining <= EPSILON;
    parcel.hopLimited = false;
  }
  function reset() {
    random = createRandom(seed);
    time = 0;
    requestedTime = 0;
    sumCorrection = 0;
    tick = 0;
    offered = 0;
    entered = 0;
    completed = 0;
    totalResidence = 0;
    maxQueue = 0;
    events = [];
    warnings = [...sourceWarnings];
    queues = sourceIds.map((id, index) => ({
      id,
      index,
      waiting: 0,
      admitted: 0,
    }));
    for (const state of states.values()) {
      state.parcels = [];
      state.lastExit = null;
      state.liftOffset = 0;
      state.deckTravel = 0;
      state.faultSeconds = 0;
      state.blocked = false;
      state.blockedSeconds = 0;
      state.occupiedSeconds = 0;
      state.blockedThisTick = false;
    }
    return snapshot();
  }
  // A parcel may already have left several short downstream sections.
  // Retain one odometer reference per exit, never an unbounded route history.
  function clearance(state) {
    const previous = state.lastExit;
    if (!previous || previous.parcel.completed) return Infinity;
    return previous.parcel.travelled - previous.at;
  }
  function entryAvailable(state) {
    if (state.liftOffset > EPSILON) return false;
    if (state.blocked || state.parcels.length >= state.capacity) return false;
    const tail = state.parcels.at(-1);
    return tail ? tail.distance + EPSILON >= pitch
      : !state.lastExit || state.lastExit.length + clearance(state) + EPSILON >= pitch;
  }
  function advance(nextTime) {
    const delta = nextTime - time;
    // Movement uses the same starting network state for every device. Node order cannot
    // grant an extra frame of movement to a newly transferred parcel.
    for (const state of states.values()) {
      state.blockedThisTick = false;
      if (state.blocked) state.faultSeconds += delta;
      if (!state.parcels.length && state.liftOffset > 0 && !state.blocked &&
          clearance(state) + EPSILON >= project.simulation.parcelLength / 2)
        state.liftOffset = state.node.assetId==="studio.lsl" ? 0 :
          Math.max(0, state.liftOffset - delta * state.node.params.speed);
      if (state.parcels.length) state.occupiedSeconds += delta;
    }
    for (const state of states.values()) {
      let frontNextDistance = Infinity;
      for (const parcel of state.parcels) {
        const length = parcel.route.length;
        let limit = Math.min(length, frontNextDistance - pitch);
        const targetEdge = topology
          .get(state.node.id)
          .outgoing.get(parcel.exitPort);
        if (targetEdge && parcel === state.parcels[0]) {
          const target = states.get(targetEdge.to.nodeId);
          const tail = target.parcels.at(-1);
          if (state.lastExit?.port === parcel.exitPort)
            limit = Math.min(limit, length + clearance(state) - pitch);
          if (target.node.type === "lift" && (target.liftOffset > EPSILON || tail || target.blocked))
            limit = Math.min(limit, length - project.simulation.parcelLength / 2);
          // Queue headway extends across an equipment boundary, not just within a belt.
          if (tail && tail.entryPort === targetEdge.to.portId)
            limit = Math.min(limit, length + tail.distance - pitch);
        }
        let desired = parcel.distance;
        if (state.blocked || parcel.hopLimited) {
          state.blockedThisTick = true;
        } else if (
          !parcel.serviceDone &&
          parcel.distance + EPSILON >= parcel.serviceAt
        ) {
          parcel.serviceRemaining = Math.max(
            0,
            parcel.serviceRemaining - delta,
          );
          if (parcel.serviceRemaining <= EPSILON) parcel.serviceDone = true;
        } else {
          desired = Math.min(
            length,
            parcel.distance + state.node.params.speed * delta,
          );
          if (!parcel.serviceDone) desired = Math.min(desired, parcel.serviceAt);
        }
        // No reverse motion. New admissions are serialized and cannot create a tail
        // closer than pitch on this same entrance path.
        parcel.nextDistance = Math.max(
          parcel.distance,
          Math.min(desired, limit),
        );
        if (desired > parcel.nextDistance + EPSILON)
          state.blockedThisTick = true;
        frontNextDistance = parcel.nextDistance;
      }
    }
    time = nextTime;
    const candidates = [];
    for (const state of states.values()) {
      for (const parcel of state.parcels) {
        if (state.node.type === "lift") {
          // Only horizontal travel turns the deck rollers. Waiting, hoisting
          // and the empty return must never advance the roller phase.
          const { length, liftHeight } = state.node.params;
          const horizontal = d => d - Math.min(liftHeight, Math.max(0, d - length / 2));
          state.deckTravel += horizontal(parcel.nextDistance) - horizontal(parcel.distance);
        }
        parcel.travelled += parcel.nextDistance - parcel.distance;
        parcel.distance = parcel.nextDistance;
        if (state.node.type === "lift")
          state.liftOffset = Math.min(state.node.params.liftHeight,
            Math.max(0, parcel.distance - state.node.params.length / 2));
      }
      const head = state.parcels[0];
      if (
        head &&
        head.distance + EPSILON >= head.route.length &&
        head.serviceDone &&
        !state.blocked &&
        !head.hopLimited
      ) {
        if (head.readyAt === null) head.readyAt = time;
        candidates.push({ state, parcel: head });
      }
    }
    // Earliest ready time wins at merges. Sequence breaks exact-time ties without
    // randomness or dependence on render frames.
    candidates.sort(
      (a, b) =>
        a.parcel.readyAt - b.parcel.readyAt ||
        a.parcel.sequence - b.parcel.sequence ||
        a.state.node.id.localeCompare(b.state.node.id),
    );
    for (const { state, parcel } of candidates) {
      const edge = topology.get(state.node.id).outgoing.get(parcel.exitPort);
      if (!edge) {
        state.parcels.shift();
        parcel.completed = true;
        state.lastExit = null;
        completed += 1;
        totalResidence += time - parcel.enteredAt;
        emit({
          type: "completed",
          parcelId: parcel.id,
          nodeId: state.node.id,
          exitPort: parcel.exitPort,
        });
        continue;
      }
      if (parcel.hops >= maxHops) {
        parcel.hopLimited = true;
        state.blockedThisTick = true;
        const message = `货物达到${maxHops}次转运上限，已保留在线并停止该货物。请检查循环路由。`;
        if (!warnings.includes(message)) warnings.push(message);
        emit({ type: "hop-limit", parcelId: parcel.id, nodeId: state.node.id });
        continue;
      }
      const target = states.get(edge.to.nodeId);
      if (!entryAvailable(target)) {
        state.blockedThisTick = true;
        continue;
      }
      state.parcels.shift();
      state.lastExit = { parcel, port: parcel.exitPort, at: parcel.travelled, length: parcel.route.length };
      if(state.node.assetId==="studio.dsyz" && parcel.exitPort==="branch")
        parcel.quarters=((parcel.quarters??0)+1)%4;
      parcel.hops += 1;
      assignRoute(parcel, target, edge.to.portId);
      target.parcels.push(parcel);
      emit({
        type: "transferred",
        parcelId: parcel.id,
        nodeId: target.node.id,
        fromNodeId: state.node.id,
        entryPort: edge.to.portId,
        exitPort: parcel.exitPort,
      });
    }
    // Constant-rate demand is split round-robin across physical sources. The arrival
    // count is derived from absolute simulated time, avoiding floating rate drift.
    const expected = Math.floor(
      (time * project.simulation.arrivalPerHour) / 3600 + EPSILON,
    );
    while (offered < expected) {
      queues[offered % queues.length].waiting += 1;
      offered += 1;
    }
    for (const queue of queues) {
      const state = states.get(queue.id);
      if (!queue.waiting || !entryAvailable(state)) continue;
      const sequence = queue.index + 1 + queue.admitted * queues.length;
      const parcel = {
        id: `parcel_${sequence}`,
        sequence,
        enteredAt: time,
        hops: 0,
        travelled: 0,
      };
      assignRoute(parcel, state);
      state.parcels.push(parcel);
      queue.waiting -= 1;
      queue.admitted += 1;
      entered += 1;
      emit({ type: "entered", parcelId: parcel.id, nodeId: state.node.id });
    }
    maxQueue = Math.max(maxQueue, offered - entered);
    for (const state of states.values())
      if (state.blockedThisTick) state.blockedSeconds += delta;
  }
  function crossLift(state){
    const p=state.parcels[0];
    if(!p||p.exitPort!=="branch"||p.distance+EPSILON<p.serviceAt)return 0;
    const raised=1-p.serviceRemaining/0.35;
    const lowering=Math.max(0,(p.distance-p.serviceAt-state.node.params.width*0.28)/0.18);
    return 0.018*Math.max(0,Math.min(raised,1-lowering));
  }
  function snapshot() {
    const parcels = [];
    for (const state of states.values())
      for (const parcel of state.parcels) {
        const pose = supportPose(state.node, parcel.route.points,
          samplePath(parcel.route.points, parcel.distance), project.simulation.parcelLength);
        if(state.node.assetId==="studio.dsyz" && parcel.exitPort==="branch"){
          // A cross-belt translates a carton without rotating it. The
          // downstream run keeps the changed orientation relative to travel.
          pose.yaw=state.node.rotation;
          pose.y+=Math.max(0,crossLift(state)-0.009);
        }
        parcels.push({
          id: parcel.id,
          nodeId: state.node.id,
          distance: round(parcel.distance),
          position: { x: pose.x, y: pose.y, z: pose.z },
          yaw: pose.yaw-(parcel.quarters??0)*Math.PI/2,
          ...(pose.pitch !== undefined ? {pitch:pose.pitch} : {}),
          entryPort: parcel.entryPort,
          exitPort: parcel.exitPort,
          hops: parcel.hops,
        });
      }
    return {
      time: round(time),
      finished: time + EPSILON >= duration,
      metrics: {
        offered,
        entered,
        completed,
        wip: parcels.length,
        waiting: offered - entered,
        throughputPerHour: time ? round((completed / time) * 3600) : 0,
        meanResidenceSeconds: completed ? round(totalResidence / completed) : 0,
        maxQueue,
      },
      nodes: [...states.values()].map((state) => ({
        id: state.node.id,
        occupancy: state.parcels.length,
        capacity: state.capacity,
        blocked: state.blocked,
        driveSeconds: round(time - state.faultSeconds),
        ...(state.node.assetId==="studio.dsyz"?{crossLift:round(crossLift(state))}:{}),
        ...(state.node.assetId==="studio.rssa"?{steer:state.parcels[0]?.exitPort==="branch"?state.node.params.branchAngle:0}:{}),
        ...(state.node.type === "lift" ? { liftOffset: round(state.liftOffset), deckTravel: round(state.deckTravel) } : {}),
        blockedSeconds: round(state.blockedSeconds),
        utilization: time ? round(state.occupiedSeconds / time) : 0,
      })),
      parcels,
      events: events.map((event) => ({ ...event })),
      warnings: [...warnings],
    };
  }
  function step(seconds) {
    finite(seconds, "时间步长", 0, 86400);
    if (time + EPSILON >= duration) return snapshot();
    // Compensated summation keeps 1/60 repeated N times equivalent to a single
    // elapsed duration. Physics executes only canonical 50 ms boundaries.
    const contribution = seconds - sumCorrection;
    const newRequested = requestedTime + contribution;
    sumCorrection = newRequested - requestedTime - contribution;
    requestedTime = Math.min(duration, newRequested);
    while (time + EPSILON < duration) {
      // Skip only empty grid intervals. Never jump through an arrival,
      // a pending source queue or a returning platform.
      if (offered === completed && requestedTime - time > FIXED_STEP &&
          !nodes.some((node) => states.get(node.id).liftOffset > EPSILON)) {
        const arrival = (offered + 1 - EPSILON) * 3600 / project.simulation.arrivalPerHour;
        const beforeArrival = Math.ceil(arrival / FIXED_STEP) - 1;
        const lastTick = Math.floor((requestedTime + EPSILON) / FIXED_STEP);
        const jump = Math.min(beforeArrival, lastTick);
        if (jump > tick) {
          tick = jump;
          advance(Math.min(duration, tick * FIXED_STEP));
          continue;
        }
      }
      const nextTime = Math.min(duration, (tick + 1) * FIXED_STEP);
      if (nextTime > requestedTime + EPSILON) break;
      advance(nextTime);
      tick += 1;
    }
    return snapshot();
  }
  function setBlocked(nodeId, blocked) {
    const state = states.get(nodeId);
    if (!state) fail("堵塞控制引用了不存在的设备", "UNKNOWN_NODE");
    if (typeof blocked !== "boolean") fail("堵塞状态必须为布尔值");
    if (state.blocked !== blocked) {
      state.blocked = blocked;
      emit({ type: blocked ? "blocked" : "unblocked", nodeId });
    }
    return snapshot();
  }
  reset();
  return { step, reset, setBlocked, snapshot };
}

/** Batch computation runs the exact same kernel as interactive playback. */
export function runSimulation(project, options = {}) {
  const simulation = createSimulation(project, options);
  return simulation.step(options.duration ?? project.simulation.duration);
}
