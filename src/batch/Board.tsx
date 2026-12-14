import { useEffect, useLayoutEffect, useRef } from "react";
import type { CSSProperties, PointerEvent } from "react";
import type { BatchGroup } from "./levelConfig";
import { getDispatchPreview, type BatchBlastState } from "../sim/batchBlast";
import {
	gapKey,
	HEIGHT,
	WIDTH,
	stations,
	receiver,
	muzzle,
	bin,
	shotTargets,
	type Point,
	type Gap,
} from "./input";
import {
	logicalPoints,
	paintBoard,
	pigments,
	type Particle,
	type Scene,
} from "./renderer";
export function at(p: Point): CSSProperties {
	return { left: (p.x / WIDTH) * 100 + "%", top: (p.y / HEIGHT) * 100 + "%" };
}
export function Board({
	game,
	aiming,
	shotGroup,
	selectedGap,
	selectedChip,
	onSelectGap,
	onShoot,
	onSelectChip,
	onSend,
	blocked,
	reduced,
}: {
	game: BatchBlastState;
	aiming: boolean;
	shotGroup?: BatchGroup;
	selectedGap: Gap | null;
	selectedChip: string | null;
	onSelectGap: (g: Gap) => void;
	onShoot: (g: Gap) => void;
	onSelectChip: (id: string) => void;
	onSend: (id: string) => void;
	blocked: boolean;
	reduced: boolean;
}) {
	const canvas = useRef<HTMLCanvasElement>(null),
		presentation = useRef<{
			scene: Scene;
			now: number;
			old: Map<string, Point>;
			points: Map<string, Point>;
			fx: Particle[];
		} | null>(null);
	const targets = shotTargets(game.chain, game.head);
	const selected =
		aiming && selectedGap
			? targets.find((t) => t.key === gapKey(selectedGap))
			: null;
	const runs: string[][] = [];
	for (const id of game.chain) {
		const last = runs.at(-1);
		if (last && game.operations[last[0]].group === game.operations[id].group)
			last.push(id);
		else runs.push([id]);
	}
	const loadedGroup = shotGroup ?? game.operations[game.ingress[0]]?.group;
	const aimedGroupSize = (g: Gap) => {
		if (!loadedGroup) return 0;
		const at = g.rightId ? game.chain.indexOf(g.rightId) : game.chain.length;
		let lo = at, hi = at;
		while (lo > 0 && game.operations[game.chain[lo - 1]].group === loadedGroup) lo--;
		while (hi < game.chain.length && game.operations[game.chain[hi]].group === loadedGroup) hi++;
		return Math.min(game.config.maxBatchSize, hi - lo + 1);
	};
	const b = game.processor?.batch;
	const scene: Scene = {
		chips: game.chain.map((id) => {
			const op = game.operations[id];
			return {
				id,
				group: op.group,
				fraction: Math.max(
					0,
					(op.deadlineTick - game.tick) / (op.deadlineTick - op.arrivedTick),
				),
			};
		}),
		head: game.head,
		selected:
			!aiming && selectedChip ? getDispatchPreview(game, selectedChip).ids : [],
		runs: runs.map((run) => getDispatchPreview(game, run[0]).ids),
		target: selected ?? null,
		shotGroup: loadedGroup,
		aimSize: selected ? aimedGroupSize(selected.gap) : 0,
		match: game.match,
		longest: game.metrics.longestCascade,
		progress: b
			? (game.tick - b.dispatchedTick) / (b.finishTick - b.dispatchedTick)
			: null,
		processing: b?.operationIds.length ?? 0,
		lost: game.metrics.failed,
		paused: blocked,
	};
	const previous = useRef<{
		tick: number;
		batchCount: number;
		running: string[];
		success: number;
		failed: Set<string>;
		events: Set<BatchBlastState["events"][number]>;
	}>({
		tick: -1,
		batchCount: 0,
		running: [],
		success: 0,
		failed: new Set(),
		events: new Set(),
	});
	useLayoutEffect(() => {
		const now = performance.now();
		const last = presentation.current;
		const prev = previous.current;
		const points = logicalPoints(scene);
		const nextTick = game.tick !== prev.tick;
		const fx = last?.fx.filter((f) => now - f.start <= 650) ?? [];
		if (nextTick && last && game.tick > prev.tick) {
			for (const e of game.events) {
				if (prev.events.has(e) || e.type !== "shot") continue;
				const id = e.ids[0];
				const to = points.get(id);
				if (to)
					fx.push({
						kind: "shot",
						start: now,
						from: muzzle,
						to,
						group: game.operations[id].group,
						count: 1,
					});
			}
			for (const batch of game.batches.slice(prev.batchCount)) {
				const middle =
					batch.operationIds[Math.floor(batch.operationIds.length / 2)];
				fx.push({
					kind: "send",
					start: now,
					from: last.points.get(middle) ?? points.get(middle) ?? stations[0],
					to: receiver,
					group: batch.group,
					count: batch.operationIds.length,
				});
			}
			const receipts = game.metrics.timelySuccess - prev.success;
			if (receipts > 0)
				fx.push({
					kind: "ack",
					start: now,
					from: { x: receiver.x, y: receiver.y - 23 },
					to: { x: receiver.x, y: receiver.y - 45 },
					group: "blue",
					count: receipts,
				});
			for (const op of Object.values(game.operations)) {
				if (op.status === "failed" && !prev.failed.has(op.id)) {
					fx.push({
						kind: "loss",
						start: now,
						from:
							last.points.get(op.id) ??
							(prev.running.includes(op.id)
								? receiver
								: op.failure === "overflow"
									? stations[0]
									: muzzle),
						to: bin,
						count: 1,
						group: op.group,
					});
					prev.failed.add(op.id);
				}
			}
		}
		previous.current = {
			tick: game.tick,
			batchCount: game.batches.length,
			running: b?.operationIds ?? [],
			success: game.metrics.timelySuccess,
			failed: prev.failed,
			events: new Set(game.events),
		};
		presentation.current = {
			scene,
			now: nextTick ? now : (last?.now ?? now),
			old: nextTick ? (last?.points ?? points) : (last?.old ?? points),
			points,
			fx,
		};
	});
	useEffect(() => {
		const el = canvas.current;
		if (!el) return;
		const ctx = el.getContext("2d");
		if (!ctx) return;
		let frame = 0;
		let lastWidth = 0;
		let lastHeight = 0;
		function draw(now: number) {
			if (!el || !ctx) return;
			const bounds = el.getBoundingClientRect(),
				dpr = Math.min(2, window.devicePixelRatio || 1);
			const w = Math.max(1, Math.round(bounds.width * dpr)),
				h = Math.max(1, Math.round(bounds.height * dpr));
			if (w !== lastWidth || h !== lastHeight) {
				el.width = w;
				el.height = h;
				lastWidth = w;
				lastHeight = h;
			}
			const p = presentation.current;
			if (p) {
				ctx.setTransform(w / WIDTH, 0, 0, h / HEIGHT, 0, 0);
				const t =
					reduced || p.scene.paused
						? 1
						: Math.max(0, Math.min(1, (now - p.now) / 95));
				const positions = new Map<string, Point>();
				for (const [id, to] of p.points) {
					const from = p.old.get(id) ?? to;
					positions.set(id, {
						x: from.x + (to.x - from.x) * t,
						y: from.y + (to.y - from.y) * t,
					});
				}
				paintBoard(ctx, p.scene, positions, p.fx, now, reduced);
			}
			frame = requestAnimationFrame(draw);
		}
		draw(performance.now());
		return () => cancelAnimationFrame(frame);
	}, [reduced]);
	function pressChip(e: PointerEvent, id: string) {
		if (e.button === 0 && !blocked) onSelectChip(id);
	}
	return (
		<div
			className="bb-field"
			data-testid="bb-field"
			data-head={game.head}
			data-tick={game.tick}
			data-lost={game.metrics.failed}
			data-overflow={game.metrics.overflow}
			data-cascade={game.metrics.longestCascade}
			data-matching={game.match?.depth ?? 0}
			data-escaped={game.metrics.escaped}
			data-mode={aiming ? "shot" : "send"}
		>
			<canvas ref={canvas} />
			{!aiming &&
				game.chain.map((id, i) => {
					const op = game.operations[id];
					const p = stations[game.head - game.chain.length + 1 + i];
					if (!p) return null;
					return (
						<button
							key={id}
							type="button"
							className="bb-hit bb-chip-hit"
							data-testid="bb-chip"
							data-id={id}
							data-group={op.group}
							data-deadline={op.deadlineTick}
							style={at(p)}
							disabled={blocked || !!game.match}
							aria-label={
								"Отправить группу · " +
								pigments[op.group].name +
								", до срока " +
								Math.max(0, (op.deadlineTick - game.tick) / 10).toFixed(1) +
								" с"
							}
							onPointerEnter={(e) => {
								if (e.pointerType === "mouse") onSelectChip(id);
							}}
							onFocus={() => onSelectChip(id)}
							onPointerDown={(e) => pressChip(e, id)}
							onClick={() => onSend(id)}
						/>
					);
				})}
			{aiming &&
				targets.map((t, i) => (
					<button
						type="button"
						className={
							"bb-hit bb-gap" + (selected?.key === t.key ? " chosen" : "")
						}
						key={t.key}
						data-testid="bb-gap"
						data-left={t.gap.leftId ?? ""}
						data-right={t.gap.rightId ?? ""}
						data-index={i}
						data-match={aimedGroupSize(t.gap) >= 3}
						style={at(t)}
						disabled={blocked || !!game.match}
						aria-label={"Вставить в стык " + (i + 1) + (aimedGroupSize(t.gap) >= 3 ? ", собрать батч" : "")}
						onPointerEnter={(e) => { if (e.pointerType === "mouse") onSelectGap(t.gap); }}
						onFocus={() => onSelectGap(t.gap)}
						onPointerDown={() => onSelectGap(t.gap)}
						onClick={() => onShoot(t.gap)}
					>
						<span>+</span>
					</button>
				))}
		</div>
	);
}
