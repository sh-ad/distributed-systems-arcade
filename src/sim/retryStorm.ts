import {
	forecast,
	inReach,
	missions,
	modules,
	missionMap,
	type Arrival,
	type Kind,
	type Level,
	type Point,
} from "../retry/campaign";

export type RetryStormAction =
	| { type: "build"; slot: number; kind: Kind }
	| { type: "sell"; slot: number }
	| { type: "startWave" | "nextWave" | "vent" | "overclock" };
export type Tower = {
	kind: Kind;
	heat: number;
	nextShot: number;
	offline: number;
	lastKey: number | null;
	handled: number;
};
export type Packet = {
	id: number;
	key: number;
	copy: boolean;
	distance: number;
	work: number;
	total: number;
	speed: number;
	visited: number;
	pos: Point;
};
type Request = {
	arrived: number;
	answered: number | null;
	attempts: number;
	backoff: boolean;
	work: number;
	speed: number;
};
type Pending = {
	key: number;
	tick: number;
	delayed: boolean;
	reason: "timeout" | "heat";
};
type Beam = { slot: number; x: number; y: number; until: number; kind: Kind };
export type RetryStormState = {
	level: Level;
	seed: number;
	tick: number;
	waveIndex: number;
	elapsed: number;
	arrivals: Arrival[];
	cursor: number;
	phase: "preparation" | "running" | "intermission" | "results";
	towers: (Tower | null)[];
	packets: Packet[];
	requests: Record<number, Request>;
	pending: Pending[];
	credits: number;
	shield: number;
	charges: number;
	chargeAt: number;
	boostUntil: number;
	nextPacket: number;
	lastEvent: string;
	beams: Beam[];
	metrics: {
		originals: number;
		answered: number;
		retries: number;
		merged: number;
		cached: number;
		deferred: number;
		cancelled: number;
		overheats: number;
		heatRetries: number;
		leaks: number;
	};
	actionLog: { tick: number; action: RetryStormAction }[];
};
const tower = (kind: Kind): Tower => ({
	kind,
	heat: 0,
	nextShot: 0,
	offline: 0,
	lastKey: null,
	handled: 0,
});
export const fixedTower = 2;
export const maxHeat = 100;
export function createRetryStormState(
	seed: number,
	level: Level,
): RetryStormState {
	const towers = missionMap(level, seed).pads.map((_, i) =>
		i === fixedTower ? tower("worker") : null,
	);
	return {
		level,
		seed: seed >>> 0,
		tick: 0,
		waveIndex: 0,
		elapsed: 0,
		arrivals: forecast(level, 0, seed),
		cursor: 0,
		phase: "preparation",
		towers,
		packets: [],
		requests: {},
		pending: [],
		credits: missions[level].credits,
		shield: missions[level].shield,
		charges: 3,
		chargeAt: 0,
		boostUntil: 0,
		nextPacket: 0,
		lastEvent: "Выбери модуль и площадку у дороги.",
		beams: [],
		metrics: {
			originals: 0,
			answered: 0,
			retries: 0,
			merged: 0,
			cached: 0,
			deferred: 0,
			cancelled: 0,
			overheats: 0,
			heatRetries: 0,
			leaks: 0,
		},
		actionLog: [],
	};
}
export function won(s: RetryStormState) {
	return (
		s.phase === "results" &&
		s.shield > 0 &&
		s.waveIndex + 1 === missions[s.level].waves &&
		s.metrics.originals > 0 &&
		s.metrics.answered / s.metrics.originals >= missions[s.level].goal
	);
}
export function applyRetryStormAction(
	state: RetryStormState,
	action: RetryStormAction,
): RetryStormState {
	const live = state.phase === "running",
		prep = state.phase === "preparation";
	if (action.type === "build") {
		if (
			(!live && !prep) ||
			!Object.hasOwn(modules, action.kind) ||
			!Number.isInteger(action.slot) ||
			action.slot < 0 ||
			action.slot >= state.towers.length ||
			state.towers[action.slot] ||
			modules[action.kind].level > state.level ||
			state.credits < modules[action.kind].price
		)
			return state;
	} else if (action.type === "sell") {
		if (!prep || action.slot === fixedTower || !state.towers[action.slot])
			return state;
	} else if (
		(action.type === "startWave" && !prep) ||
		(action.type === "nextWave" && state.phase !== "intermission")
	)
		return state;
	else if (
		(action.type === "vent" || action.type === "overclock") &&
		(!live || state.charges === 0 || state.chargeAt > state.tick)
	)
		return state;
	const s = structuredClone(state);
	switch (action.type) {
		case "build":
			s.credits -= modules[action.kind].price;
			s.towers[action.slot] = tower(action.kind);
			s.lastEvent =
				modules[action.kind].name +
				" на площадке " +
				String.fromCharCode(65 + action.slot) +
				".";
			break;
		case "sell":
			s.credits += modules[s.towers[action.slot]!.kind].price;
			s.towers[action.slot] = null;
			s.lastEvent = "Модуль снят, стоимость возвращена.";
			break;
		case "startWave":
			s.phase = "running";
			s.lastEvent = "Трафик на линии.";
			break;
		case "nextWave":
			s.waveIndex++;
			s.phase = "preparation";
			s.elapsed = 0;
			s.cursor = 0;
			s.arrivals = forecast(s.level, s.waveIndex, s.seed);
			s.credits += 4;
			s.charges = 3;
			s.chargeAt = 0;
			s.boostUntil = 0;
			s.requests = {};
			s.beams = [];
			for (const t of s.towers)
				if (t) {
					t.heat = 0;
					t.offline = 0;
					t.nextShot = 0;
					t.lastKey = null;
				}
			s.lastEvent = "Волна отбита. Получено 4 кредита.";
			break;
		case "vent":
			s.charges--;
			s.chargeAt = s.tick + 12;
			for (const t of s.towers)
				if (t) {
					t.heat = Math.max(0, t.heat - 65);
					t.offline = 0;
				}
			s.lastEvent = "Аварийный сброс: −65 тепла, башни снова в строю.";
			break;
		case "overclock":
			s.charges--;
			s.chargeAt = s.tick + 12;
			s.boostUntil = s.tick + 28;
			s.lastEvent = "Разгон на 2,8 с: +2 работы за попадание, +7 тепла.";
			break;
	}
	s.actionLog.push({ tick: s.tick, action: { ...action } });
	return s;
}
function emit(s: RetryStormState, key: number) {
	const r = s.requests[key],
		copy = r.attempts > 0;
	r.attempts++;
	const work = r.work;
	s.packets.push({
		id: ++s.nextPacket,
		key,
		copy,
		distance: 0,
		work,
		total: work,
		speed: r.speed,
		visited: 0,
		pos: missionMap(s.level, s.seed).positionAt(0),
	});
	if (copy) s.metrics.retries++;
}
function schedule(
	s: RetryStormState,
	key: number,
	reason: Pending["reason"],
	delay: number,
) {
	const r = s.requests[key];
	if (
		r.answered !== null ||
		r.attempts + s.pending.filter((p) => p.key === key).length >= 4
	)
		return;
	const backoff = r.backoff;
	if (backoff) {
		delay += 12 * r.attempts + ((key * 17 + s.seed + s.tick) % 13);
		s.metrics.deferred++;
	}
	s.pending.push({ key, tick: s.tick + delay, reason, delayed: backoff });
}
function award(s: RetryStormState, p: Packet) {
	const r = s.requests[p.key];
	if (r.answered === null) {
		r.answered = s.tick;
		s.metrics.answered++;
		if (s.metrics.answered % 3 === 0) s.credits++;
	}
}
function pulse(s: RetryStormState, slot: number, p: Packet) {
	s.beams.push({
		slot,
		...p.pos,
		until: s.tick + 4,
		kind: s.towers[slot]!.kind,
	});
}
function pass(s: RetryStormState, t: Tower, slot: number, p: Packet) {
	if (p.visited & (1 << slot)) return;
	p.visited |= 1 << slot;
	const r = s.requests[p.key];
	if (t.kind === "dedup") {
		const previous = t.lastKey;
		t.lastKey = p.key;
		if (
			previous === p.key &&
			p.copy &&
			(r.answered !== null ||
				s.packets.some((q) => q.id !== p.id && q.key === p.key && q.work > 0))
		) {
			p.work = 0;
			s.metrics.merged++;
			t.handled++;
			pulse(s, slot, p);
		}
	} else if (t.kind === "backoff") {
		r.backoff = true;
		// Timers already armed at ingress can be rescheduled while the client is still waiting.
		for (const job of s.pending)
			if (job.key === p.key && !job.delayed) {
				job.tick += 12 + ((p.key * 17 + s.seed) % 13);
				job.delayed = true;
				s.metrics.deferred++;
				t.handled++;
				pulse(s, slot, p);
			}
	}
}
function processTower(s: RetryStormState, t: Tower, slot: number) {
	const {pads} = missionMap(s.level, s.seed);
	const source = pads[slot],
		range = modules[t.kind].range;
	const inRange = s.packets.filter(
		(p) => p.work > 0 && inReach(source, p.pos, range),
	);
	if (t.kind === "cache") {
		for (const p of inRange) {
			const at = s.requests[p.key].answered;
			if (p.copy && at !== null && s.tick - at <= 60) {
				p.work = 0;
				t.handled++;
				s.metrics.cached++;
				pulse(s, slot, p);
			}
		}
		return;
	}
	if (t.kind === "dedup" || t.kind === "backoff") {
		for (const p of inRange) pass(s, t, slot, p);
		return;
	}
	if (t.kind === "relay" || t.kind === "cooler") return;
	const support = (kind: Kind) =>
		s.towers.find(
			(other, i) =>
				other?.kind === kind && inReach(source, pads[i], modules[kind].range),
		);
	const cooler = support("cooler");
	if (cooler && t.heat > 1) cooler.handled++;
	t.heat = Math.max(0, t.heat - (cooler ? 4 : 1));
	if (t.offline > s.tick || t.nextShot > s.tick) return;
	const candidates =
		t.kind === "priority"
			? inRange.filter((p) => !p.copy && s.requests[p.key].answered === null)
			: inRange;
	const target = candidates.sort(
		(a, b) =>
			(t.kind === "priority" ? b.total - a.total : 0) ||
			b.distance - a.distance ||
			a.id - b.id,
	)[0];
	if (!target) return;
	const batch = t.kind === "batch",
		boosted = s.boostUntil > s.tick;
	const affected = batch
		? inRange.filter((p) => Math.abs(p.distance - target.distance) < 52)
		: [target];
	const power = (t.kind === "priority" ? 5 : 2) + (boosted ? 2 : 0);
	for (const p of affected) {
		p.work -= power;
		pulse(s, slot, p);
		if (p.work <= 0) award(s, p);
	}
	t.handled += affected.length;
	const relay = support("relay");
	if (relay) relay.handled++;
	t.heat +=
		(batch ? 23 : t.kind === "priority" ? 21 : 17) +
		(relay ? 5 : 0) +
		(boosted ? 7 : 0);
	t.nextShot =
		s.tick +
		Math.ceil((batch ? 8 : t.kind === "priority" ? 8 : 5) / (relay ? 2 : 1));
	if (t.heat >= maxHeat) {
		t.heat = maxHeat;
		t.offline = s.tick + 22;
		s.metrics.overheats++;
		// Clients waiting behind a stopped tower time out together.
		const keys = new Set(
			inRange
				.filter((p) => s.requests[p.key].answered === null)
				.map((p) => p.key),
		);
		for (const key of keys) schedule(s, key, "heat", 2);
		s.lastEvent =
			"Перегрев на " +
			String.fromCharCode(65 + slot) +
			": башня выключилась на 2,2 с.";
	}
}
export function stepRetryStorm(state: RetryStormState): RetryStormState {
	if (state.phase !== "running") return state;
	// Ticks never mutate a previous state. The command log only changes on player input.
	const s: RetryStormState = {
		...state,
		towers: state.towers.map((t) => (t ? { ...t } : null)),
		packets: state.packets.map((p) => ({ ...p })),
		requests: Object.fromEntries(
			Object.entries(state.requests).map(([k, v]) => [k, { ...v }]),
		),
		pending: state.pending.map((p) => ({ ...p })),
		metrics: { ...state.metrics },
		beams: state.beams.filter((b) => b.until > state.tick),
	};
	s.tick++;
	s.elapsed++;
	while (
		s.cursor < s.arrivals.length &&
		s.arrivals[s.cursor].tick <= s.elapsed
	) {
		const a = s.arrivals[s.cursor++];
		s.requests[a.id] = {
			arrived: s.tick,
			answered: null,
			attempts: 0,
			backoff: false,
			work: a.work,
			speed: a.speed,
		};
		s.metrics.originals++;
		emit(s, a.id);
		if (a.echo) schedule(s, a.id, "timeout", a.echo);
	}
	s.pending = s.pending.filter((job) => {
		if (job.tick > s.tick) return true;
		if (s.requests[job.key].answered !== null) {
			s.metrics.cancelled++;
			return false;
		}
		emit(s, job.key);
		if (job.reason === "heat") s.metrics.heatRetries++;
		return false;
	});
	for (const p of s.packets) {
		p.distance += p.speed;
		p.pos = missionMap(s.level, s.seed).positionAt(p.distance);
	}
	for (const [slot, t] of s.towers.entries()) if (t) processTower(s, t, slot);
	s.packets = s.packets.filter((p) => {
		if (p.work <= 0) return false;
		if (p.distance < missionMap(s.level, s.seed).routeLength) return true;
		s.shield = Math.max(0, s.shield - 1);
		s.metrics.leaks++;
		s.lastEvent = "Пакет №" + p.key + " прошёл к шлюзу.";
		return false;
	});
	if (s.shield === 0) s.phase = "results";
	else if (
		s.cursor === s.arrivals.length &&
		s.packets.length === 0 &&
		s.pending.length === 0
	)
		s.phase =
			s.waveIndex + 1 === missions[s.level].waves ? "results" : "intermission";
	return s;
}
export function replayRetryStorm(
	seed: number,
	level: Level,
	log: RetryStormState["actionLog"],
	through: number,
) {
	let s = createRetryStormState(seed, level),
		i = 0;
	for (;;) {
		while (i < log.length && log[i].tick === s.tick)
			s = applyRetryStormAction(s, log[i++].action);
		if (s.tick >= through || s.phase !== "running") return s;
		s = stepRetryStorm(s);
	}
}
