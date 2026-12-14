import { useEffect, useRef } from "react";
import type { RetryStormState } from "../sim/retryStorm";
import { modules, missionMap } from "./campaign";
import { paintBoard } from "./renderer";
export function Board({
	state,
	selected,
	paused,
	onPad,
	disabled,
}: {
	state: RetryStormState;
	selected: number | null;
	paused: boolean;
	onPad: (index: number) => void;
	disabled: boolean;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const live = useRef({ state, selected, paused });
	live.current = { state, selected, paused };
	useEffect(() => {
		const el = canvas.current;
		if (!el) return;
		const motion = matchMedia("(prefers-reduced-motion: reduce)");
		let frame = 0,
			previous = -1,
			at = 0,
			lastDraw = -100,
			lastSelection: number | null = null;
		let lastState: RetryStormState | null = null,
			resized = true;
		const resize = new ResizeObserver(() => {
			resized = true;
		});
		resize.observe(el);
		function draw(now: number) {
			const { state: s, selected: slot, paused: stop } = live.current;
			if (s.tick !== previous) {
				previous = s.tick;
				at = now;
			}
			const moving = s.phase === "running" && !stop && !motion.matches;
			if (
				resized ||
				slot !== lastSelection ||
				lastState !== s ||
				(moving && now - lastDraw >= 32)
			) {
				paintBoard(
					el!,
					s,
					slot,
					Math.min(2, devicePixelRatio),
					moving ? Math.min(1, (now - at) / 100) : 0,
				);
				lastDraw = now;
				lastSelection = slot;
				lastState = s;
				resized = false;
			}
			frame = requestAnimationFrame(draw);
		}
		frame = requestAnimationFrame(draw);
		return () => {
			cancelAnimationFrame(frame);
			resize.disconnect();
		};
	}, []);
	return (
		<div className="rs-map">
			<canvas ref={canvas} aria-label="Дорога пакетов от входа до шлюза" />
			{missionMap(state.level, state.seed).pads.map((p, i) => (
				<button
					type="button"
					className="rs-pad"
					key={i}
					data-testid={"rs-slot-" + i}
					data-tower={state.towers[i]?.kind ?? ""}
					data-heat={state.towers[i]?.heat ?? 0}
					aria-pressed={selected === i}
					aria-label={
						"Площадка " +
						String.fromCharCode(65 + i) +
						": " +
						(state.towers[i] ? modules[state.towers[i]!.kind].name : "свободна")
					}
					style={{ left: p.x / 8 + "%", top: (p.y / 352) * 100 + "%" }}
					onClick={() => onPad(i)}
					disabled={disabled}
				/>
			))}
		</div>
	);
}
